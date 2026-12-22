"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { CalendarEventActions } from "@/app/components/CalendarEventActions";
import {
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  X,
  Clock,
  MapPin,
  Tag,
  Loader2,
  RefreshCw,
  AlertCircle,
  Check,
  ExternalLink,
  CalendarDays,
  Plus,
} from "lucide-react";
import {
  PublicCalendarEvent,
  BookingStatus,
  RoomId,
  ROOM_LIST,
  baseBookingCode,
  getRoomShortLabel,
  getRoomName,
} from "@/lib/types";
import { addDaysToDateStr } from "@/lib/date-utils";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import {
  ROOM_COLOR_MAP,
  getRoomColor,
  OPERATING_START_MIN,
  OPERATING_END_MIN,
  BLOCKING_STATUSES,
  THAI_DAY_SHORT,
  THAI_MONTHS_SHORT,
  getBangkokTodayStr,
  getBangkokNowMinutes,
  getDayOfWeekIndex,
  getWeekDateStrs,
  getMonthGridDateStrs,
  minutesToHHmm,
  formatThaiShortHeader,
  formatThaiFullDateWithWeekday,
  formatThaiWeekRange,
  formatMonthYearTitle,
  clipEventToDateMinutes,
  getEventsOverlappingDate,
  computeRoomFreeSlotsForDay,
  isRoomFreeInRange,
  layoutOverlappingEvents,
  computeVisibleHourRange,
  isValidDateStr,
} from "@/lib/calendar-rooms";

type ViewMode = "day" | "week" | "month";

const ALL_ROOM_IDS: RoomId[] = ROOM_LIST.map((r) => r.id);

const STATUS_BADGE: Record<BookingStatus, { label: string; bg: string; text: string; border: string }> = {
  pending: { label: "รออนุมัติ", bg: "bg-amber-50", text: "text-amber-900", border: "border-amber-300" },
  approved: { label: "อนุมัติแล้ว", bg: "bg-emerald-50", text: "text-emerald-900", border: "border-emerald-300" },
  rejected: { label: "ไม่อนุมัติ", bg: "bg-rose-50", text: "text-rose-900", border: "border-rose-300" },
  cancelled: { label: "ยกเลิก", bg: "bg-gray-100", text: "text-gray-700", border: "border-gray-300" },
};

const HOUR_HEIGHT_PX = 56;
const MOBILE_HOUR_HEIGHT_PX = 52;

interface FreeDrawerState {
  dateStr: string;
  focusRoomId?: RoomId;
  slotStartMin?: number;
  slotEndMin?: number;
}

function getMonthFromDateStr(dateStr: string): { year: number; monthIndex0: number } {
  const [y, m] = dateStr.split("-").map(Number);
  return { year: y, monthIndex0: m - 1 };
}

function shiftMonth(year: number, monthIndex0: number, delta: number): { year: number; monthIndex0: number } {
  const total = year * 12 + monthIndex0 + delta;
  return { year: Math.floor(total / 12), monthIndex0: ((total % 12) + 12) % 12 };
}

function buildBookingUrl(
  type: "internal" | "external",
  roomId: RoomId,
  dateStr: string,
  startMin: number,
  endMin: number
): string {
  const params = new URLSearchParams({
    type,
    room: roomId,
    date: dateStr,
    start: minutesToHHmm(startMin),
    end: minutesToHHmm(endMin),
  });
  return `/book?${params.toString()}`;
}

