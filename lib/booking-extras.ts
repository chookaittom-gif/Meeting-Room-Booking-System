import { ONLINE_MEETING_PLATFORMS, isValidMeetingUrl, type BookingExtraDetails, type FoodAudience, type FoodGroup, FOOD_AUDIENCE_LABELS, FOOD_GROUPS, FOOD_CATALOG } from "./types";
import { formatThaiEpochTime, formatThaiEpochDate } from "./date-utils";

/** Fields of a stored booking used by the notification extras (all optional for old rows). */
interface ExtraSource {
  payment_method?: string | null;
  room_fee_thb?: number | null;
  total_price_thb?: number | null;
  group_food_total_thb?: number | null;
  deposit_thb?: number | null;
  organization_name?: string | null;
  starts_at?: number | null;
  setup_starts_at?: number | null;
  extra_details?: string | null;
  attendees_count?: number | null;
  staff_count?: number | null;
  items?: { item_code?: string }[] | null;
  day_menus?: { items: { item_code?: string }[] }[] | null;
}

export function parseExtraDetails(raw: string | null | undefined): BookingExtraDetails | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? (v as BookingExtraDetails) : null;
  } catch {
    return null;
  }
}

/** "ฮาลาล 3, มังสวิรัติ 2, แพ้อาหาร 1 • แพ้กุ้ง 1 คน" or null */
export function formatDietSummary(b: ExtraSource): string | null {
  const d = parseExtraDetails(b.extra_details)?.diet;
  if (!d) return null;
  const counts = [
    d.halal ? `ฮาลาล ${d.halal}` : "",
    d.vegetarian ? `มังสวิรัติ ${d.vegetarian}` : "",
    d.jay ? `เจ ${d.jay}` : "",
    d.allergy ? `แพ้อาหาร ${d.allergy}` : "",
  ].filter(Boolean).join(", ");
  const text = [counts, d.allergy_note || ""].filter(Boolean).join(" • ");
  return text || null;
}

export function getDietTotal(b: ExtraSource): number {
  const d = parseExtraDetails(b.extra_details)?.diet;
  if (!d) return 0;
  return (d.halal || 0) + (d.vegetarian || 0) + (d.jay || 0) + (d.allergy || 0);
}

export function formatLunchDietBreakdown(
  lunchHeadcount: number,
  diet?: BookingExtraDetails["diet"] | null
): string | null {
  if (!diet || lunchHeadcount <= 0) return null;
  const totalSpecial = (diet.halal || 0) + (diet.vegetarian || 0) + (diet.jay || 0) + (diet.allergy || 0);
  if (totalSpecial <= 0) return null;
  const normal = Math.max(0, lunchHeadcount - totalSpecial);
  return `อาหารปกติ ${normal.toLocaleString()} + อาหารพิเศษ/แพ้อาหาร ${totalSpecial.toLocaleString()} = รวม ${lunchHeadcount.toLocaleString()} คน`;
}

/** "เช้า 10:00, บ่าย 14:30 น." or null */
export function formatSnackTimes(b: ExtraSource): string | null {
  const t = parseExtraDetails(b.extra_details)?.snack_times;
  if (!t || (!t.morning && !t.afternoon)) return null;
  return [t.morning ? `เช้า ${t.morning}` : "", t.afternoon ? `บ่าย ${t.afternoon}` : ""].filter(Boolean).join(", ") + " น.";
}

/** "07:30 น." (with the date first when setup is on an earlier day than the event) or null */
export function formatSetupTime(b: ExtraSource): string | null {
  if (!b.setup_starts_at) return null;
  const time = formatThaiEpochTime(b.setup_starts_at);
  const day = (t: number) => Math.floor((t + 7 * 3600) / 86400);
  return b.starts_at && day(b.starts_at) !== day(b.setup_starts_at)
    ? `${formatThaiEpochDate(b.setup_starts_at)} ${time}`
    : time;
}

/** Platform name ("Zoom", or the typed name for "other") or null */
export function onlineMeetingPlatformName(b: ExtraSource): string | null {
  const om = parseExtraDetails(b.extra_details)?.online_meeting;
  if (!om || !om.platform) return null;
  if (om.platform === "other") return om.platform_other?.trim() || ONLINE_MEETING_PLATFORMS.other;
  return ONLINE_MEETING_PLATFORMS[om.platform] ?? null;
}

/** The stored https:// meeting link, re-checked before it is shown as a link, or null */
export function onlineMeetingUrl(b: ExtraSource): string | null {
  const url = parseExtraDetails(b.extra_details)?.online_meeting?.url;
  return url && isValidMeetingUrl(url) ? url : null;
}

/** "Zoom – https://…" / "Webex" or null */
export function formatOnlineMeeting(b: ExtraSource): string | null {
  const name = onlineMeetingPlatformName(b);
  if (!name) return null;
  const url = onlineMeetingUrl(b);
  return url ? `${name} – ${url}` : name;
}

const GROUP_NAMES: Record<FoodGroup, string> = {
  participants: "ผู้เข้าร่วมทั่วไป",
  organizers: "ผู้จัดงาน",
  speakers: "วิทยากร",
};

/** Groups behind a stored choice; absent or "all" means every group. */
export function foodGroupsOf(audience: FoodAudience | null | undefined): FoodGroup[] {
  if (!audience || audience === "all") return [...FOOD_GROUPS];
  const list: readonly string[] = Array.isArray(audience) ? audience : [audience];
  return FOOD_GROUPS.filter((g) => list.includes(g));
}

