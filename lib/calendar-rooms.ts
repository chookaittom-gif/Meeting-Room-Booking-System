import { PublicCalendarEvent, RoomId } from "./types";
import { addDaysToDateStr, countBookingDays } from "./date-utils";

export interface RoomColorStyle {
  hex: string;
  tint: string;
  border: string;
  text: string;
  dot: string;
  swatchBg: string;
}

export const ROOM_COLOR_MAP: Record<RoomId, RoomColorStyle> = {
  floor7: {
    hex: "#582c83",
    tint: "#f5f0fa",
    border: "#582c83",
    text: "#48236b",
    dot: "#582c83",
    swatchBg: "bg-[#582c83]",
  },
  floor2: {
    hex: "#2563eb",
    tint: "#eff6ff",
    border: "#2563eb",
    text: "#1d4ed8",
    dot: "#2563eb",
    swatchBg: "bg-[#2563eb]",
  },
  owlActivity: {
    hex: "#059669",
    tint: "#ecfdf5",
    border: "#059669",
    text: "#047857",
    dot: "#059669",
    swatchBg: "bg-[#059669]",
  },
  hybridLearning: {
    hex: "#0891b2",
    tint: "#ecfeff",
    border: "#0891b2",
    text: "#0e7490",
    dot: "#0891b2",
    swatchBg: "bg-[#0891b2]",
  },
  aviation4: {
    hex: "#d97706",
    tint: "#fffbeb",
    border: "#d97706",
    text: "#b45309",
    dot: "#d97706",
    swatchBg: "bg-[#d97706]",
  },
  teak: {
    hex: "#e11d48",
    tint: "#fff1f2",
    border: "#e11d48",
    text: "#be123c",
    dot: "#e11d48",
    swatchBg: "bg-[#e11d48]",
  },
};

export function getRoomColor(roomId: string): RoomColorStyle {
  return ROOM_COLOR_MAP[roomId as RoomId] ?? ROOM_COLOR_MAP.floor7;
}

export const OPERATING_START_MIN = 8 * 60 + 30; // 08:30
export const OPERATING_END_MIN = 16 * 60 + 30; // 16:30
export const DEFAULT_GRID_START_HOUR = 7;
export const DEFAULT_GRID_END_HOUR = 21;
export const MAX_CALENDAR_RANGE_DAYS = 93;

export const BLOCKING_STATUSES = new Set<string>(["pending", "approved"]);

const BKK_OFFSET_SEC = 7 * 3600;
const BKK_OFFSET_MS = BKK_OFFSET_SEC * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const THAI_DAY_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"] as const;
export const THAI_DAY_FULL = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
] as const;
export const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;
export const THAI_MONTHS_FULL = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
] as const;

