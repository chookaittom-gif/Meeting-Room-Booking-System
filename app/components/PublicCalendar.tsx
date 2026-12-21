"use client";

import React, { useState, useEffect, useRef, useId, useMemo } from "react";
import Link from "next/link";
import { PublicCalendarEvent, BookingStatus, baseBookingCode, getRoomShortLabel } from "@/lib/types";
import { Pagination } from "@/app/components/Pagination";
import { getRoomColor, BLOCKING_STATUSES, getBangkokTodayStr } from "@/lib/calendar-rooms";
import { Calendar as CalendarIcon, List, Filter, ChevronLeft, ChevronRight, X, Clock, MapPin, Tag, Loader2, Maximize2 } from "lucide-react";

const STATUS_CONFIG: Record<BookingStatus, { label: string; bg: string; text: string; border: string; dot: string }> = {
  pending: { label: "รอการอนุมัติ", bg: "bg-amber-50", text: "text-amber-900", border: "border-amber-300", dot: "bg-amber-500" },
  approved: { label: "อนุมัติแล้ว", bg: "bg-emerald-50", text: "text-emerald-900", border: "border-emerald-300", dot: "bg-emerald-500" },
  rejected: { label: "ไม่อนุมัติ", bg: "bg-rose-50", text: "text-rose-900", border: "border-rose-300", dot: "bg-rose-500" },
  cancelled: { label: "ยกเลิก", bg: "bg-gray-100", text: "text-gray-700", border: "border-gray-300", dot: "bg-gray-400" },
};

const ROOM_FILTER_OPTIONS = [
  { id: "all", label: "ทั้งหมด" },
  { id: "floor7", label: "อาคารประถมศึกษา ชั้น 7" },
  { id: "floor2", label: "อาคารอาหารนานาชาติ ชั้น 2" },
  { id: "owlActivity", label: "ห้องกิจกรรม OWL ลานทางเชื่อม" },
  { id: "hybridLearning", label: "Hybrid Learning Room" },
  { id: "aviation4", label: "อาคารการบริการการบิน ชั้น 4" },
  { id: "teak", label: "ห้องไม้สัก" },
] as const;

const STATUS_FILTER_OPTIONS = [
  { id: "active", label: "อนุมัติ / รออนุมัติ", active: "bg-[#582c83]", dot: "" },
  { id: "all", label: "ทุกสถานะ", active: "", dot: "" },
  { id: "pending", label: "รอการอนุมัติ", active: "bg-amber-500", dot: "bg-amber-500" },
  { id: "approved", label: "อนุมัติแล้ว", active: "bg-emerald-600", dot: "bg-emerald-500" },
  { id: "rejected", label: "ไม่อนุมัติ", active: "bg-rose-600", dot: "bg-rose-500" },
  { id: "cancelled", label: "ยกเลิก", active: "bg-gray-500", dot: "bg-gray-400" },
] as const;

function formatThaiDate(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const bangkok = new Date(d.getTime() + 7 * 3600 * 1000);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const day = bangkok.getUTCDate();
  const month = months[bangkok.getUTCMonth()];
  const year = bangkok.getUTCFullYear() + 543;
  return `${day} ${month} ${year}`;
}

