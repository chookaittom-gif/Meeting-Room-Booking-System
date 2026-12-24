import {
  BookingWithDetails,
  ROOM_NAMES,
  TABLE_LAYOUT_NAMES,
  MEETING_TYPE_NAMES,
  formatBookingSchedule,
  formatCateringText,
  bookingGrandTotal,
  attachGroupMenus,
  attachBookingItems,
  formatFeeDisplay,
  adminBookingUrl,
  calendarBookingUrl,
  SITE_URL,
} from "./line-service";
import { epochToBangkokDateStr } from "./calendar-rooms";
import { buildSampleBooking } from "./sample-data";
import {
  notificationExtras,
  formatDietSummary,
  formatSnackTimes,
  formatFoodAudience,
  headcountText,
  formatOnlineMeeting,
  onlineMeetingUrl } from "./booking-extras";
import { MeetingType, ROOM_FEE_CATALOG, RoomFeeInfo, resolveRoomRateTier } from "./types";
import { getEffectiveRoomFeeCatalog } from "./room-fees";
import type { RoomChange } from "./booking-service";
import { formatThaiEpochDate, formatThaiEpochTime } from "./date-utils";
import { getMonthlyReport, reportCurrentMonth, thaiMonthYearFull } from "./monthly-report";

// ---------- settings (system_settings key/value, no schema change) ----------

async function getSetting(db: D1Database, key: string): Promise<{ value: string; updated_at: number } | null> {
  return db.prepare("SELECT value, updated_at FROM system_settings WHERE key = ?").bind(key).first<{ value: string; updated_at: number }>();
}

async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(key, value, Math.floor(Date.now() / 1000))
    .run();
}

// ---------- token encryption (AES-GCM, key derived from a Cloudflare secret) ----------

export async function getEncryptionSecret(): Promise<string | undefined> {
  let secret = process.env.TELEGRAM_ENCRYPTION_KEY;
  if (!secret) {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const { env } = await getCloudflareContext();
      secret = (env as any)?.TELEGRAM_ENCRYPTION_KEY;
    } catch {
      // local development or unit test environment
    }
  }
  return secret?.trim() || undefined;
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptToken(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), new TextEncoder().encode(plain));
  return `${Buffer.from(iv).toString("base64")}.${Buffer.from(ct).toString("base64")}`;
}

export async function decryptToken(blob: string, secret: string): Promise<string | null> {
  try {
    const [iv, ct] = blob.split(".");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Buffer.from(iv, "base64") },
      await aesKey(secret),
      Buffer.from(ct, "base64")
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null; // wrong key or corrupted value
  }
}

// ---------- Telegram Bot API ----------

type TgResult = { ok: true; result: any } | { ok: false; error: string };

// The request URL contains the bot token, so never surface fetch exceptions: map to fixed Thai messages.
async function callTelegram(token: string, method: string, body: object = {}): Promise<TgResult> {
  const upload = body instanceof FormData; // fetch sets the multipart boundary itself
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: upload ? undefined : { "Content-Type": "application/json" },
      // sendMessage: HTML formatting (all dynamic values go through esc()) and no auto link-preview card (the link lives in the inline button)
      body: upload ? (body as FormData) : JSON.stringify(method === "sendMessage" ? { ...body, parse_mode: "HTML", link_preview_options: { is_disabled: true } } : body),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (res.ok && data?.ok) return { ok: true, result: data.result };
    if (res.status === 401 || res.status === 404) return { ok: false, error: "Bot Token ไม่ถูกต้อง" };
    return {
      ok: false,
      error: "ส่งข้อความเข้ากลุ่มไม่ได้ ตรวจสอบ Chat ID และเพิ่มบอทเข้ากลุ่มแล้วหรือยัง (Chat ID ของกลุ่มมักขึ้นต้นด้วย -100)",
    };
  } catch {
    return { ok: false, error: "เชื่อมต่อ Telegram ไม่ได้ กรุณาลองใหม่อีกครั้ง" };
  }
}

