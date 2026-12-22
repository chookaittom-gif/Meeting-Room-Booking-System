"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { X, MapPin, Tag, Clock, Loader2, ExternalLink } from "lucide-react";
import { baseBookingCode, getRoomName, type BookingStatus } from "@/lib/types";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import { getRoomColor } from "@/lib/calendar-rooms";
import { BookerCancel } from "@/app/components/BookerCancel";

const BookingDetailModal = dynamic(() => import("@/app/components/BookingDetailModal"), { ssr: false });

const STATUS_BADGE: Record<BookingStatus, { label: string; cls: string }> = {
  pending: { label: "รอการอนุมัติ", cls: "bg-amber-50 text-amber-900 border-amber-300" },
  approved: { label: "อนุมัติแล้ว", cls: "bg-emerald-50 text-emerald-900 border-emerald-300" },
  rejected: { label: "ไม่อนุมัติ", cls: "bg-rose-50 text-rose-900 border-rose-300" },
  cancelled: { label: "ยกเลิก", cls: "bg-gray-100 text-gray-700 border-gray-300" },
};

export interface CalendarEventSummary {
  booking_code: string;
  status: BookingStatus;
  activity_name: string;
  room_id: string;
  starts_at: number;
  ends_at: number;
  days_total?: number;
  day_index?: number;
}

/**
 * The one popup behind every calendar. Admin/superadmin get the management view;
 * staff see public data only; visitors can verify their phone digits and cancel.
 * `role` omitted = ask the server (for pages that cannot read the session).
 */
export function EventDetailModal({
  event,
  role: knownRole,
  onClose,
  onChanged,
}: {
  event: CalendarEventSummary;
  role?: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [fetchedRole, setFetchedRole] = useState<string | null | undefined>(undefined);
  const busy = useRef(false);
  const [selfCancelled, setSelfCancelled] = useState(false); // badge only: the form must stay mounted
  const role = knownRole !== undefined ? knownRole : fetchedRole;
  const managing = role === "admin" || role === "superadmin";

  useEffect(() => {
    if (knownRole !== undefined) return;
    let alive = true;
    fetch("/api/admin/me")
      .then((res) => (res.ok ? (res.json() as Promise<{ admin?: { role?: string } }>) : null))
      .then((data) => alive && setFetchedRole(data?.admin?.role ?? null))
      .catch(() => alive && setFetchedRole(null));
    return () => {
      alive = false;
    };
  }, [knownRole]);

  useEffect(() => {
    if (managing) return; // the management view handles its own Escape
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !busy.current) onClose();
    };
    document.addEventListener("keydown", onKey, true); // capture: runs before an open confirm box
    return () => document.removeEventListener("keydown", onKey, true);
  }, [managing, onClose]);

  const code = baseBookingCode(event.booking_code);

  const adminHref = `/admin?code=${encodeURIComponent(code)}`;

  if (managing) {
    return <BookingDetailModal key={code} code={code} role={role} adminHref={adminHref} onClose={onClose} onChanged={onChanged} />;
  }

  const status = STATUS_BADGE[selfCancelled ? "cancelled" : event.status];
  const canAskToCancel =
    role === null && (event.status === "pending" || event.status === "approved") && event.starts_at * 1000 > Date.now();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-detail-title"
      onClick={() => !busy.current && onClose()}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full max-h-[92dvh] border border-[#e4e2ea] shadow-[0_25px_60px_rgba(0,0,0,0.18)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="p-5 border-b border-[#e4e2ea] flex items-center justify-between bg-[#faf9fd]"
          style={{ borderTop: `4px solid ${getRoomColor(event.room_id).hex}` }}
        >
          <h3 id="event-detail-title" className="font-extrabold text-base text-[#18181b]">
            รายละเอียดการจองห้องประชุม
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดรายละเอียด"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[#52525b] hover:text-[#18181b] hover:bg-white cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#52525b] font-medium">รหัสอ้างอิง</span>
            <span className="font-mono font-bold text-sm text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-3 py-1 rounded-lg">{code}</span>
          </div>

          <div className="space-y-1">
            <span className="text-xs text-[#52525b] font-medium">ชื่อกิจกรรม</span>
            <h4 className="font-bold text-base text-[#18181b] break-words">{event.activity_name}</h4>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#e4e2ea]">
            <div className="space-y-1">
              <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                <MapPin className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                สถานที่
              </span>
              <p className="font-bold text-xs text-[#18181b]">{getRoomName(event.room_id)}</p>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
                <Tag className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                สถานะ
              </span>
              <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${status.cls}`}>{status.label}</span>
            </div>
          </div>

          <div className="space-y-1 pt-2 border-t border-[#e4e2ea]">
            <span className="text-xs text-[#52525b] flex items-center gap-1 font-medium">
              <Clock className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
              วันและเวลา
            </span>
            <p className="font-bold text-xs text-[#18181b]">
              วันที่ {formatThaiEpochDate(event.starts_at, false)}
              {(event.days_total ?? 1) > 1 ? ` (วันที่ ${event.day_index}/${event.days_total})` : ""}
            </p>
            <p className="text-xs text-[#52525b] font-medium tabular-nums">
              เวลา {formatThaiEpochTime(event.starts_at)} – {formatThaiEpochTime(event.ends_at)}
            </p>
          </div>

          {role === undefined && <Loader2 className="w-5 h-5 animate-spin text-[#582c83] mx-auto" aria-label="กำลังโหลด" />}

          {canAskToCancel && (
            <BookerCancel
              key={code}
              code={code}
              onChanged={() => {
                setSelfCancelled(true);
                onChanged();
              }}
              onBusyChange={(b) => {
                busy.current = b;
              }}
            />
          )}

          {role === "staff" && (
            <Link href={adminHref} className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white font-bold text-xs touch-target transition-colors">
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              ไปรายการคำขอ
            </Link>
          )}

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-800 leading-relaxed">
            ข้อมูลผู้ประสานงานและรายละเอียดอาหารจะไม่แสดงในปฏิทินสาธารณะตามระเบียบคุ้มครองข้อมูลส่วนบุคคล
          </div>
        </div>
      </div>
    </div>
  );
}