function formatThaiTime(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const bangkok = new Date(d.getTime() + 7 * 3600 * 1000);
  const h = String(bangkok.getUTCHours()).padStart(2, "0");
  const m = String(bangkok.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m} น.`;
}

export function PublicCalendar() {
  const roomSelectId = useId();
  const statusSelectId = useId();
  const [events, setEvents] = useState<PublicCalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"month" | "list">("month");
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [selectedEvent, setSelectedEvent] = useState<PublicCalendarEvent | null>(null);
  const [dayModalData, setDayModalData] = useState<{ dateStr: string; events: PublicCalendarEvent[] } | null>(null);

  const displayedEvents = useMemo(() => {
    if (statusFilter === "active") {
      return events.filter((ev) => BLOCKING_STATUSES.has(ev.status));
    }
    return events;
  }, [events, statusFilter]);

  // Pagination states for List view (mobile: 5, desktop: 10 items per page)
  const [isMobile, setIsMobile] = useState(false);
  const pageSize = isMobile ? 5 : 10;
  const [currentPage, setCurrentPage] = useState(1);
  const listTopRef = useRef<HTMLDivElement>(null);
  const totalItems = displayedEvents.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  const safeCurrentPage = Math.min(Math.max(currentPage, 1), Math.max(totalPages, 1));
  const paginatedEvents = displayedEvents.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Current calendar month view state (Bangkok time)
  const [currentDate, setCurrentDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // The month on screen drives both views; the server returns only that month.
  const monthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}`;
  const latestRequest = useRef(0);

  const fetchEvents = async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ month: monthKey });
      if (roomFilter !== "all") params.append("room_id", roomFilter);
      if (statusFilter !== "all" && statusFilter !== "active") params.append("status", statusFilter);

      const res = await fetch(`/api/calendar?${params.toString()}`);
      const data = (await res.json()) as any;
      if (requestId === latestRequest.current) {
        // On failure clear the list: the previous month's events must not show under the new month
        setEvents(data.success ? data.events || [] : []);
      }
    } catch (err) {
      console.error("Failed to load events", err);
      if (requestId === latestRequest.current) setEvents([]);
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    fetchEvents();
  }, [roomFilter, statusFilter, monthKey]);

  useEffect(() => {
    setCurrentPage(1);
  }, [isMobile]);

  // Calendar calculations
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const thaiMonths = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
  ];
  const thaiMonthName = `${thaiMonths[month]} ${year + 543}`;

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
  const goToday = () => {
    const [ty, tm] = getBangkokTodayStr().split("-").map(Number);
    setCurrentDate(new Date(ty, tm - 1, 1));
  };

  // Filter events for month cells
  const getEventsForDay = (dayNum: number) => {
    return displayedEvents.filter((ev) => {
      const d = new Date(ev.starts_at * 1000);
      const bangkok = new Date(d.getTime() + 7 * 3600 * 1000);
      return (
        bangkok.getUTCFullYear() === year &&
        bangkok.getUTCMonth() === month &&
        bangkok.getUTCDate() === dayNum
      );
    });
  };

  // Shared by both views: the month decides what is loaded
  const monthNav = (
    <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#e4e2ea] bg-[#faf9fd]">
      <h3 className="font-extrabold text-base sm:text-lg text-[#18181b]">
        {thaiMonthName}
      </h3>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={goToday}
          className="px-3 py-2 rounded-lg border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#18181b] transition-colors touch-target"
        >
          วันนี้
        </button>
        <button
          onClick={prevMonth}
          aria-label="เดือนก่อนหน้า"
          className="p-2 rounded-lg border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] transition-colors touch-target"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          onClick={nextMonth}
          aria-label="เดือนถัดไป"
          className="p-2 rounded-lg border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-[#18181b] transition-colors touch-target"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="w-full space-y-6">
      {/* Header Controls */}
      <div className="card p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#18181b] flex items-center gap-2.5 tracking-tight overflow-wrap-break-word min-w-0">
              <CalendarIcon className="w-5 h-5 text-[#582c83] shrink-0" aria-hidden="true" />
              ตารางการใช้ห้องประชุม
            </h2>
            <p className="text-xs sm:text-sm text-[#52525b] mt-1 font-medium">
              ตรวจสอบช่วงเวลาว่างและการจัดกิจกรรม (ไม่แสดงข้อมูลส่วนบุคคลของผู้ประสานงาน)
            </p>
          </div>

          {/* View Mode Toggle + Fullscreen Shortcut */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <Link
              href="/calendar"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold transition-colors touch-target whitespace-nowrap shadow-xs"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              เปิดปฏิทินเต็มจอ
            </Link>
            <div className="flex items-center gap-1 bg-[#f5f0fa] p-1 rounded-xl border border-[#e4e2ea]">
              <button
                onClick={() => setViewMode("month")}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors touch-target ${
                  viewMode === "month"
                    ? "bg-[#582c83] text-white shadow-sm"
                    : "text-[#582c83] hover:bg-white"
                }`}
              >
                <CalendarIcon className="w-4 h-4" aria-hidden="true" />
                ปฏิทินรายเดือน
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors touch-target ${
                  viewMode === "list"
                    ? "bg-[#582c83] text-white shadow-sm"
                    : "text-[#582c83] hover:bg-white"
                }`}
              >
                <List className="w-4 h-4" aria-hidden="true" />
                รายการจอง
              </button>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="pt-4 border-t border-[#e4e2ea] text-xs">
          {/* Mobile (< 640px): native select dropdowns */}
          <div className="grid grid-cols-1 gap-3 sm:hidden">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={roomSelectId}
                className="font-bold text-[#18181b] flex items-center gap-1"
              >
                <Filter className="w-3.5 h-3.5 text-[#582c83] shrink-0" aria-hidden="true" />
                กรองตามห้อง:
              </label>
              <select
                id={roomSelectId}
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-[#e4e2ea] bg-white text-xs font-semibold text-[#18181b] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
              >
                {ROOM_FILTER_OPTIONS.map((rf) => (
                  <option key={rf.id} value={rf.id}>
                    {rf.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={statusSelectId}
                className="block font-bold text-[#18181b]"
              >
                สถานะ:
              </label>
              <select
                id={statusSelectId}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-[#e4e2ea] bg-white text-xs font-semibold text-[#18181b] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
              >
                {STATUS_FILTER_OPTIONS.map((sf) => (
                  <option key={sf.id} value={sf.id}>
                    {sf.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tablet / Desktop (>= 640px): filter chips */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#18181b] flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
              กรองตามห้อง:
            </span>
            {ROOM_FILTER_OPTIONS.map((rf) => (
              <button
                key={rf.id}
                onClick={() => setRoomFilter(rf.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors touch-target ${
                  roomFilter === rf.id
                    ? "bg-[#582c83] text-white"
                    : "bg-[#f5f0fa] text-[#52525b] hover:bg-[#ede6f5]"
                }`}
              >
                {rf.label}
              </button>
            ))}

            <span className="font-bold text-[#18181b] ml-2">สถานะ:</span>
            {STATUS_FILTER_OPTIONS.map((sf) => (
              <button
                key={sf.id}
                onClick={() => setStatusFilter(sf.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors touch-target ${
                  statusFilter === sf.id
                    ? sf.id === "all" || sf.id === "active"
                      ? "bg-[#582c83] text-white"
                      : `${sf.active} text-white shadow-xs`
                    : "bg-[#f5f0fa] text-[#52525b] hover:bg-[#ede6f5]"
                }`}
              >
                {sf.dot && <span className={`w-2 h-2 rounded-full shrink-0 ${statusFilter === sf.id ? "bg-white" : sf.dot}`} aria-hidden="true" />}
                {sf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-12 card">
          <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" aria-hidden="true" />
          <p className="text-sm text-[#52525b] mt-3 font-semibold">กำลังโหลดข้อมูลปฏิทิน...</p>
        </div>
      ) : viewMode === "month" ? (
        /* =================== MONTH VIEW =================== */
        <div className="card overflow-hidden">
          {monthNav}

          {/* Days of week header */}
          <div className="grid grid-cols-7 border-b border-[#e4e2ea] text-center text-xs font-bold text-[#52525b] bg-[#f8f8fc]">
            {["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map((d, i) => (
              <div key={i} className={`py-2.5 ${i === 0 ? "text-rose-600" : ""}`}>
                {d}
              </div>
            ))}
          </div>

          {/* Month Day Grid */}
          <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-[#e4e2ea]">
            {/* Empty offset days */}
            {Array.from({ length: firstDayIndex }).map((_, i) => (
              <div key={`empty-${i}`} className="min-h-[56px] sm:min-h-[110px] bg-[#fafafa] p-0 sm:p-1.5" />
            ))}

            {/* Days in month */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dayEvents = getEventsForDay(dayNum);
              const isToday =
                new Date().getDate() === dayNum &&
                new Date().getMonth() === month &&
                new Date().getFullYear() === year;
              const dayDateStr = `${dayNum} ${thaiMonths[month]} ${year + 543}`;
              const dayBadgeClass = `text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                isToday ? "bg-[#582c83] text-white" : "text-[#18181b]"
              }`;

              return (
                <div
                  key={`day-${dayNum}`}
                  className={`min-h-[56px] sm:min-h-[110px] p-0 sm:p-1.5 flex flex-col transition-colors hover:bg-[#faf8fd] ${
                    isToday ? "bg-purple-50/60 ring-1 ring-inset ring-[#582c83]/25" : ""
                  }`}
                >
                  {/* Mobile (< 640px): compact dots + count, tap to open day modal */}
                  <div className="sm:hidden flex-1 flex">
                    {dayEvents.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setDayModalData({ dateStr: dayDateStr, events: dayEvents })}
                        aria-label={`วันที่ ${dayNum} มี ${dayEvents.length} รายการ`}
                        className="w-full flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-md active:bg-[#f5f0fa]"
                      >
                        <span className={dayBadgeClass}>{dayNum}</span>
                        <span className="flex items-center justify-center gap-0.5" aria-hidden="true">
                          {dayEvents.slice(0, 3).map((ev) => (
                            <span
                              key={ev.id}
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: getRoomColor(ev.room_id).hex }}
                            />
                          ))}
                        </span>
                        <span className="text-[10px] font-bold text-[#582c83] leading-none">
                          {dayEvents.length}
                        </span>
                      </button>
                    ) : (
                      <div className="w-full flex-1 min-h-[44px] flex items-center justify-center">
                        <span className={dayBadgeClass}>{dayNum}</span>
                      </div>
                    )}
                  </div>

                  {/* Desktop (>= 640px): full day cell with event badges */}
                  <div className="hidden sm:flex sm:flex-col sm:flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <span className={dayBadgeClass}>{dayNum}</span>
                    </div>

                    {/* Day Events Badges */}
                    <div className="space-y-1 flex-1 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const roomColor = getRoomColor(ev.room_id);
                        const isPending = ev.status === "pending";
                        const isInactive = !BLOCKING_STATUSES.has(ev.status);
                        return (
                          <button
                            key={ev.id}
                            onClick={() => setSelectedEvent(ev)}
                            style={{
                              backgroundColor: isInactive ? "#f4f4f5" : roomColor.tint,
                              borderColor: isPending ? roomColor.border : isInactive ? "#d4d4d8" : `${roomColor.border}40`,
                              borderLeftColor: isInactive ? "#a1a1aa" : roomColor.border,
                              color: isInactive ? "#52525b" : roomColor.text,
                            }}
                            className={`w-full text-left p-1 rounded-md border border-l-[3px] text-xs leading-tight block truncate font-medium transition-opacity hover:opacity-80 active:scale-95 ${
                              isPending ? "border-dashed" : ""
                            }`}
                            title={`${ev.room_name} (${formatThaiTime(ev.starts_at)} - ${formatThaiTime(ev.ends_at)}): ${ev.activity_name}`}
                          >
                            {isPending && (
                              <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1 align-middle" aria-hidden="true" />
                            )}
                            <span className="font-bold">[{getRoomShortLabel(ev.room_id)}]</span>{" "}
                            {formatThaiTime(ev.starts_at)} {ev.activity_name}
                          </button>
                        );
                      })}

                      {dayEvents.length > 2 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDayModalData({
                              dateStr: dayDateStr,
                              events: dayEvents,
                            });
                          }}
                          className="w-full text-left px-1.5 py-0.5 rounded text-xs font-bold text-[#582c83] bg-[#f5f0fa] hover:bg-[#ede6f5] border border-[#582c83]/20 transition-colors block truncate"
                          title={`ดูรายการทั้งหมดของวันที่ ${dayNum} (${dayEvents.length} รายการ)`}
                        >
                          + อีก {dayEvents.length - 2} รายการ
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* =================== LIST VIEW =================== */
        <div ref={listTopRef} className="card overflow-hidden">
          {monthNav}
          {displayedEvents.length === 0 ? (
            <div className="p-12 text-center text-[#52525b] text-sm font-medium">
              ไม่พบรายการจองในเดือนนี้ตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#e4e2ea]">
                {paginatedEvents.map((ev) => {
                  const cfg = STATUS_CONFIG[ev.status];
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEvent(ev)}
                      className="p-4 sm:p-5 hover:bg-[#faf8fd] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                            {cfg.label}
                          </span>
                          <span className="text-xs font-bold text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-2.5 py-0.5 rounded-md">
                            {ev.room_name}
                          </span>
                          <span className="text-xs font-mono text-[#52525b]">{baseBookingCode(ev.booking_code)}</span>
                        </div>
                        <h4 className="font-bold text-base text-[#18181b] overflow-wrap-break-word">{ev.activity_name}</h4>
                        <p className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                          <Clock className="w-3.5 h-3.5 text-[#582c83] shrink-0" aria-hidden="true" />
                          {formatThaiDate(ev.starts_at)} · {formatThaiTime(ev.starts_at)} – {formatThaiTime(ev.ends_at)}
                        </p>
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(ev);
                        }}
                        className="inline-flex items-center justify-center px-4 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#18181b] touch-target shrink-0 transition-colors"
                      >
                        ดูรายละเอียด
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              <div className="p-4 bg-[#faf8fd] border-t border-[#e4e2ea]">
                <Pagination
                  currentPage={safeCurrentPage}
                  totalItems={totalItems}
                  pageSize={pageSize}
                  onPageChange={handlePageChange}
                  className="border-t-0 pt-0"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* =================== DAY EVENTS LIST MODAL =================== */}
      {dayModalData && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="day-modal-title"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.15)] overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-5 border-b border-[#e4e2ea] flex items-center justify-between bg-[#faf8fd] shrink-0">
              <div>
                <h3 id="day-modal-title" className="font-extrabold text-base text-[#18181b]">
                  รายการจองวันที่ {dayModalData.dateStr}
                </h3>
                <p className="text-xs text-[#52525b] mt-0.5 font-medium">
                  ทั้งหมด {dayModalData.events.length} รายการ
                </p>
              </div>
              <button
                onClick={() => setDayModalData(null)}
                aria-label="ปิด"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-white touch-target transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1 divide-y divide-[#f0edf5]">
              {dayModalData.events.map((ev) => {
                const cfg = STATUS_CONFIG[ev.status];
                return (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="pt-2.5 first:pt-0 p-3 rounded-xl hover:bg-[#faf8fd] border border-transparent hover:border-[#e4e2ea] transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                          {cfg.label}
                        </span>
                        <span className="text-xs font-bold text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-2 py-0.5 rounded-md">
                          {ev.room_name}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-[#52525b]">{baseBookingCode(ev.booking_code)}</span>
                    </div>

                    <h4 className="font-bold text-sm text-[#18181b]">{ev.activity_name}</h4>

                    <div className="flex items-center justify-between pt-0.5">
                      <p className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                        <Clock className="w-3.5 h-3.5 text-[#582c83] shrink-0" aria-hidden="true" />
                        {formatThaiTime(ev.starts_at)} – {formatThaiTime(ev.ends_at)}
                      </p>
                      <span className="text-xs font-bold text-[#582c83] hover:underline">
                        ดูรายละเอียด &rarr;
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-4 bg-[#f8f8fc] border-t border-[#e4e2ea] flex justify-end shrink-0">
              <button
                onClick={() => setDayModalData(null)}
                className="px-5 py-2 rounded-xl bg-white border border-[#e4e2ea] hover:bg-[#f5f0fa] font-bold text-xs text-[#18181b] touch-target transition-colors"
              >
                ปิด
              </button>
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
          aria-labelledby="modal-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.15)] overflow-hidden">
            <div className="p-5 border-b border-[#e4e2ea] flex items-center justify-between bg-[#faf8fd]">
              <h3 id="modal-title" className="font-extrabold text-base text-[#18181b]">รายละเอียดการจองห้องประชุม</h3>
              <button
                onClick={() => setSelectedEvent(null)}
                aria-label="ปิด"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-white touch-target transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#52525b] font-medium">รหัสอ้างอิง:</span>
                <span className="font-mono font-bold text-sm text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-3 py-1 rounded-lg">
                  {baseBookingCode(selectedEvent.booking_code)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-[#52525b] font-medium">ชื่อกิจกรรม:</span>
                <h4 className="font-bold text-base text-[#18181b]">{selectedEvent.activity_name}</h4>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#e4e2ea]">
                <div className="space-y-1">
                  <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                    สถานที่
                  </span>
                  <p className="font-bold text-xs text-[#18181b]">{selectedEvent.room_name}</p>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                    <Tag className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                    สถานะ
                  </span>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      STATUS_CONFIG[selectedEvent.status].bg
                    } ${STATUS_CONFIG[selectedEvent.status].text} ${
                      STATUS_CONFIG[selectedEvent.status].border
                    }`}
                  >
                    {STATUS_CONFIG[selectedEvent.status].label}
                  </span>
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-[#e4e2ea]">
                <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                  วันและเวลา
                </span>
                <p className="font-bold text-xs text-[#18181b]">
                  วันที่ {formatThaiDate(selectedEvent.starts_at)}
                  {(selectedEvent.days_total ?? 1) > 1 ? ` (วันที่ ${selectedEvent.day_index}/${selectedEvent.days_total})` : ""}
                </p>
                <p className="text-xs text-[#52525b] font-medium">
                  เวลา {formatThaiTime(selectedEvent.starts_at)} – {formatThaiTime(selectedEvent.ends_at)}
                </p>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-700 leading-relaxed">
                ข้อมูลผู้ประสานงานและรายละเอียดอาหารจะไม่แสดงในปฏิทินสาธารณะตามระเบียบรักษาความปลอดภัยข้อมูลส่วนบุคคล
              </div>
            </div>

            <div className="p-4 bg-[#f8f8fc] border-t border-[#e4e2ea] flex justify-end">
              <button
                onClick={() => setSelectedEvent(null)}
                className="px-5 py-2 rounded-xl bg-white border border-[#e4e2ea] hover:bg-[#f5f0fa] font-bold text-xs text-[#18181b] touch-target transition-colors"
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