export function isValidDateStr(dateStr: string | null | undefined): dateStr is string {
  if (!dateStr || !DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getBangkokTodayStr(nowMs = Date.now()): string {
  return new Date(nowMs + BKK_OFFSET_MS).toISOString().slice(0, 10);
}

export function getBangkokNowMinutes(nowMs = Date.now()): number {
  const bkk = new Date(nowMs + BKK_OFFSET_MS);
  return bkk.getUTCHours() * 60 + bkk.getUTCMinutes();
}

export function epochToBangkokDateStr(epochSec: number): string {
  return new Date((epochSec + BKK_OFFSET_SEC) * 1000).toISOString().slice(0, 10);
}

export function epochToBangkokMinutes(epochSec: number): number {
  const bkk = new Date((epochSec + BKK_OFFSET_SEC) * 1000);
  return bkk.getUTCHours() * 60 + bkk.getUTCMinutes();
}

export function bangkokDateToStartEpoch(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 1000) - BKK_OFFSET_SEC;
}

export function getDayOfWeekIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 7 consecutive YYYY-MM-DD strings (Sunday–Saturday) containing anchorDateStr. */
export function getWeekDateStrs(anchorDateStr: string): string[] {
  const dow = getDayOfWeekIndex(anchorDateStr);
  const sunday = addDaysToDateStr(anchorDateStr, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateStr(sunday, i));
}

export interface MonthGridCell {
  dateStr: string;
  inMonth: boolean;
  dayNum: number;
}

/** 35 or 42 cells starting Sunday for the given calendar year and 0-based month index. */
export function getMonthGridDateStrs(year: number, monthIndex0: number): MonthGridCell[] {
  const firstDayDow = new Date(Date.UTC(year, monthIndex0, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const totalCells = firstDayDow + daysInMonth > 35 ? 42 : 35;
  const firstDateStr = `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-01`;
  const gridStart = addDaysToDateStr(firstDateStr, -firstDayDow);

  const cells: MonthGridCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dateStr = addDaysToDateStr(gridStart, i);
    const [y, m, d] = dateStr.split("-").map(Number);
    cells.push({
      dateStr,
      inMonth: y === year && m - 1 === monthIndex0,
      dayNum: d,
    });
  }
  return cells;
}

export function minutesToHHmm(mins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(mins)));
  if (clamped === 24 * 60) return "24:00";
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function formatThaiShortHeader(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

export function formatThaiFullDateWithWeekday(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = getDayOfWeekIndex(dateStr);
  return `วัน${THAI_DAY_FULL[dow]}ที่ ${d} ${THAI_MONTHS_FULL[m - 1]} ${y + 543}`;
}

export function formatThaiWeekRange(weekDates: string[]): string {
  if (weekDates.length === 0) return "";
  const first = weekDates[0];
  const last = weekDates[weekDates.length - 1];
  const [fy, fm, fd] = first.split("-").map(Number);
  const [ly, lm, ld] = last.split("-").map(Number);
  if (fy === ly && fm === lm) {
    return `${fd}–${ld} ${THAI_MONTHS_SHORT[fm - 1]} ${fy + 543}`;
  }
  if (fy === ly) {
    return `${fd} ${THAI_MONTHS_SHORT[fm - 1]} – ${ld} ${THAI_MONTHS_SHORT[lm - 1]} ${fy + 543}`;
  }
  return `${fd} ${THAI_MONTHS_SHORT[fm - 1]} ${fy + 543} – ${ld} ${THAI_MONTHS_SHORT[lm - 1]} ${ly + 543}`;
}

export function formatMonthYearTitle(year: number, monthIndex0: number): string {
  return `${THAI_MONTHS_FULL[monthIndex0]} ${year + 543}`;
}

/** Return [startMin, endMin] clipped to a single Bangkok dateStr, or null if no overlap. */
export function clipEventToDateMinutes(
  ev: Pick<PublicCalendarEvent, "starts_at" | "ends_at">,
  dateStr: string
): { startMin: number; endMin: number } | null {
  const dayStartEpoch = bangkokDateToStartEpoch(dateStr);
  const dayEndEpoch = dayStartEpoch + 86400;
  if (ev.ends_at <= dayStartEpoch || ev.starts_at >= dayEndEpoch) return null;
  const clampedStart = Math.max(ev.starts_at, dayStartEpoch);
  const clampedEnd = Math.min(ev.ends_at, dayEndEpoch);
  const startMin = Math.floor((clampedStart - dayStartEpoch) / 60);
  const endMin = Math.ceil((clampedEnd - dayStartEpoch) / 60);
  return { startMin, endMin };
}

/** Filter events overlapping a specific Bangkok date. */
export function getEventsOverlappingDate(
  events: PublicCalendarEvent[],
  dateStr: string
): PublicCalendarEvent[] {
  const dayStartEpoch = bangkokDateToStartEpoch(dateStr);
  const dayEndEpoch = dayStartEpoch + 86400;
  return events.filter((ev) => ev.starts_at < dayEndEpoch && ev.ends_at > dayStartEpoch);
}

/** Free intervals (>= 30 min) within 08:30–16:30 for one room on dateStr. Only pending/approved block. */
export function computeRoomFreeSlotsForDay(
  events: PublicCalendarEvent[],
  roomId: string,
  dateStr: string
): { startMin: number; endMin: number }[] {
  const busy: [number, number][] = [];
  for (const ev of events) {
    if (ev.room_id !== roomId) continue;
    if (!BLOCKING_STATUSES.has(ev.status)) continue;
    const clipped = clipEventToDateMinutes(ev, dateStr);
    if (!clipped) continue;
    const s = Math.max(clipped.startMin, OPERATING_START_MIN);
    const e = Math.min(clipped.endMin, OPERATING_END_MIN);
    if (e > s) busy.push([s, e]);
  }

  busy.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const merged: [number, number][] = [];
  for (const [s, e] of busy) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }

  const free: { startMin: number; endMin: number }[] = [];
  let cursor = OPERATING_START_MIN;
  for (const [s, e] of merged) {
    if (s - cursor >= 30) {
      free.push({ startMin: cursor, endMin: s });
    }
    cursor = Math.max(cursor, e);
  }
  if (OPERATING_END_MIN - cursor >= 30) {
    free.push({ startMin: cursor, endMin: OPERATING_END_MIN });
  }
  return free;
}

/** True if the room has no pending/approved booking overlapping [startMin, endMin) on dateStr. */
export function isRoomFreeInRange(
  events: PublicCalendarEvent[],
  roomId: string,
  dateStr: string,
  startMin: number,
  endMin: number
): boolean {
  for (const ev of events) {
    if (ev.room_id !== roomId) continue;
    if (!BLOCKING_STATUSES.has(ev.status)) continue;
    const clipped = clipEventToDateMinutes(ev, dateStr);
    if (!clipped) continue;
    if (clipped.startMin < endMin && clipped.endMin > startMin) {
      return false;
    }
  }
  return true;
}

export interface EventLayoutSlot {
  col: number;
  totalCols: number;
}

/** Greedy overlap-cluster column assignment so concurrent events render side-by-side cleanly. */
export function layoutOverlappingEvents(
  items: { id: string; startMin: number; endMin: number }[]
): Record<string, EventLayoutSlot> {
  const result: Record<string, EventLayoutSlot> = {};
  if (items.length === 0) return result;

  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  let cluster: typeof sorted = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEnds: number[] = [];
    const assigned: { id: string; col: number }[] = [];

    for (const item of cluster) {
      let placed = -1;
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= item.startMin) {
          placed = c;
          break;
        }
      }
      if (placed === -1) {
        placed = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[placed] = item.endMin;
      }
      assigned.push({ id: item.id, col: placed });
    }

    const totalCols = colEnds.length;
    for (const a of assigned) {
      result[a.id] = { col: a.col, totalCols };
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    const safeEnd = Math.max(item.endMin, item.startMin + 15);
    if (cluster.length === 0) {
      cluster.push({ ...item, endMin: safeEnd });
      clusterEnd = safeEnd;
    } else if (item.startMin < clusterEnd) {
      cluster.push({ ...item, endMin: safeEnd });
      clusterEnd = Math.max(clusterEnd, safeEnd);
    } else {
      flushCluster();
      cluster.push({ ...item, endMin: safeEnd });
      clusterEnd = safeEnd;
    }
  }
  flushCluster();
  return result;
}

/** Default 07:00–21:00; expands (clamped 0..24) if any visible event extends outside that window. */
export function computeVisibleHourRange(
  events: PublicCalendarEvent[],
  dateStrs: string[]
): { startHour: number; endHour: number } {
  let startHour = DEFAULT_GRID_START_HOUR;
  let endHour = DEFAULT_GRID_END_HOUR;

  for (const dateStr of dateStrs) {
    for (const ev of events) {
      const clipped = clipEventToDateMinutes(ev, dateStr);
      if (!clipped) continue;
      const sH = Math.floor(clipped.startMin / 60);
      const eH = Math.ceil(clipped.endMin / 60);
      if (sH < startHour) startHour = sH;
      if (eH > endHour) endHour = eH;
    }
  }

  return {
    startHour: Math.max(0, startHour),
    endHour: Math.min(24, endHour),
  };
}

/** Check inclusive date span length in days using date-utils. */
export function getCalendarRangeDays(fromDateStr: string, toDateStr: string): number {
  return countBookingDays(fromDateStr, toDateStr);
}
