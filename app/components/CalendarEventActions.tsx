"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { baseBookingCode, type BookingStatus } from "@/lib/types";
import { useAlertDialog } from "@/app/components/AlertDialog";

const AdminEditBookingModal = dynamic(
  () => import("@/app/components/AdminEditBookingModal").then((m) => m.AdminEditBookingModal),
  { ssr: false }
);

interface CalendarEventActionsProps {
  event: { booking_code: string; status: BookingStatus; starts_at: number };
  /** null = not signed in (booker view); "staff" = read-only */
  role: string | null;
  /** True while a dialog or the edit form is open, so the parent ignores Escape */
  onBusyChange: (busy: boolean) => void;
  /** Called after any change so the parent can close the popup and reload */
  onChanged: () => void;
}

const btn = "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold touch-target cursor-pointer disabled:opacity-50";

export function CalendarEventActions({ event, role, onBusyChange, onChanged }: CalendarEventActionsProps) {
  const dialog = useAlertDialog();
  const code = baseBookingCode(event.booking_code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [last4, setLast4] = useState("");
  const [editing, setEditing] = useState<any>(null);

  // Tied to the form being mounted, so a popup closed mid-load cannot leave the parent stuck
  useEffect(() => {
    if (!editing) return;
    onBusyChange(true);
    return () => onBusyChange(false);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (role === "staff" || (event.status !== "pending" && event.status !== "approved")) return null;

  const ask = async (title: string, message: string, confirmLabel: string, tone: "danger" | "info") => {
    onBusyChange(true);
    const ok = await dialog.confirm({ title, message, confirmLabel, tone });
    onBusyChange(false);
    return ok;
  };

  /** The public calendar carries no personal data, so the full record comes from the admin API. */
  const loadBooking = async () => {
    const res = await fetch(`/api/admin/bookings?search=${encodeURIComponent(code)}&page=1`);
    const data = (await res.json().catch(() => null)) as { bookings?: any[]; error?: string } | null;
    const match = data?.bookings?.find((b) => baseBookingCode(b.booking_code) === code);
    if (!res.ok || !match) throw new Error(data?.error || "ไม่สามารถดึงรายละเอียดรายการจองได้");
    return match;
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ กรุณาตรวจสอบสถานะก่อนลองใหม่");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (to: BookingStatus, why?: string) =>
    run(async () => {
      const booking = await loadBooking();
      const res = await fetch(`/api/bookings/${booking.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from_status: event.status, to_status: to, reason: why }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || `ปรับสถานะไม่สำเร็จ (รหัส ${res.status})`);
      onChanged();
    });

  const approve = async () => {
    if (await ask("ยืนยันการอนุมัติการจอง", `อนุมัติ ${code} ระบบจะแจ้งเตือนเข้ากลุ่ม LINE และ Telegram ทันที และเรียกคืนข้อความที่ส่งไปแล้วไม่ได้`, "ยืนยันอนุมัติ", "info")) {
      await changeStatus("approved");
    }
  };

  const adminCancel = async () => {
    if (await ask("ยืนยันการยกเลิกการจอง", `ยกเลิก ${code} แล้วเปลี่ยนกลับไม่ได้ และระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน)`, "ยืนยันยกเลิก", "danger")) {
      await changeStatus("cancelled", event.status === "approved" ? "ผู้ดูแลยกเลิกหลังการอนุมัติ" : "ยกเลิกคำขอ");
    }
  };

  const selfCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await ask("ยืนยันยกเลิกการจอง", `ยกเลิก ${code} ทุกวันของใบจองนี้ และเปลี่ยนกลับไม่ได้`, "ยืนยันยกเลิก", "danger"))) return;
    await run(async () => {
      const res = await fetch("/api/bookings/self-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, phone_last4: last4 }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || "ยกเลิกไม่สำเร็จ");
      onChanged();
    });
  };

  const errorLine = error && (
    <p role="alert" className="w-full text-xs font-semibold text-rose-700">{error}</p>
  );

  if (!role) {
    // Server rules decide; this only hides the form once the event has started
    if (event.starts_at * 1000 <= Date.now()) return null;
    return (
      <form onSubmit={selfCancel} className="w-full flex flex-wrap items-end gap-2">
        {dialog.element}
        <label className="flex-1 min-w-[180px] text-xs font-bold text-[#18181b] space-y-1">
          <span className="block">ผู้จอง: เบอร์โทร 4 ตัวท้าย</span>
          <input
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            autoComplete="off"
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#e4e2ea] bg-white font-mono text-sm"
          />
        </label>
        <button type="submit" disabled={busy || last4.length !== 4} className={`${btn} min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white`}>
          {busy ? "กำลังยกเลิก..." : "ยกเลิกการจอง"}
        </button>
        {errorLine}
      </form>
    );
  }

  const canEdit = event.status === "pending" || role === "superadmin";

  return (
    <div className="w-full flex flex-wrap items-center justify-end gap-2">
      {dialog.element}
      {canEdit && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(async () => setEditing(await loadBooking()))}
          className={`${btn} bg-white border border-[#582c83]/30 text-[#582c83] hover:bg-[#f5f0fa]`}
        >
          แก้ไขข้อมูล
        </button>
      )}
      <button type="button" disabled={busy} onClick={adminCancel} className={`${btn} bg-white border border-rose-300 text-rose-700 hover:bg-rose-50`}>
        ยกเลิกการจอง
      </button>
      {event.status === "pending" && (
        <>
          <button type="button" disabled={busy} onClick={() => setRejecting((v) => !v)} className={`${btn} bg-rose-600 hover:bg-rose-700 text-white`}>
            ไม่อนุมัติ
          </button>
          <button type="button" disabled={busy} onClick={approve} className={`${btn} bg-emerald-600 hover:bg-emerald-700 text-white`}>
            อนุมัติ
          </button>
        </>
      )}
      {rejecting && event.status === "pending" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim()) void changeStatus("rejected", reason.trim());
          }}
          className="w-full space-y-2"
        >
          <textarea
            required
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="เหตุผลการไม่อนุมัติ"
            placeholder="เหตุผลการไม่อนุมัติ"
            className="w-full p-3 rounded-xl border border-[#e4e2ea] bg-white text-sm"
          />
          <button type="submit" disabled={busy || !reason.trim()} className={`${btn} bg-rose-600 hover:bg-rose-700 text-white`}>
            ยืนยันไม่อนุมัติ
          </button>
        </form>
      )}
      {errorLine}
      {editing && (
        <AdminEditBookingModal
          booking={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}
