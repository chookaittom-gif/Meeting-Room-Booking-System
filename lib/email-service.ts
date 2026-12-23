import {
  attachGroupMenus,
  bookingGrandTotal,
  BookingWithDetails,
  formatBookingSchedule,
  groupFoodTotal,
  MEETING_TYPE_NAMES,
  menusDiffer,
  ROOM_NAMES,
  SITE_URL,
  TABLE_LAYOUT_NAMES,
} from "./line-service";
import {
  formatDietSummary,
  formatLunchDietBreakdown,
  formatOnlineMeeting,
  formatSetupTime,
  formatSnackTimes,
  formatFoodAudience,
  onlineMeetingUrl,
  parseExtraDetails,
} from "./booking-extras";
import { isValidMeetingUrl, lunchHeadcountForItem, CASH_PAYMENT_INFO, type BookingExtraDetails } from "./types";
import { TERMS_CONTACT } from "./terms";
import { getActiveEmailProvider, getEmailAndPaymentSettings, PaymentBankInfo, sendEmailViaGasBridge } from "./gas-bridge";

function escHtml(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function randomHexToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ensures the lead booking row has a unique payment_token and returns it. */
export async function ensurePaymentToken(db: D1Database, leadBookingId: string): Promise<string> {
  const existing = await db
    .prepare("SELECT payment_token FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<{ payment_token: string | null }>();
  if (existing?.payment_token) return existing.payment_token;

  const token = randomHexToken(32);
  await db
    .prepare("UPDATE bookings SET payment_token = ? WHERE id = ? AND payment_token IS NULL")
    .bind(token, leadBookingId)
    .run();

  const after = await db
    .prepare("SELECT payment_token FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<{ payment_token: string | null }>();
  return after?.payment_token || token;
}

interface EmailBookingItem {
  item_code: string;
  item_name: string;
  quantity: number;
  unit_price?: number;
  subtotal: number;
}

export interface EmailBookingRow extends Omit<BookingWithDetails, "items"> {
  coordinator_email?: string | null;
  invoice_requested?: number;
  invoice_name?: string | null;
  invoice_address?: string | null;
  invoice_tax_id?: string | null;
  invoice_branch?: string | null;
  payment_token?: string | null;
  payment_method?: string | null;
  items?: EmailBookingItem[];
}

async function fetchBookingForEmail(db: D1Database, leadBookingId: string): Promise<EmailBookingRow | null> {
  const booking = await db
    .prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<EmailBookingRow>();
  if (!booking) return null;

  const { results } = await db
    .prepare("SELECT item_code, item_name, quantity, unit_price, subtotal FROM booking_items WHERE booking_id = ?")
    .bind(leadBookingId)
    .all<EmailBookingItem>();
  booking.items = results || [];
  await attachGroupMenus(db, booking);
  return booking;
}

export function renderEmailShell(title: string, badge: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="th">
<body style="margin:0;padding:24px;background:#f5f3f9;font-family:'Sarabun','Noto Sans Thai',sans-serif;color:#18181b;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e2ea;">
    <div style="background:#582c83;padding:20px 24px;color:#ffffff;">
      <div style="font-size:12px;opacity:0.85;margin-bottom:4px;">ระบบจองห้องประชุม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</div>
      <h1 style="margin:0;font-size:20px;line-height:1.3;">${escHtml(title)}</h1>
      <span style="display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.18);font-size:12px;font-weight:bold;">${escHtml(badge)}</span>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#faf8fd;border-top:1px solid #e4e2ea;font-size:12px;color:#71717a;">
      อีเมลฉบับนี้ส่งจากระบบอัตโนมัติของระบบจองห้องประชุม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง
    </div>
  </div>
</body>
</html>`;
}

const BKK_OFFSET_MS = 7 * 3600 * 1000;
const THAI_FULL_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

/**
 * Payment deadline in Asia/Bangkok.
 * Internal units: 3 days from the first day of use (or from approval, if approved later).
 * External: 3 working days (Mon–Fri; public holidays unknown) after approval, but before the event.
 * Cash closes at 16:30 (counter open daily), transfers at 23:59.
 */
export function computePaymentDeadline(
  startsAtEpoch: number,
  approvedAtMs = Date.now(),
  meetingType?: string,
  isCash = false
): { dateText: string; timeText: string; capped: boolean; overdue: boolean } {
  const DAY = 86400000;
  const appBkkMs = approvedAtMs + BKK_OFFSET_MS;
  const startBkkMs = startsAtEpoch * 1000 + BKK_OFFSET_MS;
  const appDay = Math.floor(appBkkMs / DAY) * DAY;
  const startDay = Math.floor(startBkkMs / DAY) * DAY;
  const cutoff = (isCash ? 16 * 60 + 30 : 23 * 60 + 59) * 60000;

  let deadlineMs: number;
  let capped = false;
  let overdue = false; // approved too late for the normal deadline: pay before the event starts
  if (meetingType === "internal") {
    deadlineMs = Math.max(startDay, appDay) + 3 * DAY + cutoff;
  } else {
    let day = appDay;
    for (let n = 0; n < 3; ) {
      day += DAY;
      if (![0, 6].includes(new Date(day).getUTCDay())) n++;
    }
    const normalEnd = day + cutoff;
    const dayBeforeEnd = startDay - DAY + cutoff;
    if (dayBeforeEnd >= normalEnd) {
      deadlineMs = normalEnd;
    } else {
      capped = true;
      overdue = dayBeforeEnd < appBkkMs;
      deadlineMs = overdue ? startBkkMs : dayBeforeEnd;
    }
  }

  const d = new Date(deadlineMs);
  const dateText = `${d.getUTCDate()} ${THAI_FULL_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}`;
  const timeText = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} น.`;
  return { dateText, timeText, capped, overdue };
}

/** True when the cash counter (daily 08:30–16:30 Bangkok) is open at some point in [fromMs, untilMs). */
function counterOpensBefore(fromMs: number, untilMs: number): boolean {
  const DAY = 86400000;
  const from = fromMs + BKK_OFFSET_MS;
  const day = Math.floor(from / DAY) * DAY;
  const closedToday = from >= day + (16 * 60 + 30) * 60000;
  const open = (closedToday ? day + DAY : day) + (8 * 60 + 30) * 60000;
  return Math.max(from, open) < untilMs + BKK_OFFSET_MS;
}

/** One sentence shared by the email and the pay page. */
export function paymentDeadlineText(startsAtEpoch: number, meetingType: string, approvedAtMs = Date.now(), isCash = false): string {
  const { dateText, timeText, capped, overdue } = computePaymentDeadline(startsAtEpoch, approvedAtMs, meetingType, isCash);
  if (overdue) {
    // Cash is only taken 08:30–16:30: with no such time left before the start, the date would be unmeetable.
    if (isCash && !counterOpensBefore(approvedAtMs, startsAtEpoch * 1000)) {
      return `กรุณาติดต่อ${TERMS_CONTACT} เพื่อนัดชำระก่อนเริ่มใช้งาน`;
    }
    return `ชำระก่อนเริ่มใช้งาน (${dateText} เวลา ${timeText})`;
  }
  const bkkDay = (ms: number) => Math.floor((ms + BKK_OFFSET_MS) / 86400000);
  const rule =
    meetingType === "internal"
      ? bkkDay(approvedAtMs) > bkkDay(startsAtEpoch * 1000) ? "ภายใน 3 วันหลังการอนุมัติ" : "ภายใน 3 วันตั้งแต่วันเริ่มใช้อาคาร"
      : capped ? "ก่อนวันใช้งาน" : "ภายใน 3 วันทำการหลังการอนุมัติ";
  return `${rule} (ครบกำหนดวันที่ ${dateText} เวลา ${timeText})`;
}

function formatPaymentTerms(
  startsAtEpoch: number,
  hasDeposit: boolean,
  meetingType: string,
  isCash: boolean
): { html: string; text: string } {
  const title = hasDeposit ? "เงื่อนไขการชำระเงินมัดจำ" : "เงื่อนไขการชำระเงิน";
  const bullets = [
    `กำหนดชำระ: ${paymentDeadlineText(startsAtEpoch, meetingType, Date.now(), isCash)}`,
    isCash
      ? `ช่องทาง: ${CASH_PAYMENT_INFO}`
      : `การแจ้งหลักฐาน: อัปโหลดสลิปการโอนเงินในระบบจอง${meetingType === "internal" ? "" : " เพื่อยืนยันสิทธิ์การใช้ห้อง"}`,
    meetingType === "internal"
      ? "หากไม่ชำระตามกำหนด ทางศูนย์ฯ จะติดตามทวงถามการชำระเงิน"
      : "กรณียกเลิก: หากไม่ชำระตามกำหนด ทางศูนย์ฯ ขอสงวนสิทธิ์ยกเลิกการจองเพื่อคืนสิทธิ์ให้ผู้อื่น",
  ];
  const html = `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;font-size:13px;color:#7c2d12;">
    <div style="font-weight:bold;margin-bottom:6px;">${escHtml(title)}</div>
    <ul style="margin:0;padding-left:18px;line-height:1.6;">
      ${bullets.map((line) => `<li>${escHtml(line)}</li>`).join("")}
    </ul>
  </div>`;
  const text = `${title}:\n${bullets.map((line) => `• ${line}`).join("\n")}`;
  return { html, text };
}

export function formatBankHtml(bank: PaymentBankInfo): string {
  const qrUrl = bank.qr_code_url && isValidMeetingUrl(bank.qr_code_url) ? bank.qr_code_url : "";
  if (!bank.bank_name && !bank.account_number && !bank.account_name && !qrUrl) return "";
  return `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #d8c7eb;">
    <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลบัญชีสำหรับโอนชำระเงิน</div>
    ${bank.bank_name ? `<div>ธนาคาร: <strong>${escHtml(bank.bank_name)}</strong></div>` : ""}
    ${bank.account_name ? `<div>ชื่อบัญชี: <strong>${escHtml(bank.account_name)}</strong></div>` : ""}
    ${bank.account_number ? `<div>เลขที่บัญชี: <strong style="font-family:monospace;font-size:15px;">${escHtml(bank.account_number)}</strong></div>` : ""}
    ${bank.note ? `<div style="margin-top:4px;font-size:12px;color:#595963;">${escHtml(bank.note)}</div>` : ""}
    ${
      qrUrl
        ? `<div style="margin-top:12px;text-align:center;">
      <div style="display:inline-block;background:#ffffff;padding:12px;border-radius:12px;border:1px solid #e4e2ea;">
        <img src="${escHtml(qrUrl)}" alt="QR Code สำหรับโอนชำระเงิน" width="200" style="display:block;width:200px;max-width:100%;height:auto;border-radius:8px;" />
      </div>
      <div style="margin-top:6px;font-size:12px;color:#595963;">สแกน QR Code เพื่อโอนชำระเงิน</div>
      <div style="margin-top:4px;">
        <a href="${escHtml(qrUrl)}" target="_blank" rel="noopener noreferrer" style="color:#582c83;font-size:12px;font-weight:bold;text-decoration:underline;">เปิดดูภาพ QR Code</a>
      </div>
    </div>`
        : ""
    }
  </div>`;
}

export function formatBankText(bank: PaymentBankInfo): string {
  const qrUrl = bank.qr_code_url && isValidMeetingUrl(bank.qr_code_url) ? bank.qr_code_url : "";
  if (!bank.bank_name && !bank.account_number && !bank.account_name && !qrUrl) return "";
  const lines = ["ข้อมูลบัญชีสำหรับโอนชำระเงิน:"];
  if (bank.bank_name) lines.push(`ธนาคาร: ${bank.bank_name}`);
  if (bank.account_name) lines.push(`ชื่อบัญชี: ${bank.account_name}`);
  if (bank.account_number) lines.push(`เลขที่บัญชี: ${bank.account_number}`);
  if (bank.note) lines.push(`หมายเหตุ: ${bank.note}`);
  if (qrUrl) lines.push(`QR Code สำหรับโอนเงิน: ${qrUrl}`);
  return `\n${lines.join("\n")}`;
}

function parseEquipmentSummary(raw: string | null | undefined): { summary: string | null; notes: string | null } {
  if (!raw) return { summary: null, notes: null };
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const items = Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items.join(", ") : "";
    const other = parsed.other ? `อื่นๆ: ${parsed.other}` : "";
    const combined = [items, other].filter(Boolean).join(" | ");
    return {
      summary: combined || null,
      notes: parsed.notes ? String(parsed.notes) : null,
    };
  } catch {
    return { summary: String(raw), notes: null };
  }
}

function renderDetailRow(label: string, valueHtml: string, isFirst = false): string {
  const border = isFirst ? "" : "border-top:1px solid #f0eef5;";
  return `<tr><td style="padding:7px 8px 7px 0;color:#595963;width:150px;vertical-align:top;${border}">${escHtml(label)}</td><td style="padding:7px 0;vertical-align:top;${border}">${valueHtml}</td></tr>`;
}

function renderFoodTableBlock(
  items: EmailBookingItem[],
  opts: {
    heading?: string;
    totalLabel: string;
    totalValue: number;
    diet?: BookingExtraDetails["diet"] | null;
  }
): { html: string; text: string } {
  if (!items || items.length === 0) {
    return { html: "", text: "" };
  }
  const rowsHtml = items
    .map((it) => {
      const unit = it.unit_price ?? (it.quantity > 0 ? Math.round(it.subtotal / it.quantity) : 0);
      return `<tr>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;">${escHtml(it.item_name)}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;white-space:nowrap;">${it.quantity.toLocaleString()}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;white-space:nowrap;">${unit.toLocaleString()}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;font-weight:bold;white-space:nowrap;">${it.subtotal.toLocaleString()}</td>
      </tr>`;
    })
    .join("");

  const lunchHeadcount = items.reduce((sum, it) => sum + lunchHeadcountForItem(it.item_code, it.quantity), 0);
  const breakdown = formatLunchDietBreakdown(lunchHeadcount, opts.diet);

  const html = `
    ${opts.heading ? `<div style="font-size:13px;font-weight:bold;color:#582c83;margin:10px 0 6px;">${escHtml(opts.heading)}</div>` : ""}
    <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #e4e2ea;border-radius:10px;">
      <thead>
        <tr style="background:#faf8fd;color:#595963;">
          <th style="padding:8px 6px;text-align:left;">รายการ</th>
          <th style="padding:8px 6px;text-align:right;">จำนวน</th>
          <th style="padding:8px 6px;text-align:right;">ราคา/หน่วย</th>
          <th style="padding:8px 6px;text-align:right;">รวม (บาท)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#faf8fd;">
          <td colspan="3" style="padding:8px 6px;border-top:1px solid #e4e2ea;font-weight:bold;color:#18181b;">${escHtml(opts.totalLabel)}</td>
          <td style="padding:8px 6px;border-top:1px solid #e4e2ea;text-align:right;font-weight:bold;color:#582c83;">${opts.totalValue.toLocaleString()} บาท</td>
        </tr>
      </tbody>
    </table>
    ${
      breakdown
        ? `<div style="margin-top:8px;padding:8px 12px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:12px;color:#065f46;">สรุปจัดเตรียมอาหารกลางวัน: ${escHtml(breakdown)}</div>`
        : ""
    }`;

  const textLines: string[] = [];
  if (opts.heading) textLines.push(opts.heading);
  for (const it of items) {
    const unit = it.unit_price ?? (it.quantity > 0 ? Math.round(it.subtotal / it.quantity) : 0);
    textLines.push(`- ${it.item_name} × ${it.quantity} (@${unit.toLocaleString()} = ${it.subtotal.toLocaleString()} บาท)`);
  }
  textLines.push(`${opts.totalLabel}: ${opts.totalValue.toLocaleString()} บาท`);
  if (breakdown) textLines.push(`สรุปจัดเตรียมอาหารกลางวัน: ${breakdown}`);

  return { html, text: textLines.join("\n") };
}

/** Email Round 1: Sent immediately after booking submission with full booking summary & status lookup link. */
export async function sendBookingReceivedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string,
  /** Made-up booking for the admin sample button: sent even while auto email is off, nothing read or written. */
  sample?: EmailBookingRow
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    // Short-circuit before querying DB when GAS Bridge is unconfigured (keeps D1 query budget lean)
    const provider = await getActiveEmailProvider();
    if (!provider) return { ok: false, skipped: true };

    const settings = await getEmailAndPaymentSettings(db);
    if (!sample && !settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = sample ?? (await fetchBookingForEmail(db, leadBookingId));
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const roomName = ROOM_NAMES[b.room_id] || b.room_id;
    const sched = formatBookingSchedule(b);
    const schedule = `${sched.dateStr} (${sched.timeStr})`;
    const layoutName = TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout;
    const meetingName = MEETING_TYPE_NAMES[b.meeting_type] || b.meeting_type;
    const days = b.days_total && b.days_total > 1 ? b.days_total : 1;
    const roomTotal = (b.room_fee_thb ?? 0) * days;
    const foodTotal = groupFoodTotal(b);
    const totalDue = bookingGrandTotal(b);
    const deposit = b.deposit_thb ?? 0;
    // Chosen method, only when there is money to pay
    const payMethod = totalDue > 0 || deposit > 0 ? (b.payment_method === "cash" ? "เงินสด" : "โอนเงิน") : null;
    const totalPeople = (b.attendees_count ?? 0) + (b.staff_count ?? 0);

    const setupTime = formatSetupTime(b);
    const dietSummary = formatDietSummary(b);
    const snackTimes = formatSnackTimes(b);
    const audienceText = formatFoodAudience(b);
    const onlineMeetingText = formatOnlineMeeting(b);
    const onlineUrl = onlineMeetingUrl(b);
    const eq = parseEquipmentSummary(b.equipment_needed);
    const extraDiet = parseExtraDetails(b.extra_details)?.diet ?? null;
    const statusUrl = `${baseUrl}/status?code=${encodeURIComponent(b.booking_code)}`;

    // 1. Activity & Coordinator section
    const activityRows = [
      renderDetailRow("รหัสการจอง", `<strong style="color:#582c83;">${escHtml(b.booking_code)}</strong>`, true),
      renderDetailRow("กิจกรรม", `<strong>${escHtml(b.activity_name)}</strong>`),
      ...(b.project_name ? [renderDetailRow("โครงการ", escHtml(b.project_name))] : []),
      renderDetailRow("ลักษณะงาน", escHtml(meetingName)),
      ...(b.organization_name ? [renderDetailRow("หน่วยงาน", escHtml(b.organization_name))] : []),
      renderDetailRow(
        "ผู้ประสานงาน",
        `${escHtml(b.coordinator_name)}${b.coordinator_phone ? ` (โทร ${escHtml(b.coordinator_phone)})` : ""}`
      ),
      renderDetailRow("อีเมล", escHtml(to)),
    ].join("");

    // 2. Room & Schedule section
    const onlineValueHtml = onlineMeetingText
      ? onlineUrl
        ? `${escHtml(onlineMeetingText.split(" – ")[0])} – <a href="${escHtml(onlineUrl)}" target="_blank" rel="noopener noreferrer" style="color:#582c83;text-decoration:underline;word-break:break-all;">${escHtml(onlineUrl)}</a>`
        : escHtml(onlineMeetingText)
      : "";
    const equipValueHtml = eq.summary
      ? `${escHtml(eq.summary)}${eq.notes ? `<div style="margin-top:2px;font-size:12px;color:#595963;">หมายเหตุ: ${escHtml(eq.notes)}</div>` : ""}`
      : "";

    const roomRows = [
      renderDetailRow("ห้องประชุม", `<strong>${escHtml(roomName)}</strong>`, true),
      renderDetailRow("วันและเวลา", escHtml(schedule)),
      ...(setupTime ? [renderDetailRow("เข้าจัดเตรียม/ซ้อม", escHtml(setupTime))] : []),
      ...(onlineValueHtml ? [renderDetailRow("ประชุมออนไลน์", onlineValueHtml)] : []),
      ...(dietSummary ? [renderDetailRow("อาหารพิเศษ/แพ้อาหาร", escHtml(dietSummary))] : []),
      ...(snackTimes ? [renderDetailRow("เวลาเสิร์ฟอาหารว่าง", escHtml(snackTimes))] : []),
      ...(audienceText ? [renderDetailRow("จัดอาหารให้", escHtml(audienceText))] : []),
      renderDetailRow(
        "จำนวนผู้เข้าร่วม",
        `ผู้เข้าร่วม ${b.attendees_count} + เจ้าหน้าที่ ${b.staff_count} = รวม ${totalPeople} คน`
      ),
      renderDetailRow(
        "ผังโต๊ะ / ที่นั่งพิเศษ",
        `${escHtml(layoutName)} • VVIP: ${b.vvip_seats ?? 0} | VIP: ${b.vip_seats ?? 0}`
      ),
      ...(equipValueHtml ? [renderDetailRow("อุปกรณ์และสิ่งอำนวยความสะดวก", equipValueHtml)] : []),
    ].join("");

    // 3. Cost Breakdown section
    const depositBannerHtml =
      deposit > 0
        ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:13px;color:#92400e;">
            เงินมัดจำการจองห้อง: <strong>${deposit.toLocaleString()} บาท</strong>${days > 1 ? " (ครั้งเดียว)" : ""}
          </div>`
        : b.meeting_type === "internal"
          ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:13px;color:#065f46;">
              <strong>สิทธิ์การใช้งานภายในองค์กร:</strong> ยกเว้นเงินมัดจำ (0 บาท)
            </div>`
          : "";

    // 4. Food & Beverage table(s)
    let foodHtml = "";
    let foodText = "";
    if (b.day_menus && menusDiffer(b.day_menus)) {
      const blocks = b.day_menus
        .filter((m) => m.items.length > 0)
        .map((m) =>
          renderFoodTableBlock(m.items, {
            heading: `วันที่ ${m.day_index}`,
            totalLabel: `รวมค่าอาหารวันที่ ${m.day_index}`,
            totalValue: m.total_price_thb,
            diet: extraDiet,
          })
        );
      if (blocks.length > 0) {
        foodHtml = blocks.map((blk) => blk.html).join("");
        foodText = blocks.map((blk) => blk.text).join("\n\n");
      }
    } else if (b.items && b.items.length > 0) {
      const perDaySum = b.items.reduce((s, it) => s + it.subtotal, 0);
      const totalLabel =
        days > 1
          ? `รวมค่าอาหารและเครื่องดื่ม (${perDaySum.toLocaleString()} บาท/วัน × ${days} วัน)`
          : "รวมค่าอาหารและเครื่องดื่ม";
      const blk = renderFoodTableBlock(b.items, {
        totalLabel,
        totalValue: foodTotal,
        diet: extraDiet,
      });
      foodHtml = blk.html;
      foodText = blk.text;
    }

    // 5. Invoice section (only when requested)
    const invoiceHtml = b.invoice_requested
      ? `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;font-size:13px;">
          <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลออกใบเสร็จรับเงินที่ระบุไว้</div>
          <div>ชื่อ/หน่วยงาน: <strong>${escHtml(b.invoice_name)}</strong>${b.invoice_branch ? ` (${escHtml(b.invoice_branch)})` : ""}</div>
          <div>เลขประจำตัวผู้เสียภาษี: ${escHtml(b.invoice_tax_id)}</div>
          ${b.invoice_address ? `<div>ที่อยู่: ${escHtml(b.invoice_address)}</div>` : ""}
        </div>`
      : "";

    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p>ระบบได้รับคำขอจองห้องประชุมของท่านเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างรอผู้ดูแลระบบตรวจสอบและอนุมัติ</p>

      <div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลกิจกรรมและผู้ประสานงาน</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">${activityRows}</table>
      </div>

      <div style="margin-top:14px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ห้องและช่วงเวลา</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">${roomRows}</table>
      </div>

      <div style="margin-top:14px;padding:14px 16px;border-radius:12px;background:#ffffff;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:8px;">สรุปประมาณการค่าใช้จ่าย</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:5px 0;color:#595963;">ค่าบำรุงสถานที่/ค่าห้อง (${days} วัน)</td>
            <td style="padding:5px 0;text-align:right;font-weight:bold;">${roomTotal.toLocaleString()} บาท</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#595963;border-top:1px solid #f0eef5;">ค่าอาหารและเครื่องดื่ม</td>
            <td style="padding:5px 0;text-align:right;font-weight:bold;border-top:1px solid #f0eef5;">${foodTotal.toLocaleString()} บาท</td>
          </tr>
          <tr>
            <td style="padding:8px 0 4px;font-weight:bold;color:#18181b;border-top:1px solid #e4e2ea;">ยอดรวมทั้งสิ้น (รวม VAT)</td>
            <td style="padding:8px 0 4px;text-align:right;font-weight:bold;font-size:15px;color:#582c83;border-top:1px solid #e4e2ea;">${totalDue.toLocaleString()} บาท</td>
          </tr>
        </table>
        ${depositBannerHtml}
        ${payMethod ? `<div style="margin-top:10px;font-size:13px;">ช่องทางชำระเงินที่เลือก: <strong>${payMethod}</strong></div>` : ""}
      </div>

      ${
        foodHtml
          ? `<div style="margin-top:14px;">
              <div style="font-weight:bold;color:#18181b;margin-bottom:6px;">รายละเอียดอาหารและเครื่องดื่มที่เลือก</div>
              ${foodHtml}
            </div>`
          : ""
      }

      ${invoiceHtml}

      <div style="margin-top:20px;text-align:center;">
        <a href="${escHtml(statusUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">ตรวจสอบสถานะการจอง</a>
      </div>`;

    const subject = `${sample ? "[ทดสอบ] " : ""}[ระบบจองห้องประชุม] ยืนยันรับคำขอจอง ${b.booking_code} - ${b.activity_name}`;
    const textLines = [
      `เรียน คุณ${b.coordinator_name}`,
      `ระบบได้รับคำขอจองห้องประชุมรหัส ${b.booking_code} เรียบร้อยแล้ว`,
      ``,
      `[ข้อมูลกิจกรรมและผู้ประสานงาน]`,
      `รหัสการจอง: ${b.booking_code}`,
      `กิจกรรม: ${b.activity_name}`,
      ...(b.project_name ? [`โครงการ: ${b.project_name}`] : []),
      `ลักษณะงาน: ${meetingName}`,
      ...(b.organization_name ? [`หน่วยงาน: ${b.organization_name}`] : []),
      `ผู้ประสานงาน: ${b.coordinator_name}${b.coordinator_phone ? ` (โทร ${b.coordinator_phone})` : ""}`,
      `อีเมล: ${to}`,
      ``,
      `[ห้องและช่วงเวลา]`,
      `ห้องประชุม: ${roomName}`,
      `วันและเวลา: ${schedule}`,
      ...(setupTime ? [`เข้าจัดเตรียม/ซ้อม: ${setupTime}`] : []),
      ...(onlineMeetingText ? [`ประชุมออนไลน์: ${onlineMeetingText}`] : []),
      ...(dietSummary ? [`อาหารพิเศษ/แพ้อาหาร: ${dietSummary}`] : []),
      ...(snackTimes ? [`เวลาเสิร์ฟอาหารว่าง: ${snackTimes}`] : []),
      ...(audienceText ? [`จัดอาหารให้: ${audienceText}`] : []),
      `จำนวนผู้เข้าร่วม: ผู้เข้าร่วม ${b.attendees_count} + เจ้าหน้าที่ ${b.staff_count} = รวม ${totalPeople} คน`,
      `ผังโต๊ะ: ${layoutName} | VVIP: ${b.vvip_seats ?? 0} | VIP: ${b.vip_seats ?? 0}`,
      ...(eq.summary ? [`อุปกรณ์: ${eq.summary}${eq.notes ? ` (หมายเหตุ: ${eq.notes})` : ""}`] : []),
      ``,
      `[สรุปประมาณการค่าใช้จ่าย]`,
      `ค่าบำรุงสถานที่/ค่าห้อง: ${roomTotal.toLocaleString()} บาท`,
      `ค่าอาหารและเครื่องดื่ม: ${foodTotal.toLocaleString()} บาท`,
      `ยอดรวมทั้งสิ้น (รวม VAT): ${totalDue.toLocaleString()} บาท`,
      ...(deposit > 0
        ? [`เงินมัดจำการจองห้อง: ${deposit.toLocaleString()} บาท${days > 1 ? " (ครั้งเดียว)" : ""}`]
        : b.meeting_type === "internal"
          ? [`สิทธิ์การใช้งานภายในองค์กร: ยกเว้นเงินมัดจำ (0 บาท)`]
          : []),
      ...(payMethod ? [`ช่องทางชำระเงินที่เลือก: ${payMethod}`] : []),
      ...(foodText ? [``, `[รายละเอียดอาหารและเครื่องดื่มที่เลือก]`, foodText] : []),
      ...(b.invoice_requested
        ? [
            ``,
            `[ข้อมูลออกใบเสร็จรับเงิน]`,
            `${b.invoice_name || ""}${b.invoice_branch ? ` (${b.invoice_branch})` : ""}`,
            `เลขประจำตัวผู้เสียภาษี: ${b.invoice_tax_id || ""}`,
            ...(b.invoice_address ? [`ที่อยู่: ${b.invoice_address}`] : []),
          ]
        : []),
      ``,
      `เช็กสถานะ: ${statusUrl}`,
    ];

    return await sendEmailViaGasBridge({
      to,
      subject,
      htmlBody: renderEmailShell("ยืนยันรับคำขอจองห้องประชุม", `รหัส ${b.booking_code} • รออนุมัติ`, bodyHtml),
      textBody: textLines.join("\n"),
    });
  } catch (err) {
    console.error("Non-blocking Round 1 email failed:", err);
    return { ok: false, error: "ส่งอีเมลรอบที่ 1 ไม่สำเร็จ" };
  }
}

/**
 * Email Round 2: Sent when admin approves a booking.
 * - totalDue > 0: includes payment summary, bank details, invoice status, and `/pay?token=...` link to upload slip & request/confirm receipt.
 * - totalDue === 0 (e.g. free internal meeting with no catering): clean approval confirmation without slip upload CTA.
 */
export async function sendBookingApprovedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string,
  /** Made-up booking for the admin sample button: sent even while auto email is off, nothing read or written. */
  sample?: EmailBookingRow
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    const provider = await getActiveEmailProvider();
    if (!provider) return { ok: false, skipped: true };

    const settings = await getEmailAndPaymentSettings(db);
    if (!sample && !settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = sample ?? (await fetchBookingForEmail(db, leadBookingId));
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const roomName = ROOM_NAMES[b.room_id] || b.room_id;
    const sched = formatBookingSchedule(b);
    const schedule = `${sched.dateStr} (${sched.timeStr})`;
    const totalDue = bookingGrandTotal(b);
    const deposit = b.deposit_thb ?? 0;
    const hasPaymentDue = totalDue > 0 || deposit > 0;

    let payBlock = "";
    let payTextLine = "";
    if (hasPaymentDue) {
      const token = sample ? "sample" : await ensurePaymentToken(db, leadBookingId);
      const payUrl = `${baseUrl}/pay?token=${encodeURIComponent(token)}`;
      const invoiceInfo = b.invoice_requested
        ? `<div style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:13px;">
             <strong>ข้อมูลออกใบเสร็จรับเงินที่ระบุไว้:</strong><br/>
             ${escHtml(b.invoice_name)}${b.invoice_branch ? ` (${escHtml(b.invoice_branch)})` : ""}<br/>
             เลขผู้เสียภาษี: ${escHtml(b.invoice_tax_id)}${b.invoice_address ? `<br/>ที่อยู่: ${escHtml(b.invoice_address)}` : ""}
           </div>`
        : `<div style="margin-top:12px;font-size:12px;color:#595963;">หากต้องการใบเสร็จรับเงินในนามหน่วยงาน สามารถกรอกรายละเอียดเพิ่มได้${b.payment_method === "cash" ? "ที่ปุ่มด้านล่าง" : "ในหน้าแนบสลิป"}</div>`;

      const isCash = b.payment_method === "cash";
      const terms = formatPaymentTerms(b.starts_at, deposit > 0, b.meeting_type, isCash);
      const payCta = isCash ? "แจ้งข้อมูลใบเสร็จ" : "แนบสลิปโอนเงิน / แจ้งข้อมูลใบเสร็จ";
      payBlock = `
        <div style="margin:16px 0;padding:16px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;">
          <div style="font-weight:bold;color:#92400e;margin-bottom:6px;">ขั้นตอนยืนยันการชำระเงิน</div>
          <div>ยอดค่าห้องและอาหารรวม: <strong>${totalDue.toLocaleString()} บาท</strong></div>
          ${deposit > 0 ? `<div>เงินมัดจำการจองห้อง: <strong>${deposit.toLocaleString()} บาท</strong></div>` : ""}
        </div>
        ${isCash ? `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #d8c7eb;"><div style="font-weight:bold;color:#582c83;">ช่องทางชำระเงิน: เงินสด</div><div>${escHtml(CASH_PAYMENT_INFO)}</div></div>` : `<div style="margin-top:16px;font-weight:bold;color:#582c83;">ช่องทางชำระเงิน: โอนเงิน</div>${formatBankHtml(settings.bank_info)}`}
        ${terms.html}
        ${invoiceInfo}
        <div style="margin-top:20px;text-align:center;">
          <a href="${escHtml(payUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">${payCta}</a>
        </div>`;
      const bankTextLine = isCash ? `\nช่องทางชำระเงิน: เงินสด — ${CASH_PAYMENT_INFO}` : `\nช่องทางชำระเงิน: โอนเงิน${formatBankText(settings.bank_info)}`;
      const invoiceText = b.invoice_requested
        ? `\nข้อมูลออกใบเสร็จรับเงิน: ${b.invoice_name || ""}${b.invoice_branch ? ` (${b.invoice_branch})` : ""}\nเลขผู้เสียภาษี: ${b.invoice_tax_id || ""}${b.invoice_address ? `\nที่อยู่: ${b.invoice_address}` : ""}`
        : "";
      payTextLine = `\nยอดรวม: ${totalDue.toLocaleString()} บาท${deposit > 0 ? ` (เงินมัดจำ ${deposit.toLocaleString()} บาท)` : ""}${bankTextLine}\n${terms.text}${invoiceText}\n${payCta}ได้ที่: ${payUrl}`;
    } else {
      payBlock = `
        <div style="margin:16px 0;padding:14px 16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;">
          <strong>สิทธิ์การใช้งานภายในองค์กร:</strong> ได้รับการอนุมัติเรียบร้อยแล้ว (ไม่มีค่าใช้จ่าย ไม่ต้องแนบสลิปโอนเงิน)
        </div>`;
    }

    const audienceText = formatFoodAudience(b);
    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p>คำขอจองห้องประชุมรหัส <strong>${escHtml(b.booking_code)}</strong> ของท่านได้รับการ <strong style="color:#047857;">อนุมัติ</strong> เรียบร้อยแล้ว</p>
      <table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 0;color:#595963;width:130px;">กิจกรรม</td><td style="padding:6px 0;font-weight:bold;">${escHtml(b.activity_name)}</td></tr>
        <tr><td style="padding:6px 0;color:#595963;border-top:1px solid #f0eef5;">ห้องประชุม</td><td style="padding:6px 0;border-top:1px solid #f0eef5;">${escHtml(roomName)}</td></tr>
        <tr><td style="padding:6px 0;color:#595963;border-top:1px solid #f0eef5;">วันและเวลา</td><td style="padding:6px 0;border-top:1px solid #f0eef5;">${escHtml(schedule)}</td></tr>
        ${audienceText ? `<tr><td style="padding:6px 0;color:#595963;border-top:1px solid #f0eef5;">จัดอาหารให้</td><td style="padding:6px 0;border-top:1px solid #f0eef5;">${escHtml(audienceText)}</td></tr>` : ""}
      </table>
      ${payBlock}`;

    const subject = hasPaymentDue
      ? `[อนุมัติแล้ว] ${b.payment_method === "cash" ? "แจ้งชำระเงินสด" : "แจ้งชำระเงินและแนบสลิป"} ${b.booking_code} - ${b.activity_name}`
      : `[อนุมัติแล้ว] ยืนยันการจองห้องประชุม ${b.booking_code} - ${b.activity_name}`;

    const textBody = `เรียน คุณ${b.coordinator_name}\nคำขอจองห้องประชุม ${b.booking_code} (${b.activity_name}) ได้รับการอนุมัติแล้ว\nห้อง: ${roomName}\nวันเวลา: ${schedule}${audienceText ? `\nจัดอาหารให้: ${audienceText}` : ""}${payTextLine}`;

    return await sendEmailViaGasBridge({
      to,
      subject: sample ? `[ทดสอบ] ${subject}` : subject,
      htmlBody: renderEmailShell("คำขอจองห้องประชุมได้รับการอนุมัติ", `รหัส ${b.booking_code} • อนุมัติแล้ว`, bodyHtml),
      textBody,
    });
  } catch (err) {
    console.error("Non-blocking Round 2 email failed:", err);
    return { ok: false, error: "ส่งอีเมลรอบที่ 2 ไม่สำเร็จ" };
  }
}

/** Sent once when an admin confirms the money (transfer or cash). */
export async function sendPaymentVerifiedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!(await getActiveEmailProvider())) return { ok: false, skipped: true };
    const settings = await getEmailAndPaymentSettings(db);
    if (!settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = await fetchBookingForEmail(db, leadBookingId);
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const total = bookingGrandTotal(b);
    const deposit = b.deposit_thb ?? 0;
    const balance = Math.max(total - deposit, 0); // the deposit is part of the total
    const headline = deposit > 0 ? "ได้รับเงินมัดจำแล้ว การจองสมบูรณ์" : "ได้รับชำระเงินแล้ว การจองสมบูรณ์";
    const rows: [string, string][] = [
      ["กิจกรรม", b.activity_name],
      ["ห้องประชุม", ROOM_NAMES[b.room_id] || b.room_id],
      ["ยอดรวม", `${total.toLocaleString()} บาท`],
      ...(deposit > 0 ? ([["เงินมัดจำที่ได้รับ", `${deposit.toLocaleString()} บาท`]] as [string, string][]) : []),
      ...(deposit > 0 && balance > 0 ? ([["ยอดคงเหลือ", `${balance.toLocaleString()} บาท`]] as [string, string][]) : []),
      ["ช่องทางชำระเงิน", b.payment_method === "cash" ? "เงินสด" : "โอนเงิน"],
    ];
    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const statusUrl = `${baseUrl}/status?code=${encodeURIComponent(b.booking_code)}`;

    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p><strong style="color:#047857;">${escHtml(headline)}</strong> (รหัส ${escHtml(b.booking_code)})</p>
      ${rows.map(([k, v]) => `<div>${escHtml(k)}: <strong>${escHtml(v)}</strong></div>`).join("")}
      <div style="margin-top:20px;text-align:center;">
        <a href="${escHtml(statusUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">ตรวจสอบสถานะการจอง</a>
      </div>`;

    return await sendEmailViaGasBridge({
      to,
      subject: `[ยืนยันรับเงินแล้ว] ${b.booking_code} - ${b.activity_name}`,
      htmlBody: renderEmailShell("ยืนยันการรับชำระเงิน", `รหัส ${b.booking_code}`, bodyHtml),
      textBody: [`เรียน คุณ${b.coordinator_name}`, `${headline} (รหัส ${b.booking_code})`, ...rows.map(([k, v]) => `${k}: ${v}`), `เช็กสถานะ: ${statusUrl}`].join("\n"),
    });
  } catch (err) {
    console.error("Non-blocking payment verified email failed:", err);
    return { ok: false, error: "ส่งอีเมลยืนยันรับเงินไม่สำเร็จ" };
  }
}