function bangkokClock(): string {
  const b = new Date(Date.now() + 7 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(b.getUTCHours())}:${p(b.getUTCMinutes())}:${p(b.getUTCSeconds())} น.`;
}

export function testText(byAdmin: string): string {
  return [
    "✅ <b>ทดสอบการเชื่อมต่อ Telegram สำเร็จ</b>",
    DIVIDER,
    "🏛️ ระบบจองห้องประชุม ม.สวนดุสิต ลำปาง",
    `⏰ เวลาที่ทดสอบ: ${bangkokClock()}`,
    `👤 ทดสอบโดย: ${esc(byAdmin)}`,
    "🤖 สถานะ: บอทพร้อมรับการแจ้งเตือนจริงแล้ว",
    DIVIDER,
  ].join("\n");
}

/** Checks the token (getMe), then sends a test message to the chat. */
export async function verifyAndTest(token: string, chatId: string, byAdmin: string): Promise<{ ok: true; botUsername: string } | { ok: false; error: string }> {
  const me = await callTelegram(token, "getMe");
  if (!me.ok) return me;
  const sent = await callTelegram(token, "sendMessage", { chat_id: chatId, text: testText(byAdmin) });
  if (!sent.ok) return sent;
  return { ok: true, botUsername: String(me.result?.username ?? "") };
}

// ---------- stored config ----------

export async function saveTelegramConfig(db: D1Database, token: string, chatId: string, botUsername: string, secret: string): Promise<void> {
  await setSetting(db, "telegram_token_enc", await encryptToken(token, secret));
  await setSetting(db, "telegram_token_last4", token.slice(-4));
  await setSetting(db, "telegram_chat_id", chatId);
  await setSetting(db, "telegram_bot_username", botUsername);
  await setSetting(db, "telegram_notify_enabled", "1");
}

export async function clearTelegramConfig(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM system_settings WHERE key LIKE 'telegram_%'").run();
}

export async function setTelegramEnabled(db: D1Database, enabled: boolean): Promise<void> {
  await setSetting(db, "telegram_notify_enabled", enabled ? "1" : "0");
}

/** Public status for the admin UI. Never contains the token. */
export async function getTelegramStatus(db: D1Database) {
  const [enc, chat, bot, last4, enabled, key] = await Promise.all([
    getSetting(db, "telegram_token_enc"),
    getSetting(db, "telegram_chat_id"),
    getSetting(db, "telegram_bot_username"),
    getSetting(db, "telegram_token_last4"),
    getSetting(db, "telegram_notify_enabled"),
    getEncryptionSecret(),
  ]);
  const configured = Boolean(enc && chat);
  return {
    key_available: Boolean(key),
    configured,
    enabled: configured && enabled?.value === "1",
    bot_username: bot?.value || null,
    token_last4: last4?.value || null,
    chat_id: chat?.value || null,
    updated_at: enc?.updated_at ?? null,
    decrypt_failed: Boolean(enc && key && (await decryptToken(enc.value, key)) === null),
  };
}

async function getSendConfig(
  db: D1Database,
  encryptionSecretOverride?: string
): Promise<{ token: string; chatId: string } | null> {
  const [enc, chat, enabled, key] = await Promise.all([
    getSetting(db, "telegram_token_enc"),
    getSetting(db, "telegram_chat_id"),
    getSetting(db, "telegram_notify_enabled"),
    encryptionSecretOverride ? Promise.resolve(encryptionSecretOverride) : getEncryptionSecret(),
  ]);
  if (!enc || !chat || enabled?.value !== "1" || !key) return null;
  const token = await decryptToken(enc.value, key);
  return token ? { token, chatId: chat.value } : null;
}

const DIVIDER = "━━━━━━━━━━━━━━━━━━━━";

// ---------- message formats ----------

function phone(p: string): string {
  return p.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3");
}

/** Telegram HTML mode: every dynamic value must pass through this. */
function esc(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const detailBlock = (lines: string[]) => `<blockquote expandable>${lines.join("\n")}</blockquote>`;

/** Link buttons under the message (replaces the bare URL line). */
export function pendingKeyboard(bookingCode?: string, dateStr?: string) {
  return {
    inline_keyboard: [
      [{ text: "🔎 ตรวจสอบและอนุมัติ", url: bookingCode ? adminBookingUrl(bookingCode) : `${SITE_URL}/admin` }],
      [{ text: "📅 ดูปฏิทินวันงาน", url: dateStr ? calendarBookingUrl(dateStr, bookingCode) : `${SITE_URL}/calendar` }],
    ],
  };
}
export function approvedKeyboard(bookingCode?: string, dateStr?: string) {
  if (!bookingCode) {
    return {
      inline_keyboard: [
        [{ text: "📅 ดูปฏิทินวันนี้", url: dateStr ? calendarBookingUrl(dateStr) : `${SITE_URL}/calendar` }],
      ],
    };
  }
  return {
    inline_keyboard: [
      [{ text: "📅 ดูปฏิทินวันงาน", url: dateStr ? calendarBookingUrl(dateStr, bookingCode) : `${SITE_URL}/calendar` }],
      [{ text: "📋 ดูรายละเอียด (ผู้ดูแล)", url: adminBookingUrl(bookingCode) }],
    ],
  };
}

function closedKeyboard(bookingCode?: string, dateStr?: string) {
  return {
    inline_keyboard: [
      [{ text: "📅 ดูปฏิทินวันงาน", url: dateStr ? calendarBookingUrl(dateStr, bookingCode) : `${SITE_URL}/calendar` }],
      [{ text: "📋 ดูในระบบ (ผู้ดูแล)", url: bookingCode ? adminBookingUrl(bookingCode) : `${SITE_URL}/admin` }],
    ],
  };
}

function parseEquipment(b: { equipment_needed?: string | null }, maxChars = 400): string {
  let equipment = "ไม่ได้ระบุ";
  if (b.equipment_needed) {
    try {
      const p = typeof b.equipment_needed === "string" ? JSON.parse(b.equipment_needed) : b.equipment_needed;
      const items = Array.isArray(p.items) ? p.items.join(", ") : "";
      const combined = [items, p.other ? `อื่นๆ: ${p.other}` : ""].filter(Boolean).join(" | ");
      if (combined) equipment = combined;
    } catch {
      equipment = String(b.equipment_needed);
    }
  }
  return equipment.length > maxChars ? `${equipment.slice(0, maxChars - 1)}…` : equipment;
}

function cateringLines(b: BookingWithDetails): string[] {
  // Catering is one line per day when menus differ; indent those under a single label.
  const parts = formatCateringText(b, 1400).split("\n");
  return parts.length > 1
    ? ["🍽️ อาหาร/เครื่องดื่ม:", ...parts.map((l) => `   • ${esc(l)}`)]
    : [`🍽️ อาหาร/เครื่องดื่ม: ${esc(parts[0])}`];
}

function coordinatorLine(b: BookingWithDetails): string {
  return `👤 ผู้ประสานงาน: ${esc(b.coordinator_name)} ${esc(phone(b.coordinator_phone))}`;
}

function safeHtmlSlice(s: string, limit: number): string {
  let out = s.slice(0, Math.max(0, limit)).replace(/&[a-zA-Z0-9#]*$/, "").replace(/<[^>]*$/, "");
  let unclosed = (out.match(/<b>/g) ?? []).length - (out.match(/<\/b>/g) ?? []).length;
  while (unclosed > 0 && out.length + unclosed * 4 > limit) {
    out = out.slice(0, Math.max(0, limit - unclosed * 4)).replace(/&[a-zA-Z0-9#]*$/, "").replace(/<[^>]*$/, "");
    unclosed = (out.match(/<b>/g) ?? []).length - (out.match(/<\/b>/g) ?? []).length;
  }
  return unclosed > 0 ? `${out}${"</b>".repeat(unclosed)}` : out;
}

export function fitTelegramLimit(html: string, max = 4000): string {
  if (html.length <= max) return html;
  const openTag = "<blockquote expandable>";
  const closeTag = "</blockquote>";
  const bqStart = html.indexOf(openTag);
  if (bqStart !== -1 && html.endsWith(closeTag)) {
    const prefix = html.slice(0, bqStart + openTag.length);
    const inner = html.slice(prefix.length, -closeTag.length);
    const suffix = `…\n(ดูรายละเอียดทั้งหมดในระบบ)${closeTag}`;
    const budget = max - prefix.length - suffix.length;
    if (budget > 0) {
      return `${prefix}${safeHtmlSlice(inner, budget)}${suffix}`;
    }
  }
  const hasOpenBq = html.includes(openTag);
  const reserve = hasOpenBq ? 1 + closeTag.length : 1;
  const trimmed = safeHtmlSlice(html, max - reserve);
  const closeBq = trimmed.includes(openTag) && !trimmed.includes(closeTag) ? closeTag : "";
  return `${trimmed}…${closeBq}`;
}

export function pendingText(b: BookingWithDetails): string {
  const equipment = parseEquipment(b);
  const { dateStr, timeStr } = formatBookingSchedule(b);
  return fitTelegramLimit(
    [
      "🟠 <b>PENDING · คำขอจองห้องประชุมใหม่ (รออนุมัติ)</b>",
      `🔖 รหัสการจอง: ${esc(b.booking_code)}`,
      "",
      `📌 กิจกรรม: <b>${esc(b.activity_name)}</b>`,
      ...(b.organization_name ? [`🏛️ หน่วยงาน: ${esc(b.organization_name)}`] : []),
      `🏢 ห้อง: ${esc(ROOM_NAMES[b.room_id] || b.room_id)}`,
      `📅 วันที่: ${esc(dateStr)}`,
      `⏰ เวลา: ${esc(timeStr)}`,
      `👥 จำนวนคน: ${headcountText(b)}`,
      ...(formatFoodAudience(b) ? [`🍽️ จัดอาหารให้: ${esc(formatFoodAudience(b))}`] : []),
      `💰 ค่าบริการรวม: <b>${esc(formatFeeDisplay(bookingGrandTotal(b), b.meeting_type))}</b>`,
      "",
      detailBlock([
        `🪑 ผังห้อง: ${esc(TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout)}`,
        `🎤 อุปกรณ์: ${esc(equipment)}`,
        coordinatorLine(b),
      ]),
    ].join("\n")
  );
}

export function approvedText(b: BookingWithDetails): string {
  const equipment = parseEquipment(b);
  const { dateStr, timeStr } = formatBookingSchedule(b);
  return fitTelegramLimit(
    [
      "🟣 <b>APPROVED · อนุมัติการจองห้องประชุมแล้ว</b>",
      `🔖 รหัสการจอง: ${esc(b.booking_code)}`,
      "",
      `📌 กิจกรรม: <b>${esc(b.activity_name)}</b>`,
      ...(b.organization_name ? [`🏛️ หน่วยงาน: ${esc(b.organization_name)}`] : []),
      `🏢 ห้อง: ${esc(ROOM_NAMES[b.room_id] || b.room_id)}`,
      `📅 วันที่: ${esc(dateStr)}`,
      `⏰ เวลา: ${esc(timeStr)}`,
      `👥 จำนวนคน: ${headcountText(b)}`,
      `💰 ค่าบริการรวม: <b>${esc(formatFeeDisplay(bookingGrandTotal(b), b.meeting_type))}</b>`,
      "",
      detailBlock([
        `🪑 ผังห้อง: ${esc(TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout)}`,
        `🎤 อุปกรณ์: ${esc(equipment)}`,
        ...notificationExtras(b).map((r) => `• ${esc(r.label)}: ${esc(r.value)}`),
        ...cateringLines(b),
        coordinatorLine(b),
      ]),
    ].join("\n")
  );
}

export type ClosedInfo = { status: "rejected" | "cancelled"; wasApproved: boolean; byAdmin: string; reason?: string };

/** Rejected / cancelled: short notice with no booker contact details. */
function closedText(b: BookingWithDetails, info: ClosedInfo): string {
  const { dateStr, timeStr } = formatBookingSchedule(b);
  const title =
    info.status === "rejected"
      ? "🔴 <b>REJECTED · ไม่อนุมัติคำขอจอง</b>"
      : info.wasApproved
        ? "⚫ <b>CANCELLED · ยกเลิกการจองที่อนุมัติแล้ว</b>"
        : "⚫ <b>CANCELLED · ยกเลิกคำขอจอง</b>";
  // Cap keeps the message under Telegram's 4096-char limit.
  const reason = (info.reason ?? "").trim().slice(0, 500);
  return [
    title,
    `🔖 รหัสการจอง: ${esc(b.booking_code)}`,
    "",
    `📌 กิจกรรม: <b>${esc(b.activity_name)}</b>`,
    ...(b.organization_name ? [`🏛️ หน่วยงาน: ${esc(b.organization_name)}`] : []),
    `🏢 ห้อง: ${esc(ROOM_NAMES[b.room_id] || b.room_id)}`,
    `📅 วันที่: ${esc(dateStr)}`,
    `⏰ เวลา: ${esc(timeStr)}`,
    ...(reason ? [`📝 เหตุผล: ${esc(reason)}`] : []),
    `👤 ผู้ดำเนินการ: ${esc(info.byAdmin)}`,
  ].join("\n");
}

export type TypeChangeInfo = { from: MeetingType; byAdmin: string };

/** Meeting type changed on a pending request: old -> new fees, no booker contact details. */
function typeChangedText(
  b: BookingWithDetails,
  info: TypeChangeInfo,
  roomFeeCatalog: Record<string, Record<string, RoomFeeInfo>> = ROOM_FEE_CATALOG
): string {
  const { dateStr, timeStr } = formatBookingSchedule(b);
  const before = roomFeeCatalog[b.room_id]?.[info.from];
  const beforeRate =
    resolveRoomRateTier(b.ends_at - b.starts_at) === "half_day"
      ? (before?.halfDayRate ?? 0)
      : (before?.dailyRate ?? 0);
  const baht = (n: number) => `฿${n.toLocaleString("th-TH")}`;
  const typeName = (t: string) => esc(MEETING_TYPE_NAMES[t] || t);
  return [
    "🔵 <b>UPDATED · เปลี่ยนประเภทงาน (ยังรออนุมัติ)</b>",
    `🔖 รหัสการจอง: ${esc(b.booking_code)}`,
    "",
    `📌 กิจกรรม: <b>${esc(b.activity_name)}</b>`,
    ...(b.organization_name ? [`🏛️ หน่วยงาน: ${esc(b.organization_name)}`] : []),
    `🏢 ห้อง: ${esc(ROOM_NAMES[b.room_id] || b.room_id)}`,
    `📅 วันที่: ${esc(dateStr)}`,
    `⏰ เวลา: ${esc(timeStr)}`,
    `🏷️ ประเภท: ${typeName(info.from)} → <b>${typeName(b.meeting_type)}</b>`,
    `💵 ค่าห้อง/วัน: ${baht(beforeRate)} → ${baht(b.room_fee_thb ?? 0)}`,
    `💵 เงินมัดจำ: ${baht(before?.deposit ?? 0)} → ${baht(b.deposit_thb ?? 0)}`,
    `💰 ค่าบริการรวมใหม่: <b>${esc(formatFeeDisplay(bookingGrandTotal(b), b.meeting_type))}</b>`,
    `👤 ผู้ดำเนินการ: ${esc(info.byAdmin)}`,
  ].join("\n");
}

// ---------- senders (all non-throwing; callers wrap them as non-blocking anyway) ----------

type SendResult = { success: boolean; skipped?: boolean; error?: string };
export type EditedInfo = { byAdmin: string; summary: string; roomChange?: RoomChange };

async function sendBookingMessage(db: D1Database, bookingId: string, kind: "pending" | "approved" | ClosedInfo | TypeChangeInfo | EditedInfo): Promise<SendResult> {
  try {
    const cfg = await getSendConfig(db);
    if (!cfg) return { success: true, skipped: true };

    const booking = await db.prepare("SELECT * FROM bookings WHERE id = ?").bind(bookingId).first<BookingWithDetails>();
    if (!booking) return { success: false, error: `Booking not found: ${bookingId}` };

    await attachGroupMenus(db, booking);
    if (kind === "approved" || kind === "pending" || "summary" in kind) {
      await attachBookingItems(db, booking);
    }

    const dateStr = epochToBangkokDateStr(booking.starts_at);
    const message =
      kind === "pending"
        ? { text: pendingText(booking), reply_markup: pendingKeyboard(booking.booking_code, dateStr) }
        : kind === "approved"
          ? { text: approvedText(booking), reply_markup: approvedKeyboard(booking.booking_code, dateStr) }
          : "summary" in kind
            ? { text: editedText(booking, kind), reply_markup: approvedKeyboard(booking.booking_code, dateStr) }
            : "status" in kind
              ? { text: closedText(booking, kind), reply_markup: closedKeyboard(booking.booking_code, dateStr) }
              : { text: typeChangedText(booking, kind, await getEffectiveRoomFeeCatalog(db)), reply_markup: pendingKeyboard(booking.booking_code, dateStr) };
    const sent = await callTelegram(cfg.token, "sendMessage", { chat_id: cfg.chatId, ...message, text: fitTelegramLimit(message.text) });
    return sent.ok ? { success: true } : { success: false, error: sent.error };
  } catch {
    return { success: false, error: "Telegram notification failed" }; // no err.message: could carry the token URL
  }
}

export const sendTelegramPendingNotification = (db: D1Database, bookingId: string) => sendBookingMessage(db, bookingId, "pending");
export const sendTelegramApprovedNotification = (db: D1Database, bookingId: string) => sendBookingMessage(db, bookingId, "approved");
export const sendTelegramClosedNotification = (db: D1Database, bookingId: string, info: ClosedInfo) => sendBookingMessage(db, bookingId, info);

/** A superadmin edited an already approved booking: current details, then what changed. */
function editedText(b: BookingWithDetails, info: EditedInfo): string {
  const { dateStr, timeStr } = formatBookingSchedule(b);
  const room = (id: string) => esc(ROOM_NAMES[id] || id);
  const rc = info.roomChange;
  // A room change states rooms and fee on their own lines; of the stored summary it keeps only the old date/time,
  // so coordinator, layout and catering edits stay out of the group.
  const changes = info.summary
    .replace(/^แก้ไขข้อมูลใบจองโดยผู้ดูแล: /, "")
    .split(" | ")
    .filter((c) => !rc || c.startsWith("วันเวลา: "));
  return [
    info.roomChange ? "🔁 <b>ROOM CHANGED · เปลี่ยนห้องประชุม</b>" : "✏️ <b>EDITED · แก้ไขใบจองที่อนุมัติแล้ว</b>",
    `🔖 รหัสการจอง: ${esc(b.booking_code)}`,
    "",
    `📌 กิจกรรม: <b>${esc(b.activity_name)}</b>`,
    ...(b.organization_name ? [`🏛️ หน่วยงาน: ${esc(b.organization_name)}`] : []),
    rc ? `🏢 ห้อง: ${room(rc.from)} → <b>${room(rc.to)}</b>` : `🏢 ห้อง: ${room(b.room_id)}`,
    `📅 วันที่: ${esc(dateStr)}`,
    `⏰ เวลา: ${esc(timeStr)}`,
    ...(rc ? [`💵 ค่าห้อง/วัน: ฿${rc.feeFrom.toLocaleString("th-TH")} → ฿${rc.feeTo.toLocaleString("th-TH")} (มัดจำ ฿${rc.deposit.toLocaleString("th-TH")})`] : []),
    `💰 ค่าบริการรวม: <b>${esc(formatFeeDisplay(bookingGrandTotal(b), b.meeting_type))}</b>`,
    ...(changes.length > 0 ? ["", "📝 สิ่งที่แก้ไข:", ...changes.map((c) => `• ${esc(c)}`)] : []),
    `👤 ผู้ดำเนินการ: ${esc(info.byAdmin)}`,
  ].join("\n");
}

export const sendTelegramEditedNotification = (db: D1Database, bookingId: string, info: EditedInfo) => sendBookingMessage(db, bookingId, info);

export const sendTelegramTypeChangedNotification = (db: D1Database, bookingId: string, info: TypeChangeInfo) => sendBookingMessage(db, bookingId, info);

export async function sendTelegramTestPing(db: D1Database, byAdmin: string): Promise<SendResult> {
  const cfg = await getSendConfig(db);
  if (!cfg) return { success: false, error: "ยังไม่ได้ตั้งค่า หรือปิดการแจ้งเตือน Telegram อยู่" };
  // The same builders real notices use, filled with made-up data and marked as samples.
  const booking = await buildSampleBooking(db);
  const nowSec = Math.floor(Date.now() / 1000);
  const todayStart = Math.floor((nowSec + 7 * 3600) / 86400) * 86400 - 7 * 3600;
  const rows = buildMockupDailySummaryRows(todayStart, await getEffectiveRoomFeeCatalog(db));
  // Same keyboards as the real notices: booking buttons, and the day's calendar under the last summary part.
  const bookingButtons = approvedKeyboard(booking.booking_code, epochToBangkokDateStr(booking.starts_at));
  const daily = buildDailyApprovedSummaryMessages(formatThaiEpochDate(nowSec, true), rows);
  const samples: [string, string, object?][] = [
    ["จองใหม่", approvedText(booking), bookingButtons],
    ["เปลี่ยนห้อง", editedText(booking, { byAdmin, summary: "ข้อมูลตัวอย่าง", roomChange: { from: "floor2", to: booking.room_id, feeFrom: booking.room_fee_thb ?? 0, feeTo: booking.room_fee_thb ?? 0, deposit: booking.deposit_thb ?? 0 } }), bookingButtons],
    ...daily.map((m, i): [string, string, object?] => [
      "สรุปรายวัน",
      m,
      i === daily.length - 1 ? approvedKeyboard(undefined, epochToBangkokDateStr(todayStart)) : undefined,
    ]),
    [
      "สรุปรายเดือน",
      monthlyText(reportCurrentMonth(new Date()), new Date(), {
        total_bookings: 3,
        total_hours: 9,
        cancelled_count: 1,
        financial: { grand_total_thb: booking.room_fee_thb! * 3 },
        rooms: [{ room_id: booking.room_id, room_name: booking.room_id, count: 3, hours: 9 }],
      }),
    ],
  ];
  for (const [label, body, reply_markup] of samples) {
    const text = fitTelegramLimit(`🧪 <b>[ทดสอบ] ข้อความตัวอย่าง</b> ส่งโดย ${esc(byAdmin)}\n${body}`);
    const sent = await callTelegram(cfg.token, "sendMessage", { chat_id: cfg.chatId, text, reply_markup });
    if (!sent.ok) return { success: false, error: `ส่งตัวอย่าง "${label}" ไม่สำเร็จ: ${sent.error}` };
  }
  return { success: true };
}

// ---------- daily 05:00 approved bookings summary ----------

export interface DailySummaryBookingRow {
  id: string;
  booking_code: string;
  room_id: string;
  activity_name: string;
  organization_name?: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  attendees_count: number;
  staff_count: number;
  starts_at: number;
  ends_at: number;
  setup_starts_at?: number | null;
  day_index?: number | null;
  days_total?: number | null;
  table_layout?: string | null;
  equipment_needed?: string | null;
  extra_details?: string | null;
  items?: { item_code?: string; item_name: string; quantity: number }[];
  payment_status?: string | null;
  payment_method?: string | null;
  deposit_thb?: number | null;
  group_due?: number | null;
}

/** Keeps the daily summary short; the rest is read in the calendar. */
function clipForSummary(text: string, max = 100): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}… ดูต่อในปฏิทิน` : text;
}

