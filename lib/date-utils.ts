const THAI_FULL_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

const THAI_SHORT_MONTHS = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

/**
 * Format YYYY-MM-DD string to Thai Buddhist date (e.g. "31 ตุลาคม 2569")
 */
export function formatThaiDateString(dateStr: string): string {
  if (!dateStr) return "";
  const [yearStr, monthStr, dayStr] = dateStr.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  if (!year || !month || !day || month < 1 || month > 12) return dateStr;
  const beYear = year + 543;
  return `${day} ${THAI_FULL_MONTHS[month - 1]} ${beYear}`;
}

/**
 * Format epoch seconds to Thai Buddhist date (e.g. "31 ตุลาคม 2569")
 */
export function formatThaiEpochDate(epochSec: number, fullMonth = true): string {
  if (!epochSec) return "";
  const d = new Date(epochSec * 1000);
  const bkk = new Date(d.getTime() + 7 * 3600 * 1000);
  const day = bkk.getUTCDate();
  const monthIdx = bkk.getUTCMonth();
  const year = bkk.getUTCFullYear() + 543;
  const monthName = fullMonth ? THAI_FULL_MONTHS[monthIdx] : THAI_SHORT_MONTHS[monthIdx];
  return `${day} ${monthName} ${year}`;
}

/**
 * Format epoch seconds to Thai time (e.g. "09:00 น.")
 */
export function formatThaiEpochTime(epochSec: number): string {
  if (!epochSec) return "";
  const d = new Date(epochSec * 1000);
  const bkk = new Date(d.getTime() + 7 * 3600 * 1000);
  const h = String(bkk.getUTCHours()).padStart(2, "0");
  const m = String(bkk.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m} น.`;
}

/**
 * Format YYYY-MM month key to short Thai Buddhist month-year (e.g. "2026-11" -> "พ.ย. 2569")
 */
export function formatThaiMonthYearShort(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (!year || !month || month < 1 || month > 12) return monthKey;
  return `${THAI_SHORT_MONTHS[month - 1]} ${year + 543}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD + n days (calendar arithmetic in UTC, no DST issues). */
export function addDaysToDateStr(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Inclusive number of days between two YYYY-MM-DD strings; 0 when invalid or end < start. */
export function countBookingDays(startDate: string, endDate: string): number {
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) return 0;
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const diff = Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000);
  return diff < 0 ? 0 : diff + 1;
}

/** True when any day in [startDate, endDate] (YYYY-MM-DD, inclusive) is a Saturday or Sunday. */
export function spansWeekend(startDate: string, endDate: string): boolean {
  const days = countBookingDays(startDate, endDate);
  if (days < 1) return false;
  const [sy, sm, sd] = startDate.split("-").map(Number);
  for (let i = 0; i < days; i++) {
    const dow = new Date(Date.UTC(sy, sm - 1, sd + i)).getUTCDay();
    if (dow === 0 || dow === 6) return true;
  }
  return false;
}

/** True when HH:mm range falls outside office hours 08:30–16:30 ("นอกเวลาราชการ"). */
export function isOvertimeRange(startHHmm: string, endHHmm: string): boolean {
  const mins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  return mins(startHHmm) < 8 * 60 + 30 || mins(endHHmm) > 16 * 60 + 30;
}

/** True when the epoch (seconds) falls on a Saturday or Sunday in Bangkok time. */
export function isWeekendEpoch(epochSec: number): boolean {
  const dow = new Date((epochSec + 7 * 3600) * 1000).getUTCDay();
  return dow === 0 || dow === 6;
}
