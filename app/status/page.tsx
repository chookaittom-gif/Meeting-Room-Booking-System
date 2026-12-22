"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, Loader2 } from "lucide-react";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import { formatSetupTime, verifiedPaymentLabel } from "@/lib/booking-extras";
import { getRoomName, CASH_PAYMENT_INFO } from "@/lib/types";
import { CoordinatorContactCard } from "@/app/components/CoordinatorContactCard";

import type { PaymentStatus } from "@/lib/types";

const STATUS_VIEW: Record<string, { label: string; hint: string; cls: string }> = {
  pending: {
    label: "รอการอนุมัติ",
    hint: "เจ้าหน้าที่กำลังตรวจสอบคำขอ และจะติดต่อกลับภายใน 1 วันทำการ",
    cls: "bg-amber-50 text-amber-900 border-amber-300",
  },
  approved: {
    label: "อนุมัติแล้ว",
    hint: "คำขอได้รับการอนุมัติ กรุณาปฏิบัติตามขั้นตอนการชำระเงินมัดจำที่เจ้าหน้าที่แจ้ง",
    cls: "bg-emerald-50 text-emerald-900 border-emerald-300",
  },
  rejected: {
    label: "ไม่อนุมัติ",
    hint: "คำขอนี้ไม่ได้รับการอนุมัติ",
    cls: "bg-rose-50 text-rose-900 border-rose-300",
  },
  cancelled: {
    label: "ยกเลิกแล้ว",
    hint: "คำขอนี้ถูกยกเลิก ช่วงเวลาถูกคืนสู่ระบบแล้ว",
    cls: "bg-gray-100 text-gray-700 border-gray-300",
  },
};

const PAYMENT_STATUS_VIEW: Record<PaymentStatus, { label: string; hint: string; cls: string }> = {
  unpaid: {
    label: "รอชำระเงิน",
    hint: "คำขอได้รับการอนุมัติแล้ว กรุณาชำระเงินและแนบสลิปผ่านลิงก์ในอีเมลอนุมัติ",
    cls: "bg-amber-50 text-amber-900 border-amber-300",
  },
  submitted: {
    label: "รอตรวจสอบสลิป",
    hint: "ได้รับหลักฐานการโอนเงินแล้ว เจ้าหน้าที่กำลังตรวจสอบความถูกต้อง",
    cls: "bg-sky-50 text-sky-900 border-sky-300",
  },
  verified: {
    label: "ชำระเงินเรียบร้อย",
    hint: "ยืนยันรับชำระเงินเรียบร้อยแล้ว การจองสมบูรณ์",
    cls: "bg-emerald-50 text-emerald-900 border-emerald-300",
  },
  rejected: {
    label: "ขอสลิปใหม่",
    hint: "สลิปไม่ผ่านการตรวจสอบ กรุณาแนบสลิปใหม่ผ่านลิงก์ในอีเมลอนุมัติ",
    cls: "bg-rose-50 text-rose-900 border-rose-300",
  },
};

interface PublicStatus {
  booking_code: string;
  status: string;
  activity_name: string;
  room_id: string;
  starts_at: number;
  ends_at: number;
  setup_starts_at: number | null;
  snack_times?: string | null;
  catering_items?: string | null;
  days_total: number;
  room_fee_total_thb: number;
  food_total_thb: number;
  deposit_thb: number;
  grand_total_thb: number;
  reject_reason: string | null;
  payment_status?: PaymentStatus;
  payment_note?: string | null;
  payment_verified_at?: number | null;
  can_cancel?: boolean;
  payment_method?: "transfer" | "cash";
}

export default function BookingStatusPage() {
  return (
    <Suspense fallback={null}>
      <BookingStatus />
    </Suspense>
  );
}