const THAI_WEEKDAYS_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/** Compute UTC epoch bounds [startSec, endSec] for the Bangkok (UTC+7) calendar date of `now`. */
export function getBangkokDayBounds(now: Date = new Date()): {
  startSec: number;
  endSec: number;
  dateStrThai: string;
  dateStrIso: string;
} {
  const bkkMs = now.getTime() + 7 * 3600 * 1000;
  const bkk = new Date(bkkMs);
  const y = bkk.getUTCFullYear();
  const m = bkk.getUTCMonth();
  const d = bkk.getUTCDate();
  const startBkkMs = Date.UTC(y, m, d, 0, 0, 0, 0);
  const startSec = Math.floor((startBkkMs - 7 * 3600 * 1000) / 1000);
  const endSec = startSec + 86400 - 1;
  const dayName = THAI_WEEKDAYS_FULL[bkk.getUTCDay()];
  const dateStrThai = `วัน${dayName}ที่ ${formatThaiEpochDate(startSec + 43200, true)}`;
  const dateStrIso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { startSec, endSec, dateStrThai, dateStrIso };
}

function formatDailySummaryBlock(
  b: DailySummaryBookingRow,
  idx: number,
  isAdvanceSetup: boolean
): string {
  const startClock = formatThaiEpochTime(b.starts_at).replace(" น.", "");
  const endClock = formatThaiEpochTime(b.ends_at);
  const dayTag =
    b.days_total && b.days_total > 1 ? ` (วันที่ ${b.day_index ?? 1}/${b.days_total})` : "";
  const org = b.organization_name?.trim() ? ` (${esc(b.organization_name.trim())})` : "";
  const room = esc(ROOM_NAMES[b.room_id] || b.room_id);
  const headerLine = isAdvanceSetup
    ? `<b>${idx + 1}. 🔧 ${esc(formatThaiEpochTime(b.setup_starts_at!))}</b> | ${room} (จัดเตรียมสำหรับ ${esc(formatThaiEpochDate(b.starts_at, true))} ${esc(startClock)}–${esc(endClock)})`
    : `<b>${idx + 1}. ⏰ ${esc(`${startClock} – ${endClock}`)}</b> | ${room}${esc(dayTag)}`;
  const setupLine =
    !isAdvanceSetup && b.setup_starts_at
      ? [`   🔧 เข้าจัดเตรียม: ${esc(formatThaiEpochTime(b.setup_starts_at))}`]
      : [];
  const layoutLine = b.table_layout?.trim()
    ? [`   🪑 โต๊ะ: ${esc(TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout)}`]
    : [];
  const eq = parseEquipment(b, Number.MAX_SAFE_INTEGER);
  const equipmentLine = eq !== "ไม่ได้ระบุ" ? [`   🎤 โสต: ${esc(clipForSummary(eq))}`] : [];
  const online = onlineMeetingUrl(b) ? formatOnlineMeeting(b) : null;
  const onlineLine = online ? [`   💻 ออนไลน์: ${esc(online)}`] : [];
  const cateringLine =
    !isAdvanceSetup && b.items && b.items.length > 0
      ? [`   🍽️ อาหาร: ${esc(formatCateringText({ items: b.items }))}`]
      : [];
  const snack = !isAdvanceSetup ? formatSnackTimes(b) : null;
  const snackLine = snack ? [`   ☕ เสิร์ฟ: ${esc(snack)}`] : [];
  const diet = !isAdvanceSetup ? formatDietSummary(b) : null;
  const dietLine = diet ? [`   🥗 พิเศษ: ${esc(diet)}`] : [];
  // No headcounts here: the food line counts sets (ชุด), and two sets of numbers confuse the kitchen.
  const audience = !isAdvanceSetup ? formatFoodAudience(b, false) : null;
  const audienceLine = audience ? [`   👥 จัดอาหารให้: ${esc(audience)}`] : [];

  return [
    headerLine,
    `   📌 <b>${esc(b.activity_name)}</b>${org}`,
    `   👤 ${esc(b.coordinator_name)} (${esc(phone(b.coordinator_phone))})`,
    `   👥 ${headcountText(b)}`,
    ...setupLine,
    ...layoutLine,
    ...equipmentLine,
    ...onlineLine,
    ...cateringLine,
    ...snackLine,
    ...dietLine,
    ...audienceLine,
    `   🔖 <a href="${esc(calendarBookingUrl(epochToBangkokDateStr(b.starts_at), b.booking_code))}">${esc(b.booking_code)} ดูในปฏิทิน</a>`,
  ].join("\n");
}

