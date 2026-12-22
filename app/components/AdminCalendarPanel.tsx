"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  Clock,
  MapPin,
  Phone,
  Building2,
  Users,
  X,
  Loader2,
  RefreshCw,
  FileText,
} from "lucide-react";
import { BookingStatus, baseBookingCode, getRoomShortLabel, getRoomName } from "@/lib/types";
import { addDaysToDateStr, formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import {
  BLOCKING_STATUSES,
  THAI_DAY_SHORT,
  THAI_MONTHS_SHORT,
  getRoomColor,
  getBangkokTodayStr,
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
  layoutOverlappingEvents,
  computeVisibleHourRange,
} from "@/lib/calendar-rooms";

export type AdminCalendarViewMode = "month" | "week" | "day";

export interface AdminCalendarBooking {
  id: string;
  lead_id: string;
  booking_group_id: string | null;
  booking_code: string;
  room_id: string;
  room_name: string;
  activity_name: string;
  project_name?: string | null;
  organization_name?: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  meeting_type: string;
  attendees_count: number;
  staff_count: number;
  starts_at: number;
  ends_at: number;
  status: BookingStatus;
  day_index?: number;
  days_total?: number;
  room_fee_thb?: number;
  deposit_thb?: number;
  total_price_thb: number;
  payment_status?: string | null;
}

interface AdminCalendarPanelProps {
  bookings: AdminCalendarBooking[];
  isLoading: boolean;
  loadError: boolean;
  onRetry: () => void;
  anchorDate: string;
  viewMode: AdminCalendarViewMode;
  onAnchorChange: (dateStr: string) => void;
  onViewModeChange: (mode: AdminCalendarViewMode) => void;
  canManage: boolean;
  isProcessingAction: boolean;
  onApprove: (booking: AdminCalendarBooking) => void;
  onReject: (booking: AdminCalendarBooking) => void;
  onCancel: (booking: AdminCalendarBooking) => void;
  onOpenFullDetails: (booking: AdminCalendarBooking) => void;
  canEdit: (booking: AdminCalendarBooking) => boolean;
  onEdit: (booking: AdminCalendarBooking) => void;
  hasParentModal?: boolean;
}

const STATUS_BADGE: Record<BookingStatus, { label: string; cls: string }> = {
  pending: { label: "รอการอนุมัติ", cls: "bg-amber-50 text-amber-900 border-amber-300" },
  approved: { label: "อนุมัติแล้ว", cls: "bg-emerald-50 text-emerald-900 border-emerald-300" },
  rejected: { label: "ไม่อนุมัติ", cls: "bg-rose-50 text-rose-900 border-rose-300" },
  cancelled: { label: "ยกเลิก", cls: "bg-gray-100 text-gray-700 border-gray-300" },
};

const HOUR_H = 58;

function getMonthParts(dateStr: string) {
  const [y, m] = dateStr.split("-").map(Number);
  return { year: y, monthIndex0: m - 1 };
}

function shiftMonth(year: number, monthIndex0: number, delta: number) {
  const total = year * 12 + monthIndex0 + delta;
  return { year: Math.floor(total / 12), monthIndex0: ((total % 12) + 12) % 12 };
}

function cardStyle(b: AdminCalendarBooking) {
  const color = getRoomColor(b.room_id);
  const isPending = b.status === "pending";
  const isInactive = !BLOCKING_STATUSES.has(b.status);
  return {
    isPending,
    isInactive,
    style: {
      backgroundColor: isInactive ? "#f4f4f5" : color.tint,
      borderLeftColor: isInactive ? "#a1a1aa" : color.border,
      borderColor: isPending ? color.border : isInactive ? "#d4d4d8" : `${color.border}40`,
      color: isInactive ? "#52525b" : color.text,
    } as React.CSSProperties,
  };
}

export function AdminCalendarPanel({
  bookings,
  isLoading,
  loadError,
  onRetry,
  anchorDate,
  viewMode,
  onAnchorChange,
  onViewModeChange,
  canManage,
  isProcessingAction,
  onApprove,
  onReject,
  onCancel,
  onOpenFullDetails,
  canEdit,
  onEdit,
  hasParentModal = false,
}: AdminCalendarPanelProps) {
  const todayStr = getBangkokTodayStr();
  const [selected, setSelected] = useState<AdminCalendarBooking | null>(null);
  const [dayListDate, setDayListDate] = useState<string | null>(null);

  // Sync selected modal when parent reloads bookings after approve/reject
  useEffect(() => {
    if (!selected) return;
    const fresh = bookings.find((b) => b.id === selected.id);
    if (fresh) setSelected(fresh);
    else setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || hasParentModal) return;
      if (selected) setSelected(null);
      else if (dayListDate) setDayListDate(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selected, dayListDate, hasParentModal]);

  const weekDates = useMemo(() => getWeekDateStrs(anchorDate), [anchorDate]);
  const anchorMonth = useMemo(() => getMonthParts(anchorDate), [anchorDate]);
  const monthCells = useMemo(
    () => getMonthGridDateStrs(anchorMonth.year, anchorMonth.monthIndex0),
    [anchorMonth.year, anchorMonth.monthIndex0]
  );

  const visibleDates = useMemo(
    () => (viewMode === "day" ? [anchorDate] : weekDates),
    [viewMode, anchorDate, weekDates]
  );
  const { startHour, endHour } = useMemo(
    () => computeVisibleHourRange(bookings, visibleDates),
    [bookings, visibleDates]
  );
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );
  const gridStartMin = startHour * 60;
  const topPx = (min: number) => ((min - gridStartMin) / 60) * HOUR_H;
  const heightPx = (s: number, e: number) => Math.max(((e - s) / 60) * HOUR_H, 38);

  const headerTitle =
    viewMode === "day"
      ? formatThaiShortHeader(anchorDate)
      : viewMode === "week"
      ? formatThaiWeekRange(weekDates)
      : formatMonthYearTitle(anchorMonth.year, anchorMonth.monthIndex0);

  const handlePrev = () => {
    if (viewMode === "day") onAnchorChange(addDaysToDateStr(anchorDate, -1));
    else if (viewMode === "week") onAnchorChange(addDaysToDateStr(anchorDate, -7));
    else {
      const p = shiftMonth(anchorMonth.year, anchorMonth.monthIndex0, -1);
      onAnchorChange(`${p.year}-${String(p.monthIndex0 + 1).padStart(2, "0")}-01`);
    }
  };

  const handleNext = () => {
    if (viewMode === "day") onAnchorChange(addDaysToDateStr(anchorDate, 1));
    else if (viewMode === "week") onAnchorChange(addDaysToDateStr(anchorDate, 7));
    else {
      const n = shiftMonth(anchorMonth.year, anchorMonth.monthIndex0, 1);
      onAnchorChange(`${n.year}-${String(n.monthIndex0 + 1).padStart(2, "0")}-01`);
    }
  };

  const renderTimeColumns = (dates: string[]) => (
    <div className="overflow-x-auto">
      <div className={dates.length > 1 ? "min-w-[720px]" : "min-w-0"}>
        <div
          className="border-b border-[#e4e2ea] bg-[#faf9fd]"
          style={{ display: "grid", gridTemplateColumns: `56px repeat(${dates.length}, minmax(0, 1fr))` }}
        >
          <div className="border-r border-[#e4e2ea] p-2 text-[10px] font-bold text-[#71717a] flex items-end justify-center">
            เวลา
          </div>
          {dates.map((d) => {
            const isToday = d === todayStr;
            const dow = getDayOfWeekIndex(d);
            const dayNum = Number(d.slice(8, 10));
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  onAnchorChange(d);
                  if (dates.length > 1) onViewModeChange("day");
                }}
                className={`border-r last:border-r-0 border-[#e4e2ea] py-2 px-1 flex flex-col items-center gap-0.5 hover:bg-[#f5f0fa] transition-colors cursor-pointer ${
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
                <span className="text-[10px] text-[#71717a] leading-none">
                  {THAI_MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: `56px repeat(${dates.length}, minmax(0, 1fr))` }}>
          <div className="relative border-r border-[#e4e2ea] bg-white select-none" style={{ height: hours.length * HOUR_H }}>
            {hours.map((h, idx) => (
              <div
                key={h}
                className="absolute left-0 right-0 pr-1.5 text-right text-[11px] font-semibold text-[#71717a] tabular-nums"
                style={{ top: idx === 0 ? 2 : idx * HOUR_H - 8 }}
              >
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {dates.map((d) => {
            const dayBookings = getEventsOverlappingDate(bookings, d)
              .map((b) => ({ b: b as AdminCalendarBooking, clip: clipEventToDateMinutes(b, d)! }))
              .filter((x) => x.clip);
            const layout = layoutOverlappingEvents(
              dayBookings.map((x) => ({ id: x.b.id, startMin: x.clip.startMin, endMin: x.clip.endMin }))
            );
            const bandTop = Math.max(0, topPx(510));
            const bandBot = Math.min(hours.length * HOUR_H, topPx(990));

            return (
              <div
                key={d}
                className="relative border-r last:border-r-0 border-[#e4e2ea] bg-[#f4f3f8]"
                style={{ height: hours.length * HOUR_H }}
              >
                {bandBot > bandTop && (
                  <div
                    className="absolute left-0 right-0 bg-white pointer-events-none"
                    style={{ top: bandTop, height: bandBot - bandTop }}
                  />
                )}
                {hours.map((h, idx) => (
                  <div
                    key={h}
                    className="absolute left-0 right-0 border-b border-[#e4e2ea]/80 pointer-events-none"
                    style={{ top: idx * HOUR_H, height: HOUR_H }}
                  />
                ))}
                {dayBookings.map(({ b, clip }) => {
                  const slot = layout[b.id] ?? { col: 0, totalCols: 1 };
                  const { isPending, isInactive, style } = cardStyle(b);
                  const w = 100 / slot.totalCols;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelected(b)}
                      style={{
                        ...style,
                        top: topPx(clip.startMin) + 1,
                        height: heightPx(clip.startMin, clip.endMin) - 2,
                        left: `calc(${slot.col * w}% + 2px)`,
                        width: `calc(${w}% - 4px)`,
                      }}
                      className={`absolute z-10 rounded-lg border border-l-[4px] px-1.5 py-1 text-left overflow-hidden hover:brightness-95 transition-all cursor-pointer ${
                        isPending ? "border-dashed" : ""
                      } ${isInactive ? "opacity-70" : ""}`}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-bold tabular-nums leading-tight truncate">
                        {isPending && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />}
                        <span>[{getRoomShortLabel(b.room_id)}]</span>
                        <span>{minutesToHHmm(clip.startMin)}–{minutesToHHmm(clip.endMin)}</span>
                      </div>
                      <div className="text-[11px] font-bold truncate leading-snug">{b.activity_name}</div>
                      <div className="text-[10px] truncate opacity-85">
                        {b.coordinator_name}
                        {b.organization_name ? ` · ${b.organization_name}` : ""}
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
  );

  const dayListItems = dayListDate
    ? (getEventsOverlappingDate(bookings, dayListDate) as AdminCalendarBooking[])
    : [];

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="bg-white/90 rounded-2xl border border-[#e4e2ea] px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onAnchorChange(todayStr)}
            className="px-3.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#18181b] touch-target cursor-pointer"
          >
            วันนี้
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="ช่วงก่อนหน้า"
              className="w-11 h-11 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="ช่วงถัดไป"
              className="w-11 h-11 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <span className="text-sm sm:text-base font-extrabold text-[#18181b] tabular-nums px-1">
            {headerTitle}
          </span>
          {isLoading && <Loader2 className="w-4 h-4 animate-spin text-[#582c83]" aria-label="กำลังโหลด" />}
        </div>

        <div className="inline-flex items-center gap-0.5 bg-[#f5f0fa] p-1 rounded-xl border border-[#e4e2ea]">
          {(
            [
              { id: "day", label: "วัน" },
              { id: "week", label: "สัปดาห์" },
              { id: "month", label: "เดือน" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onViewModeChange(m.id)}
              aria-pressed={viewMode === m.id}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold touch-target cursor-pointer transition-colors ${
                viewMode === m.id ? "bg-[#582c83] text-white shadow-xs" : "text-[#582c83] hover:bg-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar Body */}
      {loadError ? (
        <div role="alert" className="bg-rose-50 rounded-2xl border border-rose-200 p-8 text-center space-y-3">
          <p className="text-sm text-rose-800 font-semibold">โหลดปฏิทินผู้ดูแลไม่สำเร็จ</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-100 text-xs font-bold text-rose-800 touch-target cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            ลองใหม่
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#e4e2ea] overflow-hidden">
          {viewMode === "month" ? (
            <>
              <div className="grid grid-cols-7 border-b border-[#e4e2ea] text-center text-xs font-bold text-[#52525b] bg-[#faf9fd]">
                {THAI_DAY_SHORT.map((d, i) => (
                  <div key={d} className={`py-2.5 ${i === 0 ? "text-rose-600" : ""}`}>
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-[#e4e2ea]">
                {monthCells.map((cell) => {
                  const dayItems = getEventsOverlappingDate(bookings, cell.dateStr) as AdminCalendarBooking[];
                  const isToday = cell.dateStr === todayStr;
                  return (
                    <div
                      key={cell.dateStr}
                      onClick={() => {
                        if (dayItems.length > 0) setDayListDate(cell.dateStr);
                      }}
                      className={`min-h-[68px] sm:min-h-[120px] p-1 sm:p-1.5 flex flex-col gap-1 ${
                        cell.inMonth ? "bg-white" : "bg-[#fafafa] text-[#a1a1aa]"
                      } ${isToday ? "ring-1 ring-inset ring-[#582c83]/35 bg-purple-50/40" : ""} ${
                        dayItems.length > 0 ? "cursor-pointer hover:bg-[#faf8fd]" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-bold tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${
                            isToday ? "bg-[#582c83] text-white" : cell.inMonth ? "text-[#18181b]" : "text-[#a1a1aa]"
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayItems.length > 0 && (
                          <span className="sm:hidden text-[10px] font-bold text-[#582c83] tabular-nums pr-0.5">
                            {dayItems.length}
                          </span>
                        )}
                      </div>

                      <div className="sm:hidden flex flex-wrap gap-1 pt-0.5">
                        {dayItems.slice(0, 4).map((b) => (
                          <span
                            key={b.id}
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: getRoomColor(b.room_id).hex }}
                            aria-hidden="true"
                          />
                        ))}
                      </div>

                      <div className="hidden sm:flex flex-col gap-1 overflow-hidden">
                        {dayItems.slice(0, 2).map((b) => {
                          const { isPending, isInactive, style } = cardStyle(b);
                          const clip = clipEventToDateMinutes(b, cell.dateStr);
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected(b);
                              }}
                              style={style}
                              className={`w-full text-left px-1.5 py-1 rounded border border-l-[3px] text-[11px] leading-tight hover:brightness-95 cursor-pointer ${
                                isPending ? "border-dashed" : ""
                              } ${isInactive ? "opacity-70" : ""}`}
                              title={`${b.activity_name} — ${b.coordinator_name}${b.organization_name ? ` (${b.organization_name})` : ""}`}
                            >
                              <div className="truncate font-bold">
                                {isPending && (
                                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1 align-middle" aria-hidden="true" />
                                )}
                                [{getRoomShortLabel(b.room_id)}] {clip ? `${minutesToHHmm(clip.startMin)} ` : ""}
                                {b.activity_name}
                              </div>
                              <div className="truncate text-[10px] opacity-85">
                                {b.coordinator_name}
                                {b.organization_name ? ` · ${b.organization_name}` : ""}
                              </div>
                            </button>
                          );
                        })}
                        {dayItems.length > 2 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDayListDate(cell.dateStr);
                            }}
                            className="text-left text-[11px] font-bold text-[#582c83] px-1 hover:underline cursor-pointer"
                          >
                            + อีก {dayItems.length - 2} รายการ
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : viewMode === "week" ? (
            renderTimeColumns(weekDates)
          ) : (
            renderTimeColumns([anchorDate])
          )}
        </div>
      )}

      {/* Day List Modal (Month overflow / mobile tap) */}
      {dayListDate && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDayListDate(null)}
        >
          <div
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden border border-[#e4e2ea]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#e4e2ea] bg-[#faf9fd] flex items-center justify-between">
              <h3 className="font-extrabold text-sm sm:text-base text-[#18181b]">
                {formatThaiFullDateWithWeekday(dayListDate)} ({dayListItems.length})
              </h3>
              <button
                type="button"
                onClick={() => setDayListDate(null)}
                aria-label="ปิด"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
              {dayListItems.map((b) => {
                const { isPending, isInactive, style } = cardStyle(b);
                const clip = clipEventToDateMinutes(b, dayListDate);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelected(b)}
                    style={style}
                    className={`w-full text-left rounded-xl border border-l-[4px] p-3 hover:brightness-95 cursor-pointer space-y-0.5 ${
                      isPending ? "border-dashed" : ""
                    } ${isInactive ? "opacity-75" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span>[{getRoomShortLabel(b.room_id)}] {STATUS_BADGE[b.status].label}</span>
                      <span className="tabular-nums">
                        {clip ? `${minutesToHHmm(clip.startMin)}–${minutesToHHmm(clip.endMin)}` : ""}
                      </span>
                    </div>
                    <div className="text-sm font-bold">{b.activity_name}</div>
                    <div className="text-xs opacity-90">
                      {b.coordinator_name}
                      {b.organization_name ? ` · ${b.organization_name}` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Admin Action Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-cal-modal-title"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.2)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-4 border-b border-[#e4e2ea] bg-[#faf9fd] flex items-center justify-between"
              style={{ borderTop: `4px solid ${getRoomColor(selected.room_id).hex}` }}
            >
              <div>
                <h3 id="admin-cal-modal-title" className="font-extrabold text-base text-[#18181b]">
                  {selected.activity_name}
                </h3>
                <p className="text-xs font-mono font-bold text-[#582c83]">
                  {baseBookingCode(selected.booking_code)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="ปิดรายละเอียด"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:bg-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_BADGE[selected.status].cls}`}>
                  {STATUS_BADGE[selected.status].label}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#18181b]">
                  <MapPin className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                  {getRoomName(selected.room_id)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-[#52525b] font-medium tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#582c83] shrink-0" aria-hidden="true" />
                <span>
                  {formatThaiEpochDate(selected.starts_at, false)}
                  {(selected.days_total ?? 1) > 1 ? ` (วันที่ ${selected.day_index}/${selected.days_total})` : ""} ·{" "}
                  {formatThaiEpochTime(selected.starts_at)} – {formatThaiEpochTime(selected.ends_at)}
                </span>
              </div>

              <div className="rounded-xl bg-[#faf9fd] border border-[#e4e2ea] p-3.5 space-y-1.5 text-xs">
                <p className="font-bold text-[#18181b] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#582c83] shrink-0" aria-hidden="true" />
                  ผู้ประสานงาน: {selected.coordinator_name}
                  <span className="text-[#71717a] font-medium">
                    ({(selected.attendees_count || 0) + (selected.staff_count || 0)} คน)
                  </span>
                </p>
                {selected.coordinator_phone && (
                  <a
                    href={`tel:${selected.coordinator_phone}`}
                    className="inline-flex items-center gap-1.5 font-bold text-[#582c83] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {selected.coordinator_phone}
                  </a>
                )}
                {(selected.organization_name || selected.project_name) && (
                  <p className="text-[#52525b] flex items-start gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#582c83] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {selected.organization_name && <span>หน่วยงาน: <strong className="text-[#18181b]">{selected.organization_name}</strong></span>}
                      {selected.organization_name && selected.project_name && " · "}
                      {selected.project_name && <span>โครงการ: {selected.project_name}</span>}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="px-5 py-4 bg-[#faf9fd] border-t border-[#e4e2ea] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={() => onOpenFullDetails(selected)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#18181b] touch-target cursor-pointer disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                ดูรายละเอียดเต็ม
              </button>

              <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                {canEdit(selected) && (
                  <button
                    type="button"
                    disabled={isProcessingAction}
                    onClick={() => {
                      setSelected(null);
                      onEdit(selected);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold touch-target cursor-pointer disabled:opacity-50"
                  >
                    แก้ไขข้อมูล
                  </button>
                )}
                {canManage && (selected.status === "pending" || selected.status === "approved") && (
                  <button
                    type="button"
                    disabled={isProcessingAction}
                    onClick={() => onCancel(selected)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold touch-target cursor-pointer disabled:opacity-50"
                  >
                    ยกเลิกการจอง
                  </button>
                )}
                {!canManage ? (
                  <span className="text-xs font-semibold text-gray-500 bg-gray-100 border border-gray-200 px-3 py-2 rounded-xl">
                    สิทธิ์ดูข้อมูลอย่างเดียว
                  </span>
                ) : selected.status === "pending" ? (
                  <>
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={() => onReject(selected)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold touch-target cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      ไม่อนุมัติ
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={() => onApprove(selected)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold touch-target cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle className="w-4 h-4" aria-hidden="true" />
                      อนุมัติ
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