function BookingStatus() {
  const cancelMode = useSearchParams().get("mode") === "cancel";
  const [code, setCode] = useState("");
  const [last4, setLast4] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicStatus | null>(null);
  const requestSeq = useRef(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Prefill the reference code from ?code=
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code");
    if (c) setCode(c.slice(0, 32));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    const seq = ++requestSeq.current;
    setIsLoading(true);
    setError(null);
    setResult(null);
    setCancelOpen(false);
    setCancelError(null);

    try {
      const res = await fetch("/api/bookings/status-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), phone_last4: last4.trim() }),
      });
      const data = (await res.json().catch(() => null)) as any;
      if (seq !== requestSeq.current) return; // a newer request superseded this one
      if (!res.ok) {
        setError(data?.error || "ไม่สามารถค้นหาได้ กรุณาลองใหม่อีกครั้ง");
        return;
      }
      setResult(data.booking as PublicStatus);
    } catch {
      if (seq === requestSeq.current) setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง");
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!result || isCancelling) return;
    const seq = requestSeq.current;
    setIsCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch("/api/bookings/self-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: result.booking_code, phone_last4: last4.trim(), reason: cancelReason }),
      });
      const data = (await res.json().catch(() => null)) as any;
      if (seq !== requestSeq.current) return;
      if (!res.ok) {
        setCancelError(data?.error || "ยกเลิกไม่สำเร็จ");
        return;
      }
      setResult({ ...result, status: "cancelled", can_cancel: false });
      setCancelOpen(false);
    } catch {
      setCancelError("ไม่สามารถเชื่อมต่อได้ กรุณาตรวจสอบสถานะอีกครั้งก่อนลองใหม่");
    } finally {
      setIsCancelling(false);
    }
  };

  const view = result ? STATUS_VIEW[result.status] ?? { label: result.status, hint: "", cls: "bg-gray-100 text-gray-700 border-gray-300" } : null;
  const hasPaymentDue = result ? result.grand_total_thb > 0 || result.deposit_thb > 0 : false;
  const paymentView =
    result && result.status === "approved" && hasPaymentDue
      ? result.payment_method === "cash" && (result.payment_status ?? "unpaid") === "unpaid"
        ? { label: "รอชำระเงินสด", hint: CASH_PAYMENT_INFO, cls: PAYMENT_STATUS_VIEW.unpaid.cls }
        : result.payment_status === "verified"
        ? { ...PAYMENT_STATUS_VIEW.verified, label: verifiedPaymentLabel(result.deposit_thb, PAYMENT_STATUS_VIEW.verified.label), ...(result.deposit_thb > 0 && { hint: "ได้รับเงินมัดจำแล้ว การจองสมบูรณ์" }) }
        : PAYMENT_STATUS_VIEW[result.payment_status ?? "unpaid"] ?? PAYMENT_STATUS_VIEW.unpaid
      : null;
  const days = result?.days_total ?? 1;

  return (
    <div className="w-full max-w-xl mx-auto py-6 space-y-6">
      <div className="space-y-1.5">
        <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${cancelMode ? "text-rose-700" : "text-[#1e1e24]"}`}>{cancelMode ? "ยกเลิกการจอง" : "เช็กสถานะการจอง"}</h1>
        <p className="text-sm text-[#595963] leading-relaxed">
          กรอกรหัสอ้างอิงการจองและเลข 4 ตัวท้ายของเบอร์โทรผู้ประสานงานที่ให้ไว้ตอนจอง
          {cancelMode ? " เมื่อข้อมูลตรงกันจะมีปุ่มยกเลิก (ก่อนวันใช้ห้องอย่างน้อย 1 วัน และยังไม่แนบสลิปหรือชำระเงิน)" : ""}
        </p>
      </div>

      <form onSubmit={handleSubmit} className={`bg-white/90 rounded-3xl border p-5 sm:p-6 space-y-4 ${cancelMode ? "border-rose-200 border-t-4 border-t-rose-600 shadow-[0_16px_48px_rgba(225,29,72,0.10)]" : "border-white/80 shadow-[0_16px_48px_rgba(88,44,131,0.06)]"}`}>
        <div className="space-y-1.5">
          <label htmlFor="status-code" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
            รหัสอ้างอิงการจอง <span className="text-red-500">*</span>
          </label>
          <input
            id="status-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="เช่น BK-202611-AB12"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            className={`w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] font-mono focus:outline-none focus:ring-2 ${cancelMode ? "focus:ring-rose-600" : "focus:ring-[#582c83]"} text-sm touch-target shadow-2xs`}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="status-last4" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
            เลข 4 ตัวท้ายของเบอร์โทร <span className="text-red-500">*</span>
          </label>
          <input
            id="status-last4"
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            placeholder="เช่น 4567"
            autoComplete="off"
            required
            className={`w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] font-mono tracking-widest focus:outline-none focus:ring-2 ${cancelMode ? "focus:ring-rose-600" : "focus:ring-[#582c83]"} text-sm touch-target shadow-2xs`}
          />
        </div>

        {error && (
          <div role="alert" className="text-xs sm:text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading || !code.trim() || last4.length !== 4}
          className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r text-white font-bold text-sm touch-target border border-white/20 transition-[transform,background-color] duration-150 active:scale-95 ${cancelMode ? "from-rose-600 via-rose-700 to-red-700 hover:from-rose-700 hover:to-red-800 shadow-[0_4px_16px_rgba(225,29,72,0.28)] disabled:opacity-75" : "from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] shadow-[0_4px_16px_rgba(88,44,131,0.22)] disabled:opacity-50"}`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              กำลังค้นหา...
            </>
          ) : (
            <>
              <Search className="w-4 h-4" aria-hidden="true" />
              {cancelMode ? "ค้นหาการจอง" : "ตรวจสอบสถานะ"}
            </>
          )}
        </button>
      </form>

      {result && view && (
        <section aria-live="polite" className={`bg-white/90 rounded-3xl border p-5 sm:p-6 space-y-4 ${cancelMode ? "border-rose-200 shadow-[0_16px_48px_rgba(225,29,72,0.08)]" : "border-white/80 shadow-[0_16px_48px_rgba(88,44,131,0.06)]"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e6e2ea]">
            <span className={`font-mono font-bold text-base border px-3 py-1 rounded-xl break-all ${cancelMode ? "text-rose-800 bg-rose-50 border-rose-200" : "text-[#582c83] bg-[#f5f0fa] border-[#582c83]/15"}`}>
              {result.booking_code}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold border ${view.cls}`}>{view.label}</span>
              {paymentView && (
                <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold border ${paymentView.cls}`}>{paymentView.label}</span>
              )}
            </div>
          </div>

          {result.can_cancel &&
            (cancelOpen ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 space-y-2">
                <label htmlFor="cancel-reason" className="block text-xs sm:text-sm font-bold text-rose-900">
                  ยืนยันยกเลิกการจองนี้{days > 1 ? `ทั้ง ${days} วัน` : ""}? (ย้อนกลับไม่ได้) ระบุเหตุผลได้
                </label>
                <input
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  maxLength={300}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-rose-200 bg-white text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={isCancelling} onClick={() => setCancelOpen(false)} className="min-h-[44px] px-4 rounded-xl border border-[#e6e2ea] bg-white text-sm font-bold disabled:opacity-50">
                    ไม่ยกเลิก
                  </button>
                  <button type="button" disabled={isCancelling} onClick={handleCancel} className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50">
                    {isCancelling ? "กำลังยกเลิก..." : "ยืนยันยกเลิก"}
                  </button>
                </div>
                {cancelError && <p role="alert" className="text-xs font-bold text-rose-800">{cancelError}</p>}
              </div>
            ) : (
              <div className="flex justify-end">
                <button type="button" onClick={() => setCancelOpen(true)} className="min-h-[44px] px-4 rounded-xl border border-rose-300 bg-white text-rose-700 text-sm font-bold hover:bg-rose-50">
                  ยกเลิกการจอง
                </button>
              </div>
            ))}

          {cancelMode && !result.can_cancel && (result.status === "pending" || result.status === "approved") && (
            <p className="text-xs sm:text-sm font-semibold text-amber-800">
              รายการนี้ยกเลิกเองไม่ได้ กรุณาติดต่อเจ้าหน้าที่
            </p>
          )}

          {result.status === "approved" ? (
            paymentView ? (
              <p className="text-xs sm:text-sm text-[#595963]">
                {paymentView.hint}
                {result.payment_status === "verified" && result.payment_verified_at
                  ? ` (ยืนยันเมื่อ ${formatThaiEpochDate(result.payment_verified_at)})`
                  : ""}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-[#595963]">คำขอได้รับการอนุมัติแล้ว (ไม่มีค่าใช้จ่าย)</p>
            )
          ) : (
            view.hint && <p className="text-xs sm:text-sm text-[#595963]">{view.hint}</p>
          )}
          {result.status === "rejected" && result.reject_reason && (
            <p className="text-xs sm:text-sm text-rose-900 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <strong>เหตุผล:</strong> {result.reject_reason}
            </p>
          )}
          {result.status === "approved" && hasPaymentDue && result.payment_status === "rejected" && result.payment_note && (
            <p className="text-xs sm:text-sm text-rose-900 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <strong>เหตุผลจากเจ้าหน้าที่:</strong> {result.payment_note}
            </p>
          )}
          {result.status === "approved" && hasPaymentDue && result.payment_status === "verified" && result.payment_note && (
            <p className="text-xs text-[#595963]">
              <strong>หมายเหตุการชำระเงิน:</strong> {result.payment_note}
            </p>
          )}

          <div className="text-xs sm:text-sm text-[#595963] space-y-1.5 font-medium">
            <p><strong className="text-[#1e1e24]">กิจกรรม:</strong> {result.activity_name}</p>
            <p><strong className="text-[#1e1e24]">ห้อง:</strong> {getRoomName(result.room_id)}</p>
            <p>
              <strong className="text-[#1e1e24]">วัน-เวลา:</strong>{" "}
              <span className={`font-semibold ${cancelMode ? "text-rose-800" : "text-[#582c83]"}`}>
                {formatThaiEpochDate(result.starts_at)}
                {days > 1 ? ` – ${formatThaiEpochDate(result.starts_at + (days - 1) * 86400)} (${days} วัน)` : ""}{" "}
                ({formatThaiEpochTime(result.starts_at)} – {formatThaiEpochTime(result.ends_at)}{days > 1 ? " ทุกวัน" : ""})
              </span>
            </p>
            {formatSetupTime(result) && (
              <p><strong className="text-[#1e1e24]">เข้าจัดเตรียม/ซ้อม:</strong> {formatSetupTime(result)}</p>
            )}
            {result.snack_times && (
              <p><strong className="text-[#1e1e24]">เสิร์ฟอาหารว่าง:</strong> {result.snack_times}</p>
            )}
            {result.catering_items && (
              <p><strong className="text-[#1e1e24]">รายการอาหาร/เครื่องดื่ม:</strong> {result.catering_items}</p>
            )}
            <div className="pt-2 mt-2 border-t border-[#e6e2ea] space-y-1">
              {result.room_fee_total_thb > 0 && (
                <p><strong className="text-[#1e1e24]">ค่าห้อง:</strong> {result.room_fee_total_thb.toLocaleString()} บาท</p>
              )}
              {result.food_total_thb > 0 && (
                <p><strong className="text-[#1e1e24]">ค่าอาหารและเครื่องดื่ม:</strong> {result.food_total_thb.toLocaleString()} บาท</p>
              )}
              {result.deposit_thb > 0 && (
                <p><strong className="text-amber-900">เงินมัดจำ{days > 1 ? " (ครั้งเดียว)" : ""}:</strong> {result.deposit_thb.toLocaleString()} บาท</p>
              )}
              <p className="pt-1 border-t border-dashed border-[#e6e2ea]">
                <strong className="text-[#1e1e24]">ยอดรวมทั้งสิ้น (รวม VAT):</strong>{" "}
                <span className={`font-black ${cancelMode ? "text-rose-800" : "text-[#582c83]"}`}>{result.grand_total_thb.toLocaleString()} บาท</span>
              </p>
            </div>
          </div>
        </section>
      )}

      <CoordinatorContactCard variant="compact" />

      <p className="text-xs text-[#595963] text-center">
        หากต้องการแก้ไข หรือยกเลิกเองไม่ได้ กรุณาแจ้งเจ้าหน้าที่พร้อมรหัสอ้างอิง ·{" "}
        <Link href="/" className={`underline ${cancelMode ? "text-rose-800" : "text-[#582c83]"} font-semibold relative before:absolute before:-inset-3.5 before:content-['']`}>กลับหน้าหลัก</Link>
      </p>
    </div>
  );
}