export function buildDailyApprovedSummaryMessages(
  dateStrThai: string,
  todayMeetings: DailySummaryBookingRow[],
  opts?: {
    advanceSetups?: DailySummaryBookingRow[];
    pendingCount?: number;
    maxChars?: number;
    prefix?: string;
  }
): string[] {
  const advanceSetups = opts?.advanceSetups ?? [];
  const pendingCount = opts?.pendingCount ?? 0;
  const maxChars = opts?.maxChars ?? 3500;
  const prefix = opts?.prefix ?? "";

  if (todayMeetings.length === 0 && advanceSetups.length === 0 && pendingCount > 0) {
    return [
      [
        `${prefix}🌅 <b>แจ้งเตือนรายการค้างอนุมัติวันนี้</b>`,
        `📅 ${esc(dateStrThai)}`,
        DIVIDER,
        `⚠️ วันนี้ยังไม่มีรายการที่อนุมัติ แต่มีรายการค้างอนุมัติ <b>${pendingCount}</b> รายการ — กรุณาตรวจสอบในระบบแอดมิน`,
        DIVIDER,
      ].join("\n"),
    ];
  }

  const subtitle =
    todayMeetings.length > 0 && advanceSetups.length > 0
      ? `📅 ${esc(dateStrThai)} • ประชุมวันนี้ <b>${todayMeetings.length}</b> รายการ • เข้าจัดเตรียมล่วงหน้า <b>${advanceSetups.length}</b> รายการ`
      : advanceSetups.length > 0
        ? `📅 ${esc(dateStrThai)} • เข้าจัดเตรียมล่วงหน้า <b>${advanceSetups.length}</b> รายการ`
        : `📅 ${esc(dateStrThai)} • ทั้งหมด <b>${todayMeetings.length}</b> รายการ`;

  const blocks: string[] = [
    ...todayMeetings.map((b, i) => formatDailySummaryBlock(b, i, false)),
    ...advanceSetups.map((b, i) => {
      const block = formatDailySummaryBlock(b, i, true);
      return i === 0 ? `🔧 <b>เข้าจัดเตรียมล่วงหน้าวันนี้</b>\n\n${block}` : block;
    }),
  ];

  const pendingFooter =
    pendingCount > 0
      ? `\n\n⚠️ มีรายการค้างอนุมัติวันนี้ <b>${pendingCount}</b> รายการ — กรุณาตรวจสอบในระบบแอดมิน`
      : "";

  const renderChunk = (
    chunkBlocks: string[],
    chunkPrefix: string,
    partTag: string,
    includeFooter: boolean
  ) =>
    [
      `${chunkPrefix}🌅 <b>สรุปรายการจองห้องประชุมวันนี้</b>${partTag}`,
      subtitle,
      DIVIDER,
      "",
      chunkBlocks.join("\n\n") + (includeFooter ? pendingFooter : ""),
      "",
      DIVIDER,
    ].join("\n");

  const chunks: string[][] = [];
  let current: string[] = [];
  const partReserve = maxChars < Number.MAX_SAFE_INTEGER ? " (99/99)" : "";

  for (const block of blocks) {
    const candidate = [...current, block];
    const est = renderChunk(
      candidate,
      chunks.length === 0 ? prefix : "",
      partReserve,
      pendingCount > 0
    );
    if (current.length > 0 && est.length > maxChars) {
      chunks.push(current);
      current = [block];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0 || chunks.length === 0) {
    chunks.push(current);
  }

  const total = chunks.length;
  return chunks.map((chunkBlocks, i) => {
    const rendered = renderChunk(
      chunkBlocks,
      i === 0 ? prefix : "",
      total > 1 ? ` (${i + 1}/${total})` : "",
      i === total - 1 && pendingCount > 0
    );
    return maxChars < Number.MAX_SAFE_INTEGER ? fitTelegramLimit(rendered, 4000) : rendered;
  });
}

export function buildDailyApprovedSummaryText(
  dateStrThai: string,
  bookings: DailySummaryBookingRow[]
): string {
  return buildDailyApprovedSummaryMessages(dateStrThai, bookings, {
    maxChars: Number.MAX_SAFE_INTEGER,
  })[0];
}

export type DailySummaryResult = {
  success: boolean;
  sent: boolean;
  count: number;
  skipped?: boolean;
  isMockup?: boolean;
  error?: string;
};

function buildMockupDailySummaryRows(
  startSec: number,
  fees: Record<string, Record<string, RoomFeeInfo>>
): DailySummaryBookingRow[] {
  const small = fees.hybridLearning.internal;
  const hall = fees.floor7.seminar;
  return [
    {
      id: "mock-1",
      booking_code: "BK-MOCK-001",
      room_id: "hybridLearning",
      activity_name: "ประชุมวางแผนงานประจำเดือน (ตัวอย่าง)",
      organization_name: "ศูนย์การศึกษาลำปาง",
      coordinator_name: "นางสาวทดสอบ ระบบ",
      coordinator_phone: "0812345678",
      attendees_count: 20,
      staff_count: 5,
      starts_at: startSec + Math.round(8.5 * 3600),
      ends_at: startSec + 12 * 3600,
      setup_starts_at: startSec + 8 * 3600,
      day_index: 1,
      days_total: 1,
      table_layout: "boardroom",
      equipment_needed: JSON.stringify({ items: ["ไมค์ตั้งโต๊ะ", "จอโปรเจคเตอร์"] }),
      extra_details: JSON.stringify({ snack_times: { morning: "10:00" } }),
      items: [{ item_name: "อาหารว่างรอบเช้า", quantity: 25 }],
      payment_status: "verified",
      deposit_thb: small.deposit,
      group_due: small.halfDayRate + small.deposit,
    },
    {
      id: "mock-2",
      booking_code: "BK-MOCK-002",
      room_id: "floor7",
      activity_name: "สัมมนาวิชาการประจำปี (ตัวอย่าง)",
      organization_name: "คณะพยาบาลศาสตร์",
      coordinator_name: "นายตัวอย่าง การจอง",
      coordinator_phone: "0898765432",
      attendees_count: 300,
      staff_count: 20,
      starts_at: startSec + 13 * 3600,
      ends_at: startSec + Math.round(16.5 * 3600),
      setup_starts_at: null,
      day_index: 1,
      days_total: 2,
      table_layout: "theater",
      equipment_needed: JSON.stringify({ items: ["ไมค์ลอย 2 ตัว", "ระบบเสียงห้องประชุม"] }),
      extra_details: JSON.stringify({
        snack_times: { afternoon: "14:30" },
        diet: { halal: 3, allergy: 1, allergy_note: "แพ้กุ้ง" },
      }),
      items: [
        { item_name: "อาหารว่างรอบบ่าย", quantity: 320 },
        { item_name: "อาหารกลางวันบุฟเฟ่ต์", quantity: 320 },
      ],
      payment_status: "unpaid",
      group_due: hall.halfDayRate * 2 + hall.deposit,
    },
  ];
}

/**
 * Send today's approved-bookings summary to Telegram (intended for 05:00 ICT daily cron).
 * Does NOT send any message when there are 0 approved and 0 pending bookings for today unless `options.fallbackMockup` is true.
 */
export async function sendTelegramDailyApprovedSummary(
  db: D1Database,
  now: Date = new Date(),
  encryptionSecretOverride?: string,
  options?: { fallbackMockup?: boolean }
): Promise<DailySummaryResult> {
  try {
    const { startSec, endSec, dateStrThai, dateStrIso } = getBangkokDayBounds(now);
    const [{ results }, pendingRow] = await Promise.all([
      db
        .prepare(
          // Payment is stored on the lead (day-1) row of a multi-day booking
          `SELECT b.id, b.booking_code, b.room_id, b.activity_name, b.organization_name,
                  b.coordinator_name, b.coordinator_phone, b.attendees_count, b.staff_count,
                  b.starts_at, b.ends_at, b.setup_starts_at, b.day_index, b.days_total,
                  b.table_layout, b.equipment_needed, b.extra_details,
                  l.payment_status, l.payment_method, l.deposit_thb,
                  (SELECT COALESCE(SUM(g.room_fee_thb), 0) + COALESCE(SUM(g.total_price_thb), 0) + COALESCE(MAX(g.deposit_thb), 0)
                     FROM bookings g WHERE g.id = l.id OR g.booking_group_id = l.id) AS group_due
           FROM bookings b
           JOIN bookings l ON l.id = COALESCE(b.booking_group_id, b.id)
           WHERE b.status = 'approved'
             AND (
               (b.starts_at >= ? AND b.starts_at <= ?)
               OR (b.setup_starts_at IS NOT NULL AND b.setup_starts_at >= ? AND b.setup_starts_at <= ?)
             )
           ORDER BY b.starts_at ASC`
        )
        .bind(startSec, endSec, startSec, endSec)
        .all<DailySummaryBookingRow>(),
      db
        .prepare(
          `SELECT COUNT(*) AS c
           FROM bookings
           WHERE status = 'pending'
             AND (
               (starts_at >= ? AND starts_at <= ?)
               OR (setup_starts_at IS NOT NULL AND setup_starts_at >= ? AND setup_starts_at <= ?)
             )`
        )
        .bind(startSec, endSec, startSec, endSec)
        .first<{ c: number }>(),
    ]);

    const rows = results ?? [];
    const todayMeetings = rows.filter((r) => r.starts_at >= startSec && r.starts_at <= endSec);
    const advanceSetups = rows
      .filter((r) => r.starts_at < startSec || r.starts_at > endSec)
      .sort((a, b) => (a.setup_starts_at ?? 0) - (b.setup_starts_at ?? 0));
    const pendingCount = Number(pendingRow?.c ?? 0);
    const approvedTotal = todayMeetings.length + advanceSetups.length;

    if (todayMeetings.length > 0) {
      const itemsByBooking = new Map<string, { item_code: string; item_name: string; quantity: number }[]>();
      const chunkSize = 80;
      for (let i = 0; i < todayMeetings.length; i += chunkSize) {
        const ids = todayMeetings.slice(i, i + chunkSize).map((r) => r.id);
        const placeholders = ids.map(() => "?").join(", ");
        const res = await db
          .prepare(
            `SELECT booking_id, item_code, item_name, quantity FROM booking_items
             WHERE booking_id IN (${placeholders}) ORDER BY rowid ASC`
          )
          .bind(...ids)
          .all<{ booking_id: string; item_code: string; item_name: string; quantity: number }>();
        for (const row of res.results ?? []) {
          const list = itemsByBooking.get(row.booking_id);
          if (list) list.push({ item_code: row.item_code, item_name: row.item_name, quantity: row.quantity });
          else itemsByBooking.set(row.booking_id, [{ item_code: row.item_code, item_name: row.item_name, quantity: row.quantity }]);
        }
      }
      for (const meeting of todayMeetings) {
        meeting.items = itemsByBooking.get(meeting.id);
      }
    }

    if (approvedTotal === 0 && pendingCount === 0 && !options?.fallbackMockup) {
      return { success: true, sent: false, count: 0, skipped: true };
    }

    const isMockup = approvedTotal === 0 && pendingCount === 0;
    const effectiveMeetings = isMockup ? buildMockupDailySummaryRows(startSec, await getEffectiveRoomFeeCatalog(db)) : todayMeetings;
    const effectiveAdvance = isMockup ? [] : advanceSetups;
    const effectiveCount = effectiveMeetings.length + effectiveAdvance.length;

    const cfg = await getSendConfig(db, encryptionSecretOverride);
    if (!cfg) {
      return {
        success: true,
        sent: false,
        count: effectiveCount,
        skipped: true,
        ...(isMockup ? { isMockup: true } : {}),
      };
    }

    const messages = buildDailyApprovedSummaryMessages(dateStrThai, effectiveMeetings, {
      advanceSetups: effectiveAdvance,
      pendingCount: isMockup ? 0 : pendingCount,
      prefix: isMockup
        ? "🧪 <i>[ข้อความทดสอบ Mockup — วันนี้ไม่มีรายการจองที่อนุมัติ]</i>\n\n"
        : undefined,
    });

    for (let i = 0; i < messages.length; i++) {
      const isLast = i === messages.length - 1;
      const sent = await callTelegram(cfg.token, "sendMessage", {
        chat_id: cfg.chatId,
        text: messages[i],
        ...(isLast ? { reply_markup: approvedKeyboard(undefined, dateStrIso) } : {}),
      });
      if (!sent.ok) {
        return {
          success: false,
          sent: i > 0,
          count: effectiveCount,
          ...(isMockup ? { isMockup: true } : {}),
          error: sent.error,
        };
      }
    }

    return {
      success: true,
      sent: true,
      count: effectiveCount,
      ...(isMockup ? { isMockup: true } : {}),
    };
  } catch {
    return {
      success: false,
      sent: false,
      count: 0,
      error: "ส่งสรุปรายการจองประจำวันเข้า Telegram ไม่สำเร็จ",
    };
  }
}

/** Sent by the cron on isMonthlyReportDay: room usage for the current month, approved bookings only. */
export async function sendTelegramMonthlySummary(
  db: D1Database,
  now: Date = new Date(),
  encryptionSecretOverride?: string
): Promise<SendResult> {
  try {
    const cfg = await getSendConfig(db, encryptionSecretOverride);
    if (!cfg) return { success: true, skipped: true };

    const monthKey = reportCurrentMonth(now);
    const text = monthlyText(monthKey, now, await getMonthlyReport(db, monthKey));
    const sent = await callTelegram(cfg.token, "sendMessage", { chat_id: cfg.chatId, text: fitTelegramLimit(text) });
    return sent.ok ? { success: true } : { success: false, error: sent.error };
  } catch {
    return { success: false, error: "ส่งสรุปรายเดือนเข้า Telegram ไม่สำเร็จ" };
  }
}

/** The /report page of the current month as a PDF file; sent after the text summary. */
export async function sendTelegramMonthlyPdf(
  db: D1Database,
  renderPdf: (monthKey: string) => Promise<Uint8Array>,
  now: Date = new Date(),
  encryptionSecretOverride?: string,
  options: { test?: boolean } = {}
): Promise<SendResult> {
  try {
    const cfg = await getSendConfig(db, encryptionSecretOverride);
    if (!cfg) return { success: true, skipped: true };

    const monthKey = reportCurrentMonth(now);
    let pdf: Uint8Array;
    try {
      pdf = await renderPdf(monthKey);
    } catch (e) {
      console.error("[monthly-pdf] render failed", e instanceof Error ? e.message : "unknown");
      return { success: false, error: "สร้างไฟล์ PDF รายงานไม่สำเร็จ" };
    }

    const form = new FormData();
    form.append("chat_id", cfg.chatId);
    form.append("caption", `${options.test ? "[ทดสอบ] " : ""}รายงานการใช้ห้องประชุม ${thaiMonthYearFull(monthKey)}`);
    form.append("document", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), `monthly-report-${monthKey}.pdf`);
    const sent = await callTelegram(cfg.token, "sendDocument", form);
    return sent.ok ? { success: true } : { success: false, error: sent.error };
  } catch {
    return { success: false, error: "ส่งไฟล์รายงานเข้า Telegram ไม่สำเร็จ" };
  }
}

