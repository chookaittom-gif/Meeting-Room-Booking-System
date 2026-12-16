"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Building2, CalendarDays, ChevronDown, Globe } from "lucide-react";

interface BookingTypeDropdownProps {
  variant?: "nav" | "cta";
  roomId?: string;
}

export function BookingTypeDropdown({ variant = "nav", roomId }: BookingTypeDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const buildHref = (type: "internal" | "external") => {
    const params = new URLSearchParams();
    if (roomId) params.set("room", roomId);
    params.set("type", type);
    return `/book?${params.toString()}`;
  };

  return (
    <div ref={containerRef} className={`relative ${variant === "cta" ? "w-full" : "inline-block"}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        className={
          variant === "cta"
            ? "w-full btn-primary touch-target text-sm font-bold shadow-md hover:shadow-lg transition-[transform,box-shadow] justify-between px-5"
            : "inline-flex items-center justify-center gap-1.5 px-3 sm:px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl text-white bg-[#582c83] hover:bg-[#48236b] shadow-[0_2px_8px_rgba(88,44,131,0.22)] hover:shadow-[0_4px_14px_rgba(88,44,131,0.3)] transition-colors touch-target whitespace-nowrap cursor-pointer"
        }
      >
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
          {variant === "cta" ? (
            <span>เริ่มจองห้องประชุมนี้</span>
          ) : (
            <>
              <span className="hidden min-[420px]:inline">จองห้องประชุม</span>
              <span className="hidden min-[375px]:inline min-[420px]:hidden">จองห้อง</span>
              <span className="min-[375px]:hidden">จอง</span>
            </>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="เลือกประเภทผู้ขอใช้สถานที่"
          className={`absolute z-50 mt-2 rounded-2xl bg-white border border-[#e4e2ea] shadow-[0_12px_32px_rgba(24,24,27,0.14)] p-2 space-y-1.5 ${
            variant === "cta"
              ? "left-0 right-0"
              : "right-0 w-72 sm:w-80 max-w-[calc(100vw-2rem)]"
          }`}
        >
          <p className="px-3 pt-1 pb-0.5 text-[11px] font-bold text-[#71717a]">
            เลือกประเภทผู้ขอใช้สถานที่
          </p>

          <Link
            href={buildHref("internal")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-start gap-3 p-3 rounded-xl border border-transparent hover:border-[#582c83]/25 hover:bg-[#faf7fd] focus:outline-none focus:ring-2 focus:ring-[#582c83] transition-colors min-h-[44px]"
          >
            <span className="w-9 h-9 rounded-lg bg-[#f5f0fa] border border-[#582c83]/15 text-[#582c83] flex items-center justify-center shrink-0 mt-0.5">
              <Building2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[#18181b]">
                หน่วยงานภายใน ม.สวนดุสิต
              </span>
              <span className="block text-xs text-[#52525b] mt-0.5 leading-snug">
                บุคลากร @dusit.ac.th • ยกเว้นค่าห้องและเงินประกัน
              </span>
            </span>
          </Link>

          <Link
            href={buildHref("external")}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-start gap-3 p-3 rounded-xl border border-transparent hover:border-[#582c83]/25 hover:bg-[#faf7fd] focus:outline-none focus:ring-2 focus:ring-[#582c83] transition-colors min-h-[44px]"
          >
            <span className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <Globe className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[#18181b]">
                หน่วยงานภายนอก / บุคคลทั่วไป
              </span>
              <span className="block text-xs text-[#52525b] mt-0.5 leading-snug">
                คิดอัตราค่าบริการปกติ • อบรมสัมมนา / จัดเลี้ยง
              </span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