/** "ทั้งหมด", "เฉพาะวิทยากร" or "ผู้จัดงาน + วิทยากร"; empty for unreadable data. With speakers, organizers alone says it leaves them out. */
export function foodAudienceLabel(audience: FoodAudience | null | undefined, speakers = 0): string {
  if (!audience || audience === "all") return FOOD_AUDIENCE_LABELS.all;
  const groups = foodGroupsOf(audience);
  const label = groups.length === 1 ? FOOD_AUDIENCE_LABELS[groups[0]] : groups.map((g) => GROUP_NAMES[g]).join(" + ");
  return speakers > 0 && !groups.includes("speakers") ? label.replace("ผู้จัดงาน", "ผู้จัดงาน (ไม่รวมวิทยากร)") : label;
}

/** Stored form of a picked set: "all", one group, or a list. Empty groups drop out; nothing left means everyone. */
export function toFoodAudience(groups: FoodGroup[], present: FoodGroup[]): FoodAudience {
  const picked = present.filter((g) => groups.includes(g));
  if (picked.length === 0 || picked.length === present.length) return "all";
  return picked.length === 1 ? picked[0] : picked;
}

// Per-person orders only: a table, booth or shared tea service is not one set per head.
const PER_PERSON_CODES = {
  lunch: ["lunch_set", "buffet150", "buffet200", "boxed"],
  snack: ["tea1", "tea2"],
};

/** True when a set quantity is above the people it is for. Warning only: ordering spares is allowed. */
export function isOverOrdered(meal: "lunch" | "snack", items: [string, number][], people: number): boolean {
  return items.some(([code, qty]) => PER_PERSON_CODES[meal].includes(code) && qty > people);
}

export function speakerCount(b: ExtraSource): number {
  const n = Number(parseExtraDetails(b.extra_details)?.speaker_count);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Speakers are part of the staff (organizer) count, so the three groups add up to attendees + staff. */
export function groupCounts(attendees: number, staff: number, speakers: number): Record<FoodGroup, number> {
  const s = Math.min(Math.max(0, speakers), Math.max(0, staff));
  return { participants: attendees, organizers: Math.max(0, staff - s), speakers: s };
}

/** Everyone in the room: attendees + staff (speakers included). Capped by room capacity. */
export function peopleTotal(b: ExtraSource): number {
  return (b.attendees_count ?? 0) + (b.staff_count ?? 0);
}

export function peopleBreakdown(b: ExtraSource): string {
  const g = groupCounts(b.attendees_count ?? 0, b.staff_count ?? 0, speakerCount(b));
  return `ผู้เข้าร่วม ${g.participants} + ผู้จัดงาน${g.speakers ? " (ไม่รวมวิทยากร)" : ""} ${g.organizers}${g.speakers ? ` + วิทยากร ${g.speakers}` : ""}`;
}

/** Same headcount wording in email, LINE and Telegram. */
export function headcountText(b: ExtraSource): string {
  return `รวม ${peopleTotal(b)} คน (${peopleBreakdown(b)})`;
}

/** "อาหารกลางวัน: ทั้งหมด (55 คน)" per ordered meal; a meal with no stored choice means everyone. */
export function formatFoodAudience(b: ExtraSource, withCount = true): string | null {
  const stored = parseExtraDetails(b.extra_details)?.food_audience;
  const items = [...(b.items ?? []), ...(b.day_menus ?? []).flatMap((m) => m.items)];
  const served = new Set(items.map((i) => FOOD_CATALOG[i.item_code ?? ""]?.category));
  const headcount = groupCounts(b.attendees_count ?? 0, b.staff_count ?? 0, speakerCount(b));
  const parts = (
    [
      ["lunch", "อาหารกลางวัน"],
      ["snack", "อาหารว่าง"],
    ] as const
  ).flatMap(([meal, name]) => {
    if (!served.has(meal)) return [];
    const audience = stored?.[meal];
    const groups = foodGroupsOf(audience);
    if (groups.length === 0) return [];
    const total = groups.reduce((sum, g) => sum + headcount[g], 0);
    const count = withCount && total ? ` (${total.toLocaleString("th-TH")} คน)` : "";
    return [`${name}: ${foodAudienceLabel(audience, headcount.speakers)}${count}`];
  });
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * Label/value pairs for group notifications (LINE / Telegram).
 * Deliberately excludes email, address and tax ID: group chats are seen by many people.
 */
export function notificationExtras(b: ExtraSource): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const setup = formatSetupTime(b);
  const diet = formatDietSummary(b);
  const snack = formatSnackTimes(b);
  // Only worth a line in the group chat when there is a link to open.
  const online = onlineMeetingUrl(b) ? formatOnlineMeeting(b) : null;
  if (online) rows.push({ label: "ประชุมออนไลน์", value: online });
  if (setup) rows.push({ label: "เข้าจัดเตรียม", value: setup });
  if (snack) rows.push({ label: "เสิร์ฟอาหารว่าง", value: snack });
  if (diet) rows.push({ label: "อาหารพิเศษ", value: diet });
  const audience = formatFoodAudience(b);
  if (audience) rows.push({ label: "จัดอาหารให้", value: audience });
  return rows;
}

