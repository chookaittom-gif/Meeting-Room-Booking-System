import type { BookingExtraDetails } from "./types";
import { formatThaiEpochTime, formatThaiEpochDate } from "./date-utils";

/** Fields of a stored booking used by the notification extras (all optional for old rows). */
interface ExtraSource {
  organization_name?: string | null;
  starts_at?: number | null;
  setup_starts_at?: number | null;
  extra_details?: string | null;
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

/** "ฮาลาล 3, มังสวิรัติ 2 • แพ้กุ้ง 1 คน" or null */
export function formatDietSummary(b: ExtraSource): string | null {
  const d = parseExtraDetails(b.extra_details)?.diet;
  if (!d) return null;
  const counts = [
    d.halal ? `ฮาลาล ${d.halal}` : "",
    d.vegetarian ? `มังสวิรัติ ${d.vegetarian}` : "",
    d.jay ? `เจ ${d.jay}` : "",
  ].filter(Boolean).join(", ");
  const text = [counts, d.allergy_note || ""].filter(Boolean).join(" • ");
  return text || null;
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

/**
 * Label/value pairs for group notifications (LINE / Telegram).
 * Deliberately excludes email, address and tax ID: group chats are seen by many people.
 */
export function notificationExtras(b: ExtraSource): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const setup = formatSetupTime(b);
  const diet = formatDietSummary(b);
  const snack = formatSnackTimes(b);
  if (setup) rows.push({ label: "เข้าจัดเตรียม", value: setup });
  if (snack) rows.push({ label: "เสิร์ฟอาหารว่าง", value: snack });
  if (diet) rows.push({ label: "อาหารพิเศษ", value: diet });
  return rows;
}
