"use client";

import React, { useState, useEffect, useRef } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatThaiDateString } from "@/lib/date-utils";

interface ThaiDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (val: string) => void;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD, last selectable day (still capped by maxDaysAhead)
  maxDaysAhead?: number; // default: 30
  placeholder?: string;
}

const THAI_WEEKDAY_NAMES = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

const THAI_MONTH_NAMES = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

const THAI_DAY_HEADERS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatToYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ThaiDatePicker({
  value,
  onChange,
  minDate,
  maxDate,
  maxDaysAhead = 30,
  placeholder = "เลือกวันที่ต้องการจอง",
}: ThaiDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Initialize view month & year based on value or today
  const initialDate = value ? parseLocalDate(value) : new Date();
  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth());

  // Today and min/max constraints
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const min = minDate ? parseLocalDate(minDate) : today;
  min.setHours(0, 0, 0, 0);

  const max = new Date(today);
  max.setDate(max.getDate() + maxDaysAhead);
  max.setHours(23, 59, 59, 999);
  if (maxDate) {
    const cap = parseLocalDate(maxDate);
    cap.setHours(23, 59, 59, 999);
    if (!isNaN(cap.getTime()) && cap < max) max.setTime(cap.getTime());
  }

  // Synchronize view when value changes externally
  useEffect(() => {
    if (value) {
      const d = parseLocalDate(value);
      if (!isNaN(d.getTime())) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [value]);

  // Click outside and Escape listener
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (dateStr: string) => {
    onChange(dateStr);
    setIsOpen(false);
  };

  const openInTopLayer = (el: HTMLDivElement | null) => {
    // Older browsers without the Popover API keep the dropdown under the field
    if (!el?.showPopover || !window.matchMedia("(max-width: 639px)").matches || el.matches("[popover]:popover-open")) return;
    el.setAttribute("popover", "manual");
    el.showPopover();
  };

  // A tap on the dimmed backdrop reports the popover itself as target, outside its box
  const closeOnBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) setIsOpen(false);
  };

  // Calendar math
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const days: { day: number; dateStr: string; disabled: boolean; isSelected: boolean; isToday: boolean }[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const cur = new Date(viewYear, viewMonth, d);
    cur.setHours(0, 0, 0, 0);
    const dateStr = formatToYMD(cur);
    const disabled = cur < min || cur > max;
    const isSelected = value === dateStr;
    const isToday = cur.getTime() === today.getTime();
    days.push({ day: d, dateStr, disabled, isSelected, isToday });
  }

  // Quick action dates
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatToYMD(tomorrow);
  const tomorrowAllowed = tomorrow >= min && tomorrow <= max;

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Trigger Button Box */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full px-4 py-2.5 rounded-xl border text-left bg-white flex items-center justify-between text-sm touch-target transition-colors shadow-2xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#582c83] ${
          isOpen ? "border-[#582c83] ring-2 ring-[#582c83]/20" : "border-[#e6e2ea] hover:border-[#582c83]/50"
        }`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <span className={value ? "font-semibold text-[#1e1e24]" : "text-[#a1a1aa]"}>
          {value ? formatThaiDateString(value) : placeholder}
        </span>
        <Calendar className="w-4 h-4 text-[#582c83] shrink-0" />
      </button>

      {/* Weekday of the chosen date (the date itself is already in the field above) */}
      {value && !isNaN(parseLocalDate(value).getTime()) && (() => {
        const dow = parseLocalDate(value).getDay();
        const weekend = dow === 0 || dow === 6;
        return (
          <p className={`mt-1.5 px-1 text-xs font-semibold ${weekend ? "text-amber-700" : "text-[#595963]"}`}>
            วัน{THAI_WEEKDAY_NAMES[dow]}{weekend ? " (วันหยุดสุดสัปดาห์)" : ""}
          </p>
        );
      })()}

      {/* Calendar popover. Phones: browser top layer, centred. Plain `fixed` would be positioned
          against the card (transform / backdrop-filter ancestors), not the screen. */}
      {isOpen && (
        <div
          ref={openInTopLayer}
          onClick={closeOnBackdrop}
          className="absolute inset-x-0 sm:right-auto top-full mt-2 z-50 sm:w-[340px] [&:popover-open]:fixed [&:popover-open]:inset-0 [&:popover-open]:m-auto [&:popover-open]:h-fit [&:popover-open]:w-[calc(100%-16px)] [&:popover-open]:max-w-[360px] backdrop:bg-black/40 bg-white rounded-2xl border border-[#e6e2ea] shadow-[0_20px_48px_rgba(88,44,131,0.16)] p-3 space-y-2 animate-in fade-in zoom-in-95 duration-150">
          {/* Header Month / Year Navigation */}
          <div className="flex items-center justify-between pb-2 border-b border-[#f0ebf5]">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-11 h-11 rounded-lg flex items-center justify-center text-[#595963] hover:text-[#582c83] hover:bg-[#f5f0fa] active:scale-95 transition-[transform,colors]"
              aria-label="เดือนก่อนหน้า"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="text-sm font-bold text-[#1e1e24]">
              {THAI_MONTH_NAMES[viewMonth]} {viewYear + 543}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-11 h-11 rounded-lg flex items-center justify-center text-[#595963] hover:text-[#582c83] hover:bg-[#f5f0fa] active:scale-95 transition-[transform,colors]"
              aria-label="เดือนถัดไป"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Days of Week Header */}
          <div className="grid grid-cols-7 text-center">
            {THAI_DAY_HEADERS.map((dayName, idx) => (
              <span
                key={dayName}
                className={`text-xs font-bold py-1 ${
                  idx === 0 ? "text-rose-600" : idx === 6 ? "text-amber-700" : "text-[#595963]"
                }`}
              >
                {dayName}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7">
            {/* Empty cells before month day 1 */}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`empty-${i}`} className="h-11" />
            ))}

            {/* Month Day Cells */}
            {days.map((item) => (
              <button
                key={item.dateStr}
                type="button"
                disabled={item.disabled}
                onClick={() => handleSelectDate(item.dateStr)}
                className={`w-full min-w-0 h-11 rounded-xl text-xs font-semibold flex items-center justify-center transition-colors ${
                  item.isSelected
                    ? "bg-[#582c83] text-white shadow-sm ring-2 ring-inset ring-[#582c83]/30"
                    : item.disabled
                    ? "text-gray-300 cursor-not-allowed line-through"
                    : "text-[#1e1e24] hover:bg-[#f5f0fa] hover:text-[#582c83] active:scale-90"
                } ${item.isToday && !item.isSelected ? "border border-[#582c83] text-[#582c83]" : ""}`}
              >
                {item.day}
              </button>
            ))}
          </div>

          {/* Quick Shortcuts: วันนี้ / พรุ่งนี้ */}
          <div className="pt-2 border-t border-[#f0ebf5] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleSelectDate(tomorrowStr)}
              disabled={!tomorrowAllowed}
              className="min-h-[44px] text-xs font-bold text-[#582c83] hover:underline px-2 py-1 rounded-lg hover:bg-[#f5f0fa] disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed disabled:hover:bg-transparent"
            >
              ⚡ พรุ่งนี้ ({formatThaiDateString(tomorrowStr)})
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="min-h-[44px] min-w-[44px] text-xs font-medium text-[#595963] hover:text-[#1e1e24] px-2 py-1"
            >
              ปิด
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