export function CalendarWorkspace({ role }: { role: string | null }) {
  const isAdmin = role !== null;
  const eventActionBusy = useRef(false);
  const [todayStr, setTodayStr] = useState<string>(() => getBangkokTodayStr());
  const [nowMin, setNowMin] = useState<number>(() => getBangkokNowMinutes());
  const [anchorDate, setAnchorDate] = useState<string>(() => getBangkokTodayStr());
  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const hasUserChosenView = useRef(false);

  const [miniMonth, setMiniMonth] = useState(() => getMonthFromDateStr(getBangkokTodayStr()));
  const [selectedRooms, setSelectedRooms] = useState<Set<RoomId>>(() => new Set(ALL_ROOM_IDS));
  const [showInactive, setShowInactive] = useState(false);

  const [events, setEvents] = useState<PublicCalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [freeDrawer, setFreeDrawer] = useState<FreeDrawerState | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<PublicCalendarEvent | null>(null);
  const [highlightedCode, setHighlightedCode] = useState<string | null>(null);
  const hasAppliedInactiveReveal = useRef(false);
  const hasScrolledHighlight = useRef(false);

  // Sync deep-link query params (?date=YYYY-MM-DD&code=BK-...) once after mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const dateParam = params.get("date");
    if (isValidDateStr(dateParam)) {
      setAnchorDate(dateParam);
    }
    const codeParam = params.get("code")?.trim();
    if (codeParam) {
      setHighlightedCode(baseBookingCode(codeParam).toUpperCase());
    }
  }, []);

  // Reveal rejected/cancelled status automatically when a deep-linked booking is inactive
  useEffect(() => {
    if (!highlightedCode || isLoading || hasAppliedInactiveReveal.current) return;
    const match = events.find(
      (ev) => baseBookingCode(ev.booking_code).toUpperCase() === highlightedCode
    );
    if (match && !BLOCKING_STATUSES.has(match.status) && !showInactive) {
      hasAppliedInactiveReveal.current = true;
      setShowInactive(true);
    }
  }, [highlightedCode, isLoading, events, showInactive]);

  // Scroll the visible highlighted event into view once rendered (without opening the modal)
  useEffect(() => {
    if (!highlightedCode || isLoading || hasScrolledHighlight.current) return;
    const els = document.querySelectorAll<HTMLElement>('[data-highlighted="true"]');
    const visibleEl = Array.from(els).find((el) => el.getClientRects().length > 0);
    if (visibleEl) {
      hasScrolledHighlight.current = true;
      visibleEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedCode, isLoading, events, viewMode, showInactive]);

  // Sync mobile default view once after mount without hydration mismatch
  useEffect(() => {
    const isNarrow = window.matchMedia("(max-width: 767px)").matches;
    if (isNarrow && !hasUserChosenView.current) {
      setViewMode("day");
    }
  }, []);

  // Keep Bangkok current-time red indicator fresh every minute
  useEffect(() => {
    const id = window.setInterval(() => {
      setTodayStr(getBangkokTodayStr());
      setNowMin(getBangkokNowMinutes());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Keep mini-calendar synced when anchor jumps into another month
  useEffect(() => {
    setMiniMonth(getMonthFromDateStr(anchorDate));
  }, [anchorDate]);

  // Escape key closes top-most overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || eventActionBusy.current) return;
      if (selectedEvent) {
        setSelectedEvent(null);
      } else if (freeDrawer) {
        setFreeDrawer(null);
      } else if (isFilterOpen) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedEvent, freeDrawer, isFilterOpen]);

  const weekDates = useMemo(() => getWeekDateStrs(anchorDate), [anchorDate]);
  const anchorMonth = useMemo(() => getMonthFromDateStr(anchorDate), [anchorDate]);
  const monthGridCells = useMemo(
    () => getMonthGridDateStrs(anchorMonth.year, anchorMonth.monthIndex0),
    [anchorMonth.year, anchorMonth.monthIndex0]
  );

  // Fetch whole week in day view so tapping the 7-day mobile strip is instant
  const fetchRange = useMemo(() => {
    if (viewMode === "month") {
      return {
        from: monthGridCells[0].dateStr,
        to: monthGridCells[monthGridCells.length - 1].dateStr,
      };
    }
    return { from: weekDates[0], to: weekDates[6] };
  }, [viewMode, monthGridCells, weekDates]);

  const fetchEvents = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        from: fetchRange.from,
        to: fetchRange.to,
      });
      const res = await fetch(`/api/calendar?${params.toString()}`);
      const data = (await res.json()) as { success?: boolean; events?: PublicCalendarEvent[]; error?: string };
      if (requestId !== latestRequest.current) return;
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "ไม่สามารถโหลดข้อมูลปฏิทินได้");
        setEvents([]);
      } else {
        setEvents(data.events ?? []);
      }
    } catch {
      if (requestId !== latestRequest.current) return;
      setErrorMsg("เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      setEvents([]);
    } finally {
      if (requestId === latestRequest.current) {
        setIsLoading(false);
      }
    }
  }, [fetchRange.from, fetchRange.to]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // All blocking events (used for accurate free-slot computation regardless of room filter)
  const visibleEvents = useMemo(() => {
    return events.filter((ev) => {
      if (!selectedRooms.has(ev.room_id as RoomId)) return false;
      if (!showInactive && !BLOCKING_STATUSES.has(ev.status)) return false;
      return true;
    });
  }, [events, selectedRooms, showInactive]);

  const activeRoomsList = useMemo(
    () => ROOM_LIST.filter((r) => selectedRooms.has(r.id)),
    [selectedRooms]
  );

  const visibleDateStrs = useMemo(() => {
    if (viewMode === "day") return [anchorDate];
    return weekDates;
  }, [viewMode, anchorDate, weekDates]);

  const { startHour, endHour } = useMemo(
    () => computeVisibleHourRange(visibleEvents, visibleDateStrs),
    [visibleEvents, visibleDateStrs]
  );

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );
  const gridTotalMinutes = (endHour - startHour) * 60;
  const gridStartMin = startHour * 60;

  // Navigation handlers
  const handleSelectView = (mode: ViewMode) => {
    hasUserChosenView.current = true;
    setViewMode(mode);
  };

  const handleToday = () => {
    setAnchorDate(getBangkokTodayStr());
  };

  const handlePrev = () => {
    if (viewMode === "day") {
      setAnchorDate((d) => addDaysToDateStr(d, -1));
    } else if (viewMode === "week") {
      setAnchorDate((d) => addDaysToDateStr(d, -7));
    } else {
      const prev = shiftMonth(anchorMonth.year, anchorMonth.monthIndex0, -1);
      setAnchorDate(`${prev.year}-${String(prev.monthIndex0 + 1).padStart(2, "0")}-01`);
    }
  };

  const handleNext = () => {
    if (viewMode === "day") {
      setAnchorDate((d) => addDaysToDateStr(d, 1));
    } else if (viewMode === "week") {
      setAnchorDate((d) => addDaysToDateStr(d, 7));
    } else {
      const next = shiftMonth(anchorMonth.year, anchorMonth.monthIndex0, 1);
      setAnchorDate(`${next.year}-${String(next.monthIndex0 + 1).padStart(2, "0")}-01`);
    }
  };

  const handleToggleRoom = (roomId: RoomId) => {
    setSelectedRooms((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });
  };

  const handleOnlyRoom = (roomId: RoomId) => {
    setSelectedRooms(new Set([roomId]));
  };

  const handleSelectAllRooms = () => setSelectedRooms(new Set(ALL_ROOM_IDS));
  const handleClearRooms = () => setSelectedRooms(new Set());

  const openSlotDrawer = (dateStr: string, clickedHour?: number, focusRoomId?: RoomId) => {
    if (clickedHour === undefined) {
      setFreeDrawer({ dateStr, focusRoomId });
      return;
    }
    const startMin = Math.max(clickedHour * 60, 0);
    const defaultEnd = Math.min(startMin + 120, OPERATING_END_MIN > startMin ? OPERATING_END_MIN : startMin + 120, 24 * 60);
    const endMin = defaultEnd > startMin ? defaultEnd : Math.min(startMin + 60, 24 * 60);
    setFreeDrawer({ dateStr, focusRoomId, slotStartMin: startMin, slotEndMin: endMin });
  };

  const headerTitle = useMemo(() => {
    if (viewMode === "day") return formatThaiShortHeader(anchorDate);
    if (viewMode === "week") return formatThaiWeekRange(weekDates);
    return formatMonthYearTitle(anchorMonth.year, anchorMonth.monthIndex0);
  }, [viewMode, anchorDate, weekDates, anchorMonth.year, anchorMonth.monthIndex0]);

  const miniCells = useMemo(
    () => getMonthGridDateStrs(miniMonth.year, miniMonth.monthIndex0),
    [miniMonth.year, miniMonth.monthIndex0]
  );

  const weekDateSet = useMemo(() => new Set(weekDates), [weekDates]);

  // Helper: render event card style based on room color + booking status
  const getEventCardClasses = (ev: PublicCalendarEvent) => {
    const isPending = ev.status === "pending";
    const isInactive = !BLOCKING_STATUSES.has(ev.status);
    const isHighlighted = Boolean(
      highlightedCode && baseBookingCode(ev.booking_code).toUpperCase() === highlightedCode
    );
    return {
      isPending,
      isInactive,
      isHighlighted,
      style: {
        backgroundColor: isInactive ? "#f4f4f5" : getRoomColor(ev.room_id).tint,
        borderLeftColor: isInactive ? "#a1a1aa" : getRoomColor(ev.room_id).border,
        borderColor: isPending ? getRoomColor(ev.room_id).border : isInactive ? "#d4d4d8" : `${getRoomColor(ev.room_id).border}40`,
        color: isInactive ? "#52525b" : getRoomColor(ev.room_id).text,
      } as React.CSSProperties,
    };
  };

  // Shared sidebar body (rendered in desktop sidebar & mobile filter drawer)
  const sidebarContent = (
    <div className="space-y-5">
      {/* Mini-Calendar */}
      <div className="bg-white border border-[#e4e2ea] rounded-2xl p-2.5 lg:p-3.5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-extrabold text-[#18181b] pl-1">
            {formatMonthYearTitle(miniMonth.year, miniMonth.monthIndex0)}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setMiniMonth((m) => shiftMonth(m.year, m.monthIndex0, -1))}
              aria-label="เดือนก่อนหน้าในปฏิทินย่อ"
              className="w-11 h-11 lg:w-8 lg:h-8 rounded-lg flex items-center justify-center text-[#52525b] hover:bg-[#f5f0fa] hover:text-[#582c83] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMiniMonth((m) => shiftMonth(m.year, m.monthIndex0, 1))}
              aria-label="เดือนถัดไปในปฏิทินย่อ"
              className="w-11 h-11 lg:w-8 lg:h-8 rounded-lg flex items-center justify-center text-[#52525b] hover:bg-[#f5f0fa] hover:text-[#582c83] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-[11px] font-bold text-[#71717a] mb-1">
          {THAI_DAY_SHORT.map((d, i) => (
            <div key={d} className={i === 0 ? "text-rose-500" : ""}>
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-0.5 text-center">
          {miniCells.map((cell) => {
            const isToday = cell.dateStr === todayStr;
            const isAnchor = cell.dateStr === anchorDate;
            const inActiveWeek = viewMode === "week" && weekDateSet.has(cell.dateStr);
            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => {
                  setAnchorDate(cell.dateStr);
                  setIsFilterOpen(false);
                }}
                aria-label={`ไปยังวันที่ ${formatThaiShortHeader(cell.dateStr)}`}
                className={`h-11 lg:h-8 w-full text-xs tabular-nums transition-colors flex items-center justify-center cursor-pointer ${
                  inActiveWeek ? "bg-[#f5f0fa]" : ""
                } ${
                  isToday
                    ? "font-extrabold"
                    : cell.inMonth
                    ? "text-[#18181b] font-medium"
                    : "text-[#a1a1aa]"
                } hover:bg-[#ede6f5] rounded-md`}
              >
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                    isToday
                      ? "bg-[#582c83] text-white"
                      : isAnchor
                      ? "bg-[#582c83]/15 text-[#582c83] font-extrabold ring-1 ring-[#582c83]/40"
                      : ""
                  }`}
                >
                  {cell.dayNum}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Room Multi-Select Checkboxes */}
      <div className="bg-white border border-[#e4e2ea] rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold text-[#18181b]">
            ห้องประชุม ({selectedRooms.size}/6)
          </h2>
          <div className="flex items-center gap-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={handleSelectAllRooms}
              className="text-[#582c83] hover:underline cursor-pointer min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 px-2 lg:px-1 inline-flex items-center justify-center"
            >
              ทั้งหมด
            </button>
            <span className="text-[#d4d4d8]">|</span>
            <button
              type="button"
              onClick={handleClearRooms}
              className="text-[#71717a] hover:text-[#18181b] hover:underline cursor-pointer min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 px-2 lg:px-1 inline-flex items-center justify-center"
            >
              ล้าง
            </button>
          </div>
        </div>

        <div className="space-y-1">
          {ROOM_LIST.map((room) => {
            const checked = selectedRooms.has(room.id);
            const color = ROOM_COLOR_MAP[room.id];
            return (
              <div
                key={room.id}
                className="group flex items-center justify-between gap-1 rounded-xl px-1.5 py-1 hover:bg-[#faf8fd] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleToggleRoom(room.id)}
                  aria-pressed={checked}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[44px] lg:min-h-[36px] cursor-pointer"
                >
                  <span
                    className="w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 border-2 transition-colors"
                    style={{
                      backgroundColor: checked ? color.hex : "transparent",
                      borderColor: color.hex,
                    }}
                    aria-hidden="true"
                  >
                    {checked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-[#18181b] truncate">
                      {room.shortLabel}
                    </span>
                    <span className="block text-[10px] text-[#71717a] tabular-nums">
                      สูงสุด {room.capacity} คน
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOnlyRoom(room.id)}
                  className="text-[10px] font-bold text-[#582c83] px-2 lg:px-1.5 min-h-[44px] lg:min-h-0 lg:py-1 rounded-md opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 hover:bg-[#ede6f5] transition-opacity shrink-0 cursor-pointer"
                >
                  เฉพาะห้องนี้
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Status Filter & Legend */}
      <div className="bg-white border border-[#e4e2ea] rounded-2xl p-3.5 space-y-3">
        <label className="flex items-center gap-2.5 cursor-pointer min-h-[44px] lg:min-h-[36px]">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-[#c7c0d6] accent-[#582c83] cursor-pointer"
          />
          <span className="text-xs font-semibold text-[#18181b] leading-snug">
            แสดงรายการไม่อนุมัติ / ยกเลิก
          </span>
        </label>

        <div className="pt-2.5 border-t border-[#e4e2ea] space-y-1.5 text-[11px] text-[#52525b]">
          <div className="flex items-center gap-2">
            <span className="w-4 h-3 rounded-sm bg-[#f5f0fa] border border-[#582c83]/40 border-l-[3px] border-l-[#582c83] shrink-0" aria-hidden="true" />
            <span>อนุมัติแล้ว (ขอบซ้ายทึบ)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-3 rounded-sm bg-[#fffbeb] border border-dashed border-[#d97706] border-l-[3px] border-l-[#d97706] shrink-0" aria-hidden="true" />
            <span>รออนุมัติ (ขอบเส้นประ + จุดส้ม)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-3 rounded-sm bg-[#f4f3f8] border border-[#e4e2ea] shrink-0" aria-hidden="true" />
            <span>นอกเวลาทำการ (08:30–16:30 พื้นขาว)</span>
          </div>
        </div>
      </div>
    </div>
  );

  // Free rooms summary count for active anchor day
  const freeRoomCountToday = useMemo(() => {
    return ROOM_LIST.filter((r) => computeRoomFreeSlotsForDay(events, r.id, anchorDate).length > 0).length;
  }, [events, anchorDate]);

  // Helper: position percentages/px on time axis
  const topPx = (min: number, hourH: number) => ((min - gridStartMin) / 60) * hourH;
  const heightPx = (startMin: number, endMin: number, hourH: number) =>
    Math.max(((endMin - startMin) / 60) * hourH, 24);

  // Operating hours band geometry
  const officeBandTop = (hourH: number) => Math.max(0, topPx(OPERATING_START_MIN, hourH));
  const officeBandBottom = (hourH: number) =>
    Math.min(hours.length * hourH, topPx(OPERATING_END_MIN, hourH));

  // Drawer computed room availability
  const drawerDayEvents = useMemo(() => {
    if (!freeDrawer) return [];
    return getEventsOverlappingDate(events, freeDrawer.dateStr).filter((ev) =>
      showInactive ? true : BLOCKING_STATUSES.has(ev.status)
    );
  }, [freeDrawer, events, showInactive]);

  const drawerRooms = useMemo(() => {
    if (!freeDrawer) return [];
    const { dateStr, focusRoomId, slotStartMin, slotEndMin } = freeDrawer;
    const rows = ROOM_LIST.map((room) => {
      const freeSlots = computeRoomFreeSlotsForDay(events, room.id, dateStr);
      const isFreeWholeDay =
        freeSlots.length === 1 &&
        freeSlots[0].startMin === OPERATING_START_MIN &&
        freeSlots[0].endMin === OPERATING_END_MIN;
      const isFreeForClickedSlot =
        slotStartMin !== undefined && slotEndMin !== undefined
          ? isRoomFreeInRange(events, room.id, dateStr, slotStartMin, slotEndMin)
          : freeSlots.length > 0;
      const isSelected = selectedRooms.has(room.id);

      let bookStart = OPERATING_START_MIN;
      let bookEnd = OPERATING_END_MIN;
      if (slotStartMin !== undefined && slotEndMin !== undefined && isFreeForClickedSlot) {
        bookStart = slotStartMin;
        bookEnd = slotEndMin;
      } else if (freeSlots.length > 0) {
        bookStart = freeSlots[0].startMin;
        bookEnd = freeSlots[0].endMin;
      }

      return {
        room,
        freeSlots,
        isFreeWholeDay,
        isFreeForClickedSlot,
        isSelected,
        bookStart,
        bookEnd,
        canBook:
          dateStr >= todayStr &&
          (slotStartMin !== undefined && slotEndMin !== undefined
            ? isFreeForClickedSlot
            : freeSlots.length > 0),
      };
    });

    return rows.sort((a, b) => {
      if (focusRoomId) {
        if (a.room.id === focusRoomId) return -1;
        if (b.room.id === focusRoomId) return 1;
      }
      if (a.isFreeForClickedSlot !== b.isFreeForClickedSlot) {
        return a.isFreeForClickedSlot ? -1 : 1;
      }
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      return 0;
    });
  }, [freeDrawer, events, selectedRooms, todayStr]);

  return (
    <div className="w-full space-y-4">
      {/* Compact Google-Calendar-style Header Toolbar */}
      <div className="bg-white border border-[#e4e2ea] rounded-2xl px-2.5 sm:px-5 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Today + Prev/Next + Range title */}
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h1 className="sr-only">ปฏิทินการใช้ห้องประชุม</h1>
            <button
              type="button"
              onClick={handleToday}
              className="px-3.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] hover:border-[#582c83]/40 text-xs sm:text-sm font-bold text-[#18181b] transition-colors touch-target cursor-pointer whitespace-nowrap"
            >
              วันนี้
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="ช่วงก่อนหน้า"
                className="w-11 h-11 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="ช่วงถัดไป"
                className="w-11 h-11 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <span className="text-sm sm:text-lg font-extrabold text-[#18181b] tracking-tight tabular-nums px-1">
              {headerTitle}
            </span>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="เลือกเดือน"
                value={anchorMonth.monthIndex0}
                onChange={(e) => {
                  const m0 = Number(e.target.value);
                  setAnchorDate(`${anchorMonth.year}-${String(m0 + 1).padStart(2, "0")}-01`);
                }}
                className="min-h-[44px] px-2.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:border-[#582c83]/40 text-xs font-bold text-[#18181b] focus:outline-none focus:ring-2 focus:ring-[#582c83] cursor-pointer"
              >
                {THAI_MONTHS_SHORT.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="เลือกปี"
                value={anchorMonth.year}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setAnchorDate(`${y}-${String(anchorMonth.monthIndex0 + 1).padStart(2, "0")}-01`);
                }}
                className="min-h-[44px] px-2.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:border-[#582c83]/40 text-xs font-bold text-[#18181b] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#582c83] cursor-pointer"
              >
                {Array.from(
                  new Set([
                    ...Array.from({ length: 5 }, (_, i) => Number(todayStr.slice(0, 4)) - 1 + i),
                    anchorMonth.year,
                  ])
                )
                  .sort((a, b) => a - b)
                  .map((y) => (
                    <option key={y} value={y}>
                      {y + 543}
                    </option>
                  ))}
              </select>
            </div>

            {isLoading && (
              <Loader2 className="w-4 h-4 animate-spin text-[#582c83] shrink-0" aria-label="กำลังโหลดข้อมูล" />
            )}
          </div>

          {/* Right: Quick Free Check + View Switcher + Mobile Filter */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsFilterOpen(true)}
              aria-label="กรองห้องประชุมและเลือกวัน"
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#18181b] touch-target cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#582c83]" aria-hidden="true" />
              กรอง ({selectedRooms.size}/6)
            </button>

            <div
              className="inline-flex items-center gap-0.5 bg-[#f5f0fa] p-1 rounded-xl border border-[#e4e2ea]"
              role="group"
              aria-label="สลับมุมมองปฏิทิน"
            >
              {(
                [
                  { id: "day", label: "วัน" },
                  { id: "week", label: "สัปดาห์" },
                  { id: "month", label: "เดือน" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectView(tab.id)}
                  aria-pressed={viewMode === tab.id}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors touch-target cursor-pointer whitespace-nowrap ${
                    viewMode === tab.id
                      ? "bg-[#582c83] text-white shadow-xs"
                      : "text-[#582c83] hover:bg-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mobile 7-Day Strip (Day view only, < md) */}
        {viewMode === "day" && (
          <div className="md:hidden space-y-2 pt-2 border-t border-[#e4e2ea]">
            <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
              {weekDates.map((d) => {
                const isToday = d === todayStr;
                const isActive = d === anchorDate;
                const dow = getDayOfWeekIndex(d);
                const dayNum = Number(d.slice(8, 10));
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setAnchorDate(d)}
                    className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#582c83] text-white font-extrabold"
                        : isToday
                        ? "bg-[#f5f0fa] text-[#582c83] font-extrabold ring-1 ring-[#582c83]/30"
                        : "hover:bg-[#faf8fd] text-[#18181b]"
                    }`}
                  >
                    <span className={`text-[10px] font-bold ${isActive ? "text-purple-100" : dow === 0 ? "text-rose-500" : "text-[#71717a]"}`}>
                      {THAI_DAY_SHORT[dow]}
                    </span>
                    <span className="text-xs tabular-nums leading-none">{dayNum}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => openSlotDrawer(anchorDate)}
              className="w-full min-h-[44px] rounded-xl bg-[#f5f0fa] border border-[#582c83]/20 px-3.5 py-2 flex items-center justify-between text-xs font-bold text-[#582c83] cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                สรุปห้องว่างวันนี้ ({freeRoomCountToday}/6 ห้อง)
              </span>
              <span className="underline">ดู/จอง</span>
            </button>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-900"
        >
          <span className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={fetchEvents}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-rose-200 hover:bg-rose-100 text-xs font-bold text-rose-800 touch-target cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            ลองใหม่
          </button>
        </div>
      )}

      {/* Main Split Layout: Desktop Sidebar + Calendar Grid */}
      <div className="flex items-start gap-4">
        {/* Desktop Left Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-[84px]" aria-label="ตัวกรองปฏิทิน">
          {sidebarContent}
        </aside>

        {/* Calendar Surface */}
        <div className="flex-1 min-w-0 bg-white border border-[#e4e2ea] rounded-2xl overflow-hidden">
          {selectedRooms.size === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm font-bold text-[#18181b]">ยังไม่ได้เลือกห้องประชุม</p>
              <p className="text-xs text-[#52525b]">เลือกอย่างน้อย 1 ห้องเพื่อดูตารางการใช้ห้องประชุม</p>
              <button
                type="button"
                onClick={handleSelectAllRooms}
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#582c83] text-white text-xs font-bold hover:bg-[#48236b] transition-colors touch-target cursor-pointer"
              >
                แสดงทั้ง 6 ห้อง
              </button>
            </div>
          ) : viewMode === "day" ? (
            /* =================== DAY VIEW =================== */
            <>
              {/* Desktop: Side-by-side Room Resource Columns */}
              <div className="hidden md:block overflow-x-auto">
                <div
                  className="min-w-[640px]"
                  style={{
                    display: "grid",
                    gridTemplateColumns: `60px repeat(${activeRoomsList.length}, minmax(130px, 1fr))`,
                  }}
                >
                  {/* Sticky Header Row */}
                  <div className="border-b border-r border-[#e4e2ea] bg-[#faf9fd] p-2 text-[10px] font-bold text-[#71717a] flex items-end justify-center">
                    เวลา
                  </div>
                  {activeRoomsList.map((room) => {
                    const color = ROOM_COLOR_MAP[room.id];
                    const freeSlots = computeRoomFreeSlotsForDay(events, room.id, anchorDate);
                    return (
                      <div
                        key={room.id}
                        className="border-b border-r last:border-r-0 border-[#e4e2ea] bg-[#faf9fd] px-2.5 py-2.5 text-center space-y-0.5"
                        style={{ borderTop: `3px solid ${color.hex}` }}
                      >
                        <div className="text-xs font-extrabold text-[#18181b] truncate" title={room.name}>
                          {room.shortLabel}
                        </div>
                        <div className="text-[10px] font-medium text-[#71717a] tabular-nums">
                          {freeSlots.length > 0 ? `ว่าง ${freeSlots.length} ช่วง` : "เต็มเวลาทำการ"}
                        </div>
                      </div>
                    );
                  })}

                  {/* Time Axis Column */}
                  <div
                    className="relative border-r border-[#e4e2ea] bg-white select-none"
                    style={{ height: hours.length * HOUR_HEIGHT_PX }}
                  >
                    {hours.map((h, idx) => (
                      <div
                        key={h}
                        className="absolute left-0 right-0 pr-2 text-right text-[11px] font-semibold text-[#71717a] tabular-nums"
                        style={{ top: idx === 0 ? 2 : idx * HOUR_HEIGHT_PX - 8 }}
                      >
                        {String(h).padStart(2, "0")}:00
                      </div>
                    ))}
                  </div>

                  {/* Room Columns */}
                  {activeRoomsList.map((room) => {
                    const roomEvents = getEventsOverlappingDate(visibleEvents, anchorDate)
                      .filter((ev) => ev.room_id === room.id)
                      .map((ev) => ({ ev, clip: clipEventToDateMinutes(ev, anchorDate)! }))
                      .filter((x) => x.clip);
                    const layout = layoutOverlappingEvents(
                      roomEvents.map((x) => ({
                        id: String(x.ev.id),
                        startMin: x.clip.startMin,
                        endMin: x.clip.endMin,
                      }))
                    );
                    const bandTop = officeBandTop(HOUR_HEIGHT_PX);
                    const bandBot = officeBandBottom(HOUR_HEIGHT_PX);

                    return (
                      <div
                        key={room.id}
                        className="relative border-r last:border-r-0 border-[#e4e2ea] bg-[#f4f3f8]"
                        style={{ height: hours.length * HOUR_HEIGHT_PX }}
                      >
                        {/* Operating hours white highlight (08:30–16:30) */}
                        {bandBot > bandTop && (
                          <div
                            className="absolute left-0 right-0 bg-white pointer-events-none"
                            style={{ top: bandTop, height: bandBot - bandTop }}
                          />
                        )}

                        {/* Hour slot click targets */}
                        {hours.map((h, idx) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => openSlotDrawer(anchorDate, h, room.id)}
                            aria-label={`ตรวจสอบช่องว่าง ${room.shortLabel} วันที่ ${formatThaiShortHeader(anchorDate)} เวลา ${String(h).padStart(2, "0")}:00 น.`}
                            className="absolute left-0 right-0 border-b border-[#e4e2ea]/80 hover:bg-[#582c83]/[0.05] transition-colors cursor-pointer group text-left"
                            style={{ top: idx * HOUR_HEIGHT_PX, height: HOUR_HEIGHT_PX }}
                          >
                            <span className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-0.5 text-[10px] font-bold text-[#582c83] bg-white/90 px-1.5 py-0.5 rounded m-1 transition-opacity">
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              {String(h).padStart(2, "0")}:00
                            </span>
                          </button>
                        ))}

                        {/* Red current-time line */}
                        {anchorDate === todayStr && nowMin >= gridStartMin && nowMin <= gridStartMin + gridTotalMinutes && (
                          <div
                            className="absolute left-0 right-0 h-[2px] bg-rose-500 z-20 pointer-events-none"
                            style={{ top: topPx(nowMin, HOUR_HEIGHT_PX) }}
                          />
                        )}

                        {/* Events */}
                        {roomEvents.map(({ ev, clip }) => {
                          const slot = layout[String(ev.id)] ?? { col: 0, totalCols: 1 };
                          const { isPending, isInactive, isHighlighted, style } = getEventCardClasses(ev);
                          const widthPct = 100 / slot.totalCols;
                          const leftPct = slot.col * widthPct;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              data-highlighted={isHighlighted ? "true" : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(ev);
                              }}
                              style={{
                                ...style,
                                top: topPx(clip.startMin, HOUR_HEIGHT_PX) + 1,
                                height: Math.max(heightPx(clip.startMin, clip.endMin, HOUR_HEIGHT_PX) - 2, 26),
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              className={`absolute rounded-lg border border-l-[4px] px-2 py-1 text-left overflow-hidden hover:brightness-95 transition-all cursor-pointer ${
                                isHighlighted ? "z-20 ring-2 ring-[#582c83] ring-offset-1 shadow-md" : "z-10"
                              } ${
                                isPending ? "border-dashed" : ""
                              } ${isInactive ? "opacity-70" : ""}`}
                              title={`${room.shortLabel} ${minutesToHHmm(clip.startMin)}–${minutesToHHmm(clip.endMin)}: ${ev.activity_name}`}
                            >
                              <div className="flex items-center gap-1 text-[11px] font-bold leading-tight tabular-nums truncate">
                                {isPending && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {minutesToHHmm(clip.startMin)}–{minutesToHHmm(clip.endMin)}
                                </span>
                                {isPending && <span className="text-[10px] font-bold text-amber-800">รอ</span>}
                              </div>
                              <div className="text-xs font-bold leading-snug line-clamp-2">
                                {ev.activity_name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mobile: Vertical Timeline of All Selected Rooms */}
              <div className="md:hidden relative">
                {(() => {
                  const dayEvents = getEventsOverlappingDate(visibleEvents, anchorDate)
                    .map((ev) => ({ ev, clip: clipEventToDateMinutes(ev, anchorDate)! }))
                    .filter((x) => x.clip);
                  const layout = layoutOverlappingEvents(
                    dayEvents.map((x) => ({
                      id: String(x.ev.id),
                      startMin: x.clip.startMin,
                      endMin: x.clip.endMin,
                    }))
                  );
                  const bandTop = officeBandTop(MOBILE_HOUR_HEIGHT_PX);
                  const bandBot = officeBandBottom(MOBILE_HOUR_HEIGHT_PX);

                  return (
                    <div
                      className="grid"
                      style={{ gridTemplateColumns: "52px minmax(0, 1fr)" }}
                    >
                      <div
                        className="relative border-r border-[#e4e2ea] bg-white select-none"
                        style={{ height: hours.length * MOBILE_HOUR_HEIGHT_PX }}
                      >
                        {hours.map((h, idx) => (
                          <div
                            key={h}
                            className="absolute left-0 right-0 pr-1.5 text-right text-[11px] font-semibold text-[#71717a] tabular-nums"
                            style={{ top: idx === 0 ? 2 : idx * MOBILE_HOUR_HEIGHT_PX - 8 }}
                          >
                            {String(h).padStart(2, "0")}:00
                          </div>
                        ))}
                      </div>

                      <div
                        className="relative bg-[#f4f3f8]"
                        style={{ height: hours.length * MOBILE_HOUR_HEIGHT_PX }}
                      >
                        {bandBot > bandTop && (
                          <div
                            className="absolute left-0 right-0 bg-white pointer-events-none"
                            style={{ top: bandTop, height: bandBot - bandTop }}
                          />
                        )}

                        {hours.map((h, idx) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => openSlotDrawer(anchorDate, h)}
                            aria-label={`ดูห้องว่างเวลา ${String(h).padStart(2, "0")}:00 น.`}
                            className="absolute left-0 right-0 border-b border-[#e4e2ea]/80 active:bg-[#f5f0fa] cursor-pointer"
                            style={{ top: idx * MOBILE_HOUR_HEIGHT_PX, height: MOBILE_HOUR_HEIGHT_PX }}
                          />
                        ))}

                        {anchorDate === todayStr && nowMin >= gridStartMin && nowMin <= gridStartMin + gridTotalMinutes && (
                          <div
                            className="absolute left-0 right-0 h-[2px] bg-rose-500 z-20 pointer-events-none flex items-center"
                            style={{ top: topPx(nowMin, MOBILE_HOUR_HEIGHT_PX) }}
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1.5" />
                          </div>
                        )}

                        {dayEvents.map(({ ev, clip }) => {
                          const slot = layout[String(ev.id)] ?? { col: 0, totalCols: 1 };
                          const { isPending, isInactive, isHighlighted, style } = getEventCardClasses(ev);
                          const widthPct = 100 / slot.totalCols;
                          const leftPct = slot.col * widthPct;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              data-highlighted={isHighlighted ? "true" : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(ev);
                              }}
                              style={{
                                ...style,
                                top: topPx(clip.startMin, MOBILE_HOUR_HEIGHT_PX) + 1,
                                height: Math.max(heightPx(clip.startMin, clip.endMin, MOBILE_HOUR_HEIGHT_PX) - 2, 30),
                                left: `calc(${leftPct}% + 3px)`,
                                width: `calc(${widthPct}% - 6px)`,
                              }}
                              className={`absolute rounded-lg border border-l-[4px] px-2 py-1 text-left overflow-hidden cursor-pointer ${
                                isHighlighted ? "z-20 ring-2 ring-[#582c83] ring-offset-1 shadow-md" : "z-10"
                              } ${
                                isPending ? "border-dashed" : ""
                              } ${isInactive ? "opacity-70" : ""}`}
                            >
                              <div className="flex items-center gap-1 text-[11px] font-bold tabular-nums leading-tight truncate">
                                {isPending && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                )}
                                <span>[{getRoomShortLabel(ev.room_id)}]</span>
                                <span>{minutesToHHmm(clip.startMin)}–{minutesToHHmm(clip.endMin)}</span>
                              </div>
                              <div className="text-xs font-bold truncate leading-snug">
                                {ev.activity_name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </>
          ) : viewMode === "week" ? (
            /* =================== WEEK VIEW =================== */
            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                {/* Sticky 7-Day Header */}
                <div
                  className="border-b border-[#e4e2ea] bg-[#faf9fd]"
                  style={{ display: "grid", gridTemplateColumns: "60px repeat(7, minmax(0, 1fr))" }}
                >
                  <div className="border-r border-[#e4e2ea] p-2 text-[10px] font-bold text-[#71717a] flex items-end justify-center">
                    เวลา
                  </div>
                  {weekDates.map((d) => {
                    const isToday = d === todayStr;
                    const dow = getDayOfWeekIndex(d);
                    const dayNum = Number(d.slice(8, 10));
                    const monShort = THAI_MONTHS_SHORT[Number(d.slice(5, 7)) - 1];
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setAnchorDate(d);
                          handleSelectView("day");
                        }}
                        title={`ดูรายวันแยก 6 ห้อง: ${formatThaiShortHeader(d)}`}
                        className={`border-r last:border-r-0 border-[#e4e2ea] py-2.5 px-1 flex flex-col items-center gap-0.5 hover:bg-[#f5f0fa] transition-colors cursor-pointer ${
                          isToday ? "bg-purple-50/70" : ""
                        }`}
                      >
                        <span className={`text-[11px] font-bold ${dow === 0 ? "text-rose-600" : "text-[#71717a]"}`}>
                          {THAI_DAY_SHORT[dow]}
                        </span>
                        <span
                          className={`text-sm font-extrabold tabular-nums w-8 h-8 rounded-full flex items-center justify-center ${
                            isToday ? "bg-[#582c83] text-white" : "text-[#18181b]"
                          }`}
                        >
                          {dayNum}
                        </span>
                        <span className="text-[10px] text-[#71717a] leading-none">{monShort}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Week Time Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "60px repeat(7, minmax(0, 1fr))" }}>
                  {/* Time axis */}
                  <div
                    className="relative border-r border-[#e4e2ea] bg-white select-none"
                    style={{ height: hours.length * HOUR_HEIGHT_PX }}
                  >
                    {hours.map((h, idx) => (
                      <div
                        key={h}
                        className="absolute left-0 right-0 pr-2 text-right text-[11px] font-semibold text-[#71717a] tabular-nums"
                        style={{ top: idx === 0 ? 2 : idx * HOUR_HEIGHT_PX - 8 }}
                      >
                        {String(h).padStart(2, "0")}:00
                      </div>
                    ))}
                  </div>

                  {/* 7 Day Columns */}
                  {weekDates.map((d) => {
                    const isToday = d === todayStr;
                    const dayEvents = getEventsOverlappingDate(visibleEvents, d)
                      .map((ev) => ({ ev, clip: clipEventToDateMinutes(ev, d)! }))
                      .filter((x) => x.clip);
                    const layout = layoutOverlappingEvents(
                      dayEvents.map((x) => ({
                        id: String(x.ev.id),
                        startMin: x.clip.startMin,
                        endMin: x.clip.endMin,
                      }))
                    );
                    const bandTop = officeBandTop(HOUR_HEIGHT_PX);
                    const bandBot = officeBandBottom(HOUR_HEIGHT_PX);

                    return (
                      <div
                        key={d}
                        className={`relative border-r last:border-r-0 border-[#e4e2ea] ${
                          isToday ? "bg-[#f3eff9]" : "bg-[#f4f3f8]"
                        }`}
                        style={{ height: hours.length * HOUR_HEIGHT_PX }}
                      >
                        {bandBot > bandTop && (
                          <div
                            className={`absolute left-0 right-0 pointer-events-none ${
                              isToday ? "bg-[#fcfaff]" : "bg-white"
                            }`}
                            style={{ top: bandTop, height: bandBot - bandTop }}
                          />
                        )}

                        {hours.map((h, idx) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => openSlotDrawer(d, h)}
                            aria-label={`ดูห้องว่างวันที่ ${formatThaiShortHeader(d)} เวลา ${String(h).padStart(2, "0")}:00 น.`}
                            className="absolute left-0 right-0 border-b border-[#e4e2ea]/80 hover:bg-[#582c83]/[0.05] transition-colors cursor-pointer"
                            style={{ top: idx * HOUR_HEIGHT_PX, height: HOUR_HEIGHT_PX }}
                          />
                        ))}

                        {isToday && nowMin >= gridStartMin && nowMin <= gridStartMin + gridTotalMinutes && (
                          <div
                            className="absolute left-0 right-0 h-[2px] bg-rose-500 z-20 pointer-events-none flex items-center"
                            style={{ top: topPx(nowMin, HOUR_HEIGHT_PX) }}
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1.5" />
                          </div>
                        )}

                        {dayEvents.map(({ ev, clip }) => {
                          const slot = layout[String(ev.id)] ?? { col: 0, totalCols: 1 };
                          const { isPending, isInactive, isHighlighted, style } = getEventCardClasses(ev);
                          const widthPct = 100 / slot.totalCols;
                          const leftPct = slot.col * widthPct;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              data-highlighted={isHighlighted ? "true" : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(ev);
                              }}
                              style={{
                                ...style,
                                top: topPx(clip.startMin, HOUR_HEIGHT_PX) + 1,
                                height: Math.max(heightPx(clip.startMin, clip.endMin, HOUR_HEIGHT_PX) - 2, 26),
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              className={`absolute rounded-lg border border-l-[4px] px-1.5 py-1 text-left overflow-hidden hover:brightness-95 transition-all cursor-pointer ${
                                isHighlighted ? "z-20 ring-2 ring-[#582c83] ring-offset-1 shadow-md" : "z-10"
                              } ${
                                isPending ? "border-dashed" : ""
                              } ${isInactive ? "opacity-70" : ""}`}
                              title={`${getRoomShortLabel(ev.room_id)} (${minutesToHHmm(clip.startMin)}–${minutesToHHmm(clip.endMin)}): ${ev.activity_name}`}
                            >
                              <div className="flex items-center gap-1 text-[10px] font-bold leading-tight tabular-nums truncate">
                                {isPending && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate">[{getRoomShortLabel(ev.room_id)}]</span>
                              </div>
                              <div className="text-[10px] font-semibold tabular-nums opacity-85 leading-tight truncate">
                                {minutesToHHmm(clip.startMin)}–{minutesToHHmm(clip.endMin)}
                              </div>
                              <div className="text-[11px] font-bold leading-snug line-clamp-2">
                                {ev.activity_name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* =================== MONTH VIEW =================== */
            <div>
              <div className="grid grid-cols-7 border-b border-[#e4e2ea] text-center text-xs font-bold text-[#52525b] bg-[#faf9fd]">
                {THAI_DAY_SHORT.map((d, i) => (
                  <div key={d} className={`py-2.5 ${i === 0 ? "text-rose-600" : ""}`}>
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-[#e4e2ea]">
                {monthGridCells.map((cell) => {
                  const dayEvents = getEventsOverlappingDate(visibleEvents, cell.dateStr);
                  const isToday = cell.dateStr === todayStr;
                  return (
                    <div
                      key={cell.dateStr}
                      onClick={() => openSlotDrawer(cell.dateStr)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openSlotDrawer(cell.dateStr);
                        }
                      }}
                      aria-label={`วันที่ ${formatThaiShortHeader(cell.dateStr)} มี ${dayEvents.length} รายการ`}
                      className={`min-h-[68px] sm:min-h-[116px] p-1 sm:p-1.5 flex flex-col gap-1 transition-colors cursor-pointer ${
                        cell.inMonth ? "bg-white hover:bg-[#faf8fd]" : "bg-[#fafafa] text-[#a1a1aa] hover:bg-[#f4f3f8]"
                      } ${isToday ? "ring-1 ring-inset ring-[#582c83]/35 bg-purple-50/40" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-bold tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${
                            isToday ? "bg-[#582c83] text-white" : cell.inMonth ? "text-[#18181b]" : "text-[#a1a1aa]"
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="sm:hidden text-[10px] font-bold text-[#582c83] tabular-nums pr-0.5">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>

                      {/* Mobile dots */}
                      <div className="sm:hidden flex flex-wrap gap-1 pt-0.5">
                        {dayEvents.slice(0, 4).map((ev) => (
                          <span
                            key={ev.id}
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: getRoomColor(ev.room_id).hex }}
                            aria-hidden="true"
                          />
                        ))}
                      </div>

                      {/* Desktop room-colored pills */}
                      <div className="hidden sm:flex flex-col gap-1 overflow-hidden">
                        {dayEvents.slice(0, 3).map((ev) => {
                          const { isPending, isInactive, isHighlighted, style } = getEventCardClasses(ev);
                          const clip = clipEventToDateMinutes(ev, cell.dateStr);
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              data-highlighted={isHighlighted ? "true" : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEvent(ev);
                              }}
                              style={style}
                              className={`w-full text-left px-1.5 py-0.5 rounded border border-l-[3px] text-[11px] leading-tight truncate font-semibold hover:brightness-95 cursor-pointer ${
                                isHighlighted ? "ring-2 ring-[#582c83] ring-offset-1 shadow-md" : ""
                              } ${
                                isPending ? "border-dashed" : ""
                              } ${isInactive ? "opacity-70" : ""}`}
                              title={`${getRoomShortLabel(ev.room_id)}: ${ev.activity_name}`}
                            >
                              {isPending && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1 align-middle" aria-hidden="true" />
                              )}
                              <span className="font-bold">[{getRoomShortLabel(ev.room_id)}]</span>{" "}
                              {clip ? `${minutesToHHmm(clip.startMin)} ` : ""}
                              {ev.activity_name}
                            </button>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <span className="text-[11px] font-bold text-[#582c83] px-1">
                            + อีก {dayEvents.length - 3} รายการ
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =================== MOBILE FILTER DRAWER =================== */}
      {isFilterOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวกรองห้องประชุมและปฏิทิน"
          onClick={() => setIsFilterOpen(false)}
        >
          <div
            className="bg-[#f8f8fc] w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden border border-[#e4e2ea]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-white border-b border-[#e4e2ea] flex items-center justify-between shrink-0">
              <h2 className="text-base font-extrabold text-[#18181b]">เลือกวันและกรองห้องประชุม</h2>
              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                aria-label="ปิดตัวกรอง"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:bg-[#f5f0fa] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">{sidebarContent}</div>
            <div className="p-4 bg-white border-t border-[#e4e2ea] shrink-0">
              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-sm font-bold cursor-pointer"
              >
                ดูตารางปฏิทิน
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================== FREE ROOMS & QUICK BOOK DRAWER =================== */}
      {freeDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end md:items-stretch md:justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="free-drawer-title"
          onClick={() => setFreeDrawer(null)}
        >
          <div
            className="bg-white w-full md:max-w-md rounded-t-3xl md:rounded-none md:rounded-l-2xl max-h-[88vh] md:max-h-full h-auto md:h-full flex flex-col overflow-hidden border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#e4e2ea] bg-[#faf9fd] flex items-start justify-between gap-3 shrink-0">
              <div>
                <h2 id="free-drawer-title" className="text-base font-extrabold text-[#18181b]">
                  {formatThaiFullDateWithWeekday(freeDrawer.dateStr)}
                </h2>
                {freeDrawer.slotStartMin !== undefined && freeDrawer.slotEndMin !== undefined ? (
                  <p className="text-xs font-semibold text-[#582c83] mt-0.5 tabular-nums">
                    ช่วงเวลาที่เลือก: {minutesToHHmm(freeDrawer.slotStartMin)} – {minutesToHHmm(freeDrawer.slotEndMin)} น.
                  </p>
                ) : (
                  <p className="text-xs text-[#52525b] mt-0.5">
                    ตรวจสอบห้องว่างเวลาทำการ 08:30 – 16:30 น.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFreeDrawer(null)}
                aria-label="ปิดแผงสรุปห้องว่าง"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:bg-white hover:text-[#18181b] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
              {freeDrawer.dateStr < todayStr && (
                <div className="bg-[#f4f3f8] border border-[#e4e2ea] rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#52525b]">
                  วันที่เลือกผ่านมาแล้ว — ดูประวัติการใช้งานได้ แต่ไม่สามารถจองย้อนหลังได้
                </div>
              )}

              {/* Section 1: Rooms Availability */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-[#18181b] flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-[#582c83]" aria-hidden="true" />
                  สถานะห้องว่างทั้ง 6 ห้อง
                </h3>

                <div className="space-y-2.5">
                  {drawerRooms.map(({ room, freeSlots, isFreeWholeDay, isFreeForClickedSlot, bookStart, bookEnd, canBook }) => {
                    const color = ROOM_COLOR_MAP[room.id];
                    const isFocused = freeDrawer.focusRoomId === room.id;
                    return (
                      <div
                        key={room.id}
                        className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                          isFocused
                            ? "border-[#582c83] bg-[#faf8fd]"
                            : isFreeForClickedSlot
                            ? "border-[#e4e2ea] bg-white"
                            : "border-[#e4e2ea] bg-[#fafafa]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full mt-1 shrink-0"
                              style={{ backgroundColor: color.hex }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#18181b] leading-tight">
                                {room.shortLabel}
                                <span className="ml-1.5 text-[11px] font-medium text-[#71717a] tabular-nums">
                                  ({room.capacity} คน)
                                </span>
                              </div>
                              <div className="text-xs mt-1 tabular-nums">
                                {freeSlots.length === 0 ? (
                                  <span className="text-rose-700 font-semibold">เต็มทั้งวัน (08:30–16:30)</span>
                                ) : isFreeWholeDay ? (
                                  <span className="text-emerald-700 font-semibold">ว่างทั้งวัน (08:30–16:30)</span>
                                ) : (
                                  <span className="text-emerald-700 font-semibold">
                                    ว่าง {freeSlots.map((s) => `${minutesToHHmm(s.startMin)}–${minutesToHHmm(s.endMin)}`).join(", ")}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {freeDrawer.slotStartMin !== undefined && !isFreeForClickedSlot && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                              ไม่ว่างช่วงนี้
                            </span>
                          )}
                        </div>

                        {canBook && (
                          <div className="grid grid-cols-2 gap-2">
                            <Link
                              href={buildBookingUrl("internal", room.id, freeDrawer.dateStr, bookStart, bookEnd)}
                              className="inline-flex items-center justify-center px-3 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold transition-colors touch-target"
                            >
                              จอง (ภายใน)
                            </Link>
                            <Link
                              href={buildBookingUrl("external", room.id, freeDrawer.dateStr, bookStart, bookEnd)}
                              className="inline-flex items-center justify-center px-3 py-2.5 rounded-xl bg-white hover:bg-[#f5f0fa] border border-[#582c83]/35 text-[#582c83] text-xs font-bold transition-colors touch-target"
                            >
                              จอง (ภายนอก)
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: Booked Events on this Day */}
              <div className="space-y-2.5 pt-2 border-t border-[#e4e2ea]">
                <h3 className="text-xs font-extrabold text-[#18181b]">
                  รายการจองในวันนี้ ({drawerDayEvents.length})
                </h3>
                {drawerDayEvents.length === 0 ? (
                  <p className="text-xs text-[#71717a]">ไม่มีรายการจองในวันนี้</p>
                ) : (
                  <div className="space-y-2">
                    {drawerDayEvents.map((ev) => {
                      const { isPending, isInactive, isHighlighted, style } = getEventCardClasses(ev);
                      const clip = clipEventToDateMinutes(ev, freeDrawer.dateStr);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          data-highlighted={isHighlighted ? "true" : undefined}
                          onClick={() => setSelectedEvent(ev)}
                          style={style}
                          className={`w-full text-left rounded-xl border border-l-[4px] px-3 py-2.5 hover:brightness-95 transition-all cursor-pointer ${
                            isHighlighted ? "ring-2 ring-[#582c83] ring-offset-1 shadow-md" : ""
                          } ${
                            isPending ? "border-dashed" : ""
                          } ${isInactive ? "opacity-75" : ""}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                            <span>[{getRoomShortLabel(ev.room_id)}] {STATUS_BADGE[ev.status].label}</span>
                            <span className="tabular-nums">
                              {clip ? `${minutesToHHmm(clip.startMin)}–${minutesToHHmm(clip.endMin)}` : ""}
                            </span>
                          </div>
                          <div className="text-xs font-bold mt-0.5 line-clamp-2">{ev.activity_name}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================== EVENT DETAIL MODAL (No PII) =================== */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-event-title"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full max-h-[92vh] border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.18)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="p-5 border-b border-[#e4e2ea] flex items-center justify-between bg-[#faf9fd]"
              style={{ borderTop: `4px solid ${getRoomColor(selectedEvent.room_id).hex}` }}
            >
              <h3 id="workspace-event-title" className="font-extrabold text-base text-[#18181b]">
                รายละเอียดการจองห้องประชุม
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="ปิดรายละเอียด"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#52525b] font-medium">รหัสอ้างอิง</span>
                <span className="font-mono font-bold text-sm text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-3 py-1 rounded-lg">
                  {baseBookingCode(selectedEvent.booking_code)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-[#52525b] font-medium">ชื่อกิจกรรม</span>
                <h4 className="font-bold text-base text-[#18181b]">{selectedEvent.activity_name}</h4>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#e4e2ea]">
                <div className="space-y-1">
                  <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                    สถานที่
                  </span>
                  <p className="font-bold text-xs text-[#18181b] flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: getRoomColor(selectedEvent.room_id).hex }}
                      aria-hidden="true"
                    />
                    {getRoomName(selectedEvent.room_id)}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                    <Tag className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                    สถานะ
                  </span>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      STATUS_BADGE[selectedEvent.status].bg
                    } ${STATUS_BADGE[selectedEvent.status].text} ${
                      STATUS_BADGE[selectedEvent.status].border
                    }`}
                  >
                    {STATUS_BADGE[selectedEvent.status].label}
                  </span>
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-[#e4e2ea]">
                <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                  วันและเวลา
                </span>
                <p className="font-bold text-xs text-[#18181b]">
                  วันที่ {formatThaiEpochDate(selectedEvent.starts_at, false)}
                  {(selectedEvent.days_total ?? 1) > 1
                    ? ` (วันที่ ${selectedEvent.day_index}/${selectedEvent.days_total})`
                    : ""}
                </p>
                <p className="text-xs text-[#52525b] font-medium tabular-nums">
                  เวลา {formatThaiEpochTime(selectedEvent.starts_at)} – {formatThaiEpochTime(selectedEvent.ends_at)}
                </p>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-800 leading-relaxed">
                ข้อมูลผู้ประสานงานและรายละเอียดอาหารจะไม่แสดงในปฏิทินสาธารณะตามระเบียบคุ้มครองข้อมูลส่วนบุคคล
              </div>
            </div>

            <div className="p-4 bg-[#faf9fd] border-t border-[#e4e2ea] flex flex-wrap items-center justify-end gap-2">
              <CalendarEventActions
                key={selectedEvent.id}
                event={selectedEvent}
                role={role}
                onBusyChange={(busy) => {
                  eventActionBusy.current = busy;
                }}
                onChanged={() => {
                  setSelectedEvent(null);
                  void fetchEvents();
                }}
              />
              {isAdmin && (
                <Link
                  href={`/admin?code=${encodeURIComponent(baseBookingCode(selectedEvent.booking_code))}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white font-bold text-xs touch-target transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  เปิดจัดการในหน้าผู้ดูแล
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-5 py-2.5 rounded-xl bg-white border border-[#e4e2ea] hover:bg-[#f5f0fa] font-bold text-xs text-[#18181b] touch-target transition-colors cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
