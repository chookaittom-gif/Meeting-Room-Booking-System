"use client";

import React, { useRef, useState } from "react";
import { getRoomName, CASH_PAYMENT_INFO } from "@/lib/types";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import { useAlertDialog } from "@/app/components/AlertDialog";

interface Verified {
  booking_code: string;
  status: string;
  activity_name: string;
  room_id: string;
  starts_at: number;
  ends_at: number;
  days_total: number;
  grand_total_thb: number;
  deposit_thb: number;
  payment_method?: "cash" | "transfer";
  payment_status?: string;
  can_cancel?: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "รอการอนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิกแล้ว",
};

/** Booker view inside a calendar popup: details appear only after the phone digits match the code. */
export function BookerCancel({
  code,
  onChanged,
  onBusyChange,
}: {
  code: string;
  onChanged: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const dialog = useAlertDialog();
  const [last4, setLast4] = useState("");
  const [result, setResult] = useState<Verified | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const post = async (url: string) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, phone_last4: last4 }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string; booking?: Verified } | null;
    if (!res.ok) throw new Error(data?.error || "ทำรายการไม่สำเร็จ");
    return data;
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    const mine = ++seq.current;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await post("/api/bookings/status-lookup");
      if (mine === seq.current) setResult(data?.booking ?? null);
    } catch (err) {
      if (mine === seq.current) setError(err instanceof Error ? err.message : "ค้นหาไม่สำเร็จ");
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  };

  const cancel = async () => {
    onBusyChange(true);
    const ok = await dialog.confirm({
      title: "ยืนยันยกเลิกการจอง",
      message: `ยกเลิก ${code}${result && result.days_total > 1 ? ` ทั้ง ${result.days_total} วัน` : ""} และเปลี่ยนกลับไม่ได้`,
      confirmLabel: "ยืนยันยกเลิก",
      tone: "danger",
    });
    onBusyChange(false);
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await post("/api/bookings/self-cancel");
      setResult((r) => (r ? { ...r, status: "cancelled", can_cancel: false } : r));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ยกเลิกไม่สำเร็จ กรุณาตรวจสอบสถานะก่อนลองใหม่");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 pt-3 border-t border-[#e4e2ea]">
      {dialog.element}
      <form onSubmit={verify} className="flex flex-wrap items-end gap-2">
        <label className="flex-1 min-w-[170px] text-xs font-bold text-[#18181b] space-y-1">
          <span className="block">ผู้จอง: เบอร์โทร 4 ตัวท้าย</span>
          <input
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            required
            autoComplete="off"
            value={last4}
            onChange={(e) => {
              seq.current++;
              setLast4(e.target.value.replace(/\D/g, ""));
              setResult(null);
              setError("");
              setBusy(false);
            }}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#e4e2ea] bg-white font-mono text-sm"
          />
        </label>
        <button type="submit" disabled={busy || last4.length !== 4} className="min-h-[44px] px-4 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
          ตรวจสอบ
        </button>
      </form>

      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}

      {result && (
        <div aria-live="polite" className="rounded-xl border border-[#e4e2ea] bg-[#faf9fd] p-3 space-y-1.5 text-xs text-[#52525b]">
          <p><strong className="text-[#18181b]">สถานะ:</strong> {STATUS_LABEL[result.status] ?? result.status}</p>
          <p><strong className="text-[#18181b]">กิจกรรม:</strong> {result.activity_name}</p>
          <p><strong className="text-[#18181b]">ห้อง:</strong> {getRoomName(result.room_id)}</p>
          <p>
            <strong className="text-[#18181b]">วัน-เวลา:</strong> {formatThaiEpochDate(result.starts_at)}
            {result.days_total > 1 ? ` – ${formatThaiEpochDate(result.starts_at + (result.days_total - 1) * 86400)} (${result.days_total} วัน)` : ""}{" "}
            {formatThaiEpochTime(result.starts_at)} – {formatThaiEpochTime(result.ends_at)}
          </p>
          <p><strong className="text-[#18181b]">ยอดรวม:</strong> {result.grand_total_thb.toLocaleString()} บาท</p>
          {result.deposit_thb > 0 && <p><strong className="text-[#18181b]">เงินมัดจำ:</strong> {result.deposit_thb.toLocaleString()} บาท</p>}
          {(result.grand_total_thb > 0 || result.deposit_thb > 0) && (
            <p>
              <strong className="text-[#18181b]">ช่องทางชำระเงิน:</strong> {result.payment_method === "cash" ? "เงินสด" : "โอนเงิน"}
              {result.payment_method === "cash" && result.payment_status !== "verified" ? ` (${CASH_PAYMENT_INFO})` : ""}
            </p>
          )}
          {result.can_cancel ? (
            <button type="button" disabled={busy} onClick={cancel} className="w-full min-h-[44px] mt-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer">
              {busy ? "กำลังยกเลิก..." : "ยกเลิกการจอง"}
            </button>
          ) : (
            (result.status === "pending" || result.status === "approved") && (
              <p className="font-semibold text-amber-800">
                ยกเลิกเองไม่ได้ (ต้องก่อนวันใช้ห้องอย่างน้อย 1 วัน และยังไม่แนบสลิปหรือชำระเงิน) กรุณาติดต่อเจ้าหน้าที่
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}