function monthlyText(
  monthKey: string,
  now: Date,
  report: {
    total_bookings: number;
    total_hours: number;
    cancelled_count: number;
    financial: { grand_total_thb: number };
    rooms: { room_id: string; room_name: string; count: number; hours: number }[];
  }
): string {
  const used = report.rooms.filter((r) => r.count > 0);
  return [
    `📊 <b>สรุปการใช้ห้องประชุม ${esc(thaiMonthYearFull(monthKey))}</b>`,
    `ข้อมูล ณ ${esc(formatThaiEpochDate(Math.floor(now.getTime() / 1000), true))} (รวมที่จองล่วงหน้าถึงสิ้นเดือน)`,
    "",
    `✅ อนุมัติ: <b>${report.total_bookings}</b> รายการ • ${report.total_hours.toLocaleString("th-TH")} ชม.`,
    `❌ ยกเลิกการจอง: ${report.cancelled_count} รายการ`,
    `💰 ยอดรวม: ฿${report.financial.grand_total_thb.toLocaleString("th-TH")}`,
    ...(used.length > 0
      ? ["", ...used.map((r) => `• ${esc(ROOM_NAMES[r.room_id] || r.room_name)}: ${r.count} ครั้ง / ${r.hours.toLocaleString("th-TH")} ชม.`)]
      : []),
  ].join("\n");
}
