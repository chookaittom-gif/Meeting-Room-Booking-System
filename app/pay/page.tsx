"use client";

import React, { Suspense, useEffect, useState } from "react";
import { verifiedPaymentLabel } from "@/lib/booking-extras";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileText,
  ImagePlus,
  Loader2,
  Receipt,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  compressImageForUpload,
  CompressedImageResult,
  formatFileSize,
} from "@/lib/image-compress";
import { formatThaiDateString } from "@/lib/date-utils";
import { isValidThaiTaxId, PaymentStatus, CASH_PAYMENT_INFO } from "@/lib/types";

interface PaymentBookingSummary {
  booking_code: string;
  room_id: string;
  room_name: string;
  activity_name: string;
  organization_name: string | null;
  coordinator_name: string;
  starts_at: number;
  ends_at: number;
  days_total: number;
  room_total_thb: number;
  food_total_thb: number;
  grand_total_thb: number;
  deposit_thb: number;
  invoice_requested: boolean;
  invoice_name: string;
  invoice_address: string;
  invoice_tax_id: string;
  invoice_branch: string;
  payment_status: PaymentStatus;
  payment_method?: "transfer" | "cash";
  deadline_text?: string;
  payment_slip_url: string | null;
  payment_slip_uploaded_at: number | null;
  payment_note: string;
}

interface BankInfo {
  bank_name: string;
  account_name: string;
  account_number: string;
  note: string;
  qr_code_url?: string;
  qr_code_file_id?: string;
}

const INPUT_CLS =
  "w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target";

function formatEpochThai(epoch: number): string {
  const bkk = new Date(epoch * 1000 + 7 * 3600 * 1000);
  const dateStr = bkk.toISOString().slice(0, 10);
  const hh = String(bkk.getUTCHours()).padStart(2, "0");
  const mm = String(bkk.getUTCMinutes()).padStart(2, "0");
  return `${formatThaiDateString(dateStr)} ${hh}:${mm} น.`;
}

function PayPageContent() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [booking, setBooking] = useState<PaymentBookingSummary | null>(null);
  const [bankInfo, setBankInfo] = useState<BankInfo>({
    bank_name: "",
    account_name: "",
    account_number: "",
    note: "",
  });

  const [compressed, setCompressed] = useState<CompressedImageResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [paymentNote, setPaymentNote] = useState("");
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [invoiceName, setInvoiceName] = useState("");
  const [invoiceAddress, setInvoiceAddress] = useState("");
  const [invoiceTaxId, setInvoiceTaxId] = useState("");
  const [invoiceBranch, setInvoiceBranch] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadError("ไม่พบรหัสสำหรับหน้าชำระเงิน (กรุณาเปิดจากลิงก์ในอีเมลอนุมัติการจอง)");
      setIsLoading(false);
      return;
    }

    let stale = false;
    setIsLoading(true);
    setLoadError(null);
    fetch(`/api/payments/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          booking?: PaymentBookingSummary;
          bank_info?: BankInfo;
          error?: string;
        } | null;
        if (!res.ok || !data?.booking) {
          throw new Error(data?.error || "ไม่พบข้อมูลการชำระเงิน");
        }
        if (stale) return;
        setBooking(data.booking);
        if (data.bank_info) setBankInfo(data.bank_info);
        // While rejected, payment_note holds the admin's reason; re-submitting it would make it the booker's own note
        setPaymentNote(data.booking.payment_status === "rejected" ? "" : data.booking.payment_note || "");
        setWantsInvoice(data.booking.invoice_requested);
        setInvoiceName(data.booking.invoice_name || "");
        setInvoiceAddress(data.booking.invoice_address || "");
        setInvoiceTaxId(data.booking.invoice_tax_id || "");
        setInvoiceBranch(data.booking.invoice_branch || "");
      })
      .catch((err) => {
        if (!stale) {
          setLoadError(err instanceof Error ? err.message : "ไม่สามารถโหลดข้อมูลได้");
        }
      })
      .finally(() => {
        if (!stale) setIsLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [token]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFeedback(null);
    setIsCompressing(true);
    try {
      const result = await compressImageForUpload(file, {
        baseName: booking ? `${booking.booking_code}_slip` : "payment_slip",
      });
      setCompressed(result);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "ไม่สามารถประมวลผลรูปภาพได้",
      });
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking || !token) return;
    setFeedback(null);

    const isCash = booking.payment_method === "cash";
    if (!isCash && !compressed) {
      setFeedback({ type: "error", text: "กรุณาเลือกรูปภาพสลิปโอนเงินก่อนกดส่ง" });
      return;
    }

    if (wantsInvoice) {
      if (!invoiceName.trim() || !invoiceAddress.trim()) {
        setFeedback({ type: "error", text: "กรุณากรอกชื่อและที่อยู่สำหรับออกใบเสร็จให้ครบถ้วน" });
        return;
      }
      const cleanTax = invoiceTaxId.replace(/[-\s]/g, "");
      if (!isValidThaiTaxId(cleanTax)) {
        setFeedback({ type: "error", text: "เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก)" });
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/payments/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isCash || !compressed ? {} : { filename: compressed.fileName, mimeType: compressed.mimeType, base64: compressed.base64 }),
          payment_note: paymentNote.trim(),
          wants_invoice: wantsInvoice,
          invoice_name: invoiceName.trim(),
          invoice_address: invoiceAddress.trim(),
          invoice_tax_id: invoiceTaxId.replace(/[-\s]/g, ""),
          invoice_branch: invoiceBranch.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        error?: string;
        payment_status?: PaymentStatus;
        payment_slip_url?: string;
        payment_slip_uploaded_at?: number;
      } | null;

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "ส่งสลิปโอนเงินไม่สำเร็จ");
      }

      setBooking((prev) =>
        prev
          ? {
              ...prev,
              payment_status: data.payment_status ?? "submitted",
              payment_slip_url: data.payment_slip_url ?? prev.payment_slip_url,
              payment_slip_uploaded_at: data.payment_slip_uploaded_at ?? prev.payment_slip_uploaded_at,
              invoice_requested: wantsInvoice,
              invoice_name: wantsInvoice ? invoiceName.trim() : "",
              invoice_address: wantsInvoice ? invoiceAddress.trim() : "",
              invoice_tax_id: wantsInvoice ? invoiceTaxId.replace(/[-\s]/g, "") : "",
              invoice_branch: wantsInvoice ? invoiceBranch.trim() : "",
            }
          : prev
      );
      setCompressed(null);
      setFeedback({
        type: "success",
        text: data.message || "ส่งหลักฐานการชำระเงินเรียบร้อยแล้ว",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการส่งข้อมูล",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[320px] gap-3 text-sm text-[#595963]">
        <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
        <span>กำลังโหลดข้อมูลการชำระเงิน...</span>
      </div>
    );
  }

  if (loadError || !booking) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="bg-white rounded-3xl border border-red-200 p-6 sm:p-8 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="text-lg font-black text-[#1e1e24]">ไม่สามารถเปิดหน้าชำระเงินได้</h1>
          <p className="text-sm text-[#595963]">{loadError || "ไม่พบข้อมูลการจอง"}</p>
        </div>
      </div>
    );
  }

  const statusBadge =
    booking.payment_status === "verified"
      ? { text: verifiedPaymentLabel(booking.deposit_thb, "ยืนยันรับชำระเงินแล้ว"), cls: "bg-emerald-50 text-emerald-800 border-emerald-200" }
      : booking.payment_status === "submitted"
        ? { text: "ส่งสลิปแล้ว • รอเจ้าหน้าที่ตรวจสอบ", cls: "bg-sky-50 text-sky-800 border-sky-200" }
        : booking.payment_status === "rejected"
          ? { text: "กรุณาส่งสลิปใหม่", cls: "bg-rose-50 text-rose-800 border-rose-200" }
          : { text: booking.payment_method === "cash" ? "รอชำระเงินสด" : "รอแนบสลิปโอนเงิน", cls: "bg-amber-50 text-amber-800 border-amber-200" };

  return (
    <div className="w-full max-w-3xl mx-auto space-y-6 pb-12">
      <div className="bg-white rounded-3xl border border-[#e6e2ea] p-6 sm:p-8 shadow-[0_16px_48px_rgba(88,44,131,0.06)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e6e2ea] pb-4">
          <div>
            <p className="text-xs font-bold text-[#582c83]">รหัสการจอง {booking.booking_code}</p>
            <h1 className="text-xl sm:text-2xl font-black text-[#1e1e24] mt-0.5">
              {booking.payment_method === "cash" ? "ชำระเงินสดและข้อมูลใบเสร็จ" : "แนบสลิปโอนเงินและข้อมูลใบเสร็จ"}
            </h1>
          </div>
          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border self-start sm:self-auto ${statusBadge.cls}`}>
            {statusBadge.text}
          </span>
        </div>

        {/* Booking & Amount Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-[#faf7fd] border border-[#e6e2ea] space-y-1.5 text-xs sm:text-sm">
            <p className="font-bold text-[#582c83] flex items-center gap-1.5">
              <FileText className="w-4 h-4" aria-hidden="true" />
              รายละเอียดการจอง
            </p>
            <p className="font-bold text-[#1e1e24]">{booking.activity_name}</p>
            {booking.organization_name && (
              <p className="text-[#595963]">หน่วยงาน: {booking.organization_name}</p>
            )}
            <p className="text-[#595963]">ห้อง: {booking.room_name}</p>
            <p className="text-[#595963]">
              วันเวลา: {formatEpochThai(booking.starts_at)} ({booking.days_total} วัน)
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#faf7fd] border border-[#e6e2ea] space-y-1.5 text-xs sm:text-sm">
            <p className="font-bold text-[#582c83] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              ยอดค่าใช้จ่าย
            </p>
            <div className="flex justify-between text-[#595963]">
              <span>ค่าห้อง ({booking.days_total} วัน)</span>
              <span className="font-semibold text-[#1e1e24]">{booking.room_total_thb.toLocaleString()} บาท</span>
            </div>
            <div className="flex justify-between text-[#595963]">
              <span>ค่าอาหารและเครื่องดื่ม</span>
              <span className="font-semibold text-[#1e1e24]">{booking.food_total_thb.toLocaleString()} บาท</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-[#e6e2ea] font-black text-[#1e1e24]">
              <span>ยอดรวมทั้งหมด (VAT)</span>
              <span className="text-[#582c83]">{booking.grand_total_thb.toLocaleString()} บาท</span>
            </div>
            {booking.deposit_thb > 0 && (
              <div className="flex justify-between text-amber-800 font-bold pt-1">
                <span>เงินมัดจำการจองห้อง</span>
                <span>{booking.deposit_thb.toLocaleString()} บาท</span>
              </div>
            )}
          </div>
        </div>

        {booking.payment_status === "rejected" && booking.payment_note && (
          <p className="text-xs sm:text-sm font-bold text-rose-800">เหตุผลที่ขอสลิปใหม่: {booking.payment_note}</p>
        )}
        {booking.payment_status !== "verified" && booking.deadline_text && (
          <p className="text-xs sm:text-sm font-bold text-amber-900">กำหนดชำระ: {booking.deadline_text}</p>
        )}
        {booking.payment_method === "cash" && (
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-sm text-amber-950">
            <p className="font-bold">ช่องทางชำระเงิน: เงินสด</p>
            <p>{CASH_PAYMENT_INFO}</p>
          </div>
        )}

        {/* Bank Info & Payment QR */}
        {booking.payment_method !== "cash" && (bankInfo.bank_name || bankInfo.account_number || bankInfo.account_name || bankInfo.qr_code_url) && (
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-amber-950">
            <div className="space-y-1 flex-1 min-w-0">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                ช่องทางโอนชำระเงิน
              </p>
              {bankInfo.bank_name && <p>ธนาคาร: <strong>{bankInfo.bank_name}</strong></p>}
              {bankInfo.account_name && <p>ชื่อบัญชี: <strong>{bankInfo.account_name}</strong></p>}
              {bankInfo.account_number && (
                <p>เลขที่บัญชี: <strong className="font-mono text-base break-all">{bankInfo.account_number}</strong></p>
              )}
              {bankInfo.note && <p className="text-xs text-amber-800">{bankInfo.note}</p>}
            </div>

            {bankInfo.qr_code_url && (
              <div className="flex flex-col items-center shrink-0">
                <div className="w-44 h-44 sm:w-40 sm:h-40 rounded-2xl bg-white border border-amber-200 p-2.5 flex items-center justify-center shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={bankInfo.qr_code_url}
                    alt="QR Code สำหรับโอนชำระเงิน"
                    className="max-w-full max-h-full object-contain rounded-lg"
                  />
                </div>
                <p className="text-[11px] font-medium text-amber-900 mt-1.5">สแกน QR Code เพื่อโอนชำระเงิน</p>
                <a
                  href={bankInfo.qr_code_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-[#582c83] underline min-h-[44px] inline-flex items-center px-2"
                >
                  เปิดดูภาพเต็ม / บันทึก QR
                </a>
              </div>
            )}
          </div>
        )}

        {/* Current uploaded slip */}
        {booking.payment_slip_url && (
          <div className="p-4 rounded-2xl border border-[#e6e2ea] bg-white space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-bold text-[#1e1e24]">หลักฐานการโอนที่ส่งไว้ล่าสุด</p>
              <a
                href={booking.payment_slip_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-[#582c83] underline min-h-[44px] inline-flex items-center"
              >
                เปิดดูภาพเต็ม
              </a>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={booking.payment_slip_url}
              alt="สลิปโอนเงินที่อัปโหลดแล้ว"
              className="max-h-72 rounded-xl border border-[#e6e2ea] object-contain bg-[#faf7fd]"
            />
          </div>
        )}

        {feedback && (
          <div
            role="alert"
            className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs sm:text-sm font-medium ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {booking.payment_status !== "verified" && (
          <form onSubmit={handleSubmit} className="space-y-5 pt-2 border-t border-[#e6e2ea]">
            {/* File picker + crisp preview */}
            <div className={booking.payment_method === "cash" ? "hidden" : "space-y-2"}>
              <label htmlFor="slip-file-input" className="text-xs sm:text-sm font-bold text-[#1e1e24] block">
                อัปโหลดรูปภาพสลิปการโอนเงิน <span className="text-red-500">*</span>
              </label>
              <label
                htmlFor="slip-file-input"
                className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-[#582c83]/35 bg-[#faf7fd] hover:bg-[#f5f0fa] transition-colors cursor-pointer touch-target text-center"
              >
                {isCompressing ? (
                  <Loader2 className="w-6 h-6 animate-spin text-[#582c83]" />
                ) : (
                  <ImagePlus className="w-7 h-7 text-[#582c83]" aria-hidden="true" />
                )}
                <span className="text-sm font-bold text-[#582c83]">
                  {isCompressing ? "กำลังปรับขนาดภาพให้คมชัด..." : "เลือกรูปสลิป (JPG, PNG, WebP)"}
                </span>
                <span className="text-xs text-[#595963]">
                  ระบบจะปรับขนาดอัตโนมัติ (สูงสุด 1600px, คมชัดสำหรับตัวเลขและ QR, ขนาดไม่เกิน 2 MB)
                </span>
                <input
                  id="slip-file-input"
                  type="file"
                  accept="image/*"
                  disabled={isCompressing || isSubmitting}
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {compressed && (
                <div className="p-4 rounded-2xl border border-[#582c83]/30 bg-white space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-emerald-700">
                      พร้อมอัปโหลด ({compressed.width}×{compressed.height} px)
                    </span>
                    <span className="text-[#595963]">
                      ขนาดไฟล์: {formatFileSize(compressed.originalSize)} →{" "}
                      <strong className="text-[#582c83]">{formatFileSize(compressed.compressedSize)}</strong>
                    </span>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={compressed.previewDataUrl}
                    alt="ตัวอย่างสลิปก่อนอัปโหลด"
                    className="max-h-72 rounded-xl border border-[#e6e2ea] object-contain mx-auto bg-[#faf7fd]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="payment-note" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                {booking.payment_method === "cash" ? "หมายเหตุ (ถ้ามี)" : "หมายเหตุการโอนเงิน (ถ้ามี)"}
              </label>
              <input
                id="payment-note"
                type="text"
                maxLength={500}
                placeholder={booking.payment_method === "cash" ? "" : `เช่น โอนจากบัญชี xxx เวลา 10:15 น.${booking.deposit_thb > 0 ? " (เงินมัดจำ)" : ""}`}
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                className={INPUT_CLS}
              />
            </div>

            {/* Receipt / Invoice section */}
            <div className="p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf7fd] space-y-3">
              <label className="flex items-center gap-3 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={wantsInvoice}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setWantsInvoice(checked);
                    if (checked && !invoiceName.trim()) {
                      setInvoiceName((booking.organization_name || booking.coordinator_name || "").trim());
                    }
                  }}
                  className="w-5 h-5 accent-[#582c83]"
                />
                <span className="text-sm font-bold text-[#1e1e24] flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-[#582c83]" aria-hidden="true" />
                  ต้องการใบเสร็จรับเงิน
                </span>
              </label>

              {wantsInvoice && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#e6e2ea]">
                  <div className="sm:col-span-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="pay-inv-name" className="text-xs font-bold text-[#1e1e24]">
                        ชื่อสำหรับออกใบเสร็จ <span className="text-red-500">*</span>
                      </label>
                      {(booking.organization_name || booking.coordinator_name) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {booking.organization_name && (
                            <button
                              type="button"
                              onClick={() => setInvoiceName(booking.organization_name || "")}
                              className="px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg border border-[#e6e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#582c83] cursor-pointer transition-colors"
                            >
                              ใช้ชื่อหน่วยงาน
                            </button>
                          )}
                          {booking.coordinator_name && (
                            <button
                              type="button"
                              onClick={() => setInvoiceName(booking.coordinator_name || "")}
                              className="px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg border border-[#e6e2ea] bg-white hover:bg-[#f5f0fa] text-xs font-bold text-[#582c83] cursor-pointer transition-colors"
                            >
                              ใช้ชื่อผู้ประสานงาน
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <input
                      id="pay-inv-name"
                      type="text"
                      maxLength={200}
                      value={invoiceName}
                      onChange={(e) => setInvoiceName(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="pay-inv-addr" className="text-xs font-bold text-[#1e1e24]">
                      ที่อยู่ <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      id="pay-inv-addr"
                      rows={2}
                      maxLength={500}
                      value={invoiceAddress}
                      onChange={(e) => setInvoiceAddress(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pay-inv-tax" className="text-xs font-bold text-[#1e1e24]">
                      เลขประจำตัวผู้เสียภาษี / เลขบัตรประชาชน (13 หลัก) <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="pay-inv-tax"
                      type="text"
                      maxLength={13}
                      inputMode="numeric"
                      value={invoiceTaxId}
                      onChange={(e) => setInvoiceTaxId(e.target.value.replace(/\D/g, ""))}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pay-inv-branch" className="text-xs font-bold text-[#1e1e24]">
                      สาขา (ถ้ามี)
                    </label>
                    <input
                      id="pay-inv-branch"
                      type="text"
                      maxLength={100}
                      placeholder="เช่น สำนักงานใหญ่ หรือ 00001 (เว้นว่างถ้าไม่มีสาขา)"
                      value={invoiceBranch}
                      onChange={(e) => setInvoiceBranch(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isCompressing}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] text-white font-bold text-sm sm:text-base touch-target shadow-md disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>กำลังอัปโหลดและบันทึกสลิป...</span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5" />
                  <span>{booking.payment_method === "cash" ? "บันทึกข้อมูลใบเสร็จ" : "ส่งสลิปยืนยันการชำระเงิน"}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px]">
          <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
        </div>
      }
    >
      <PayPageContent />
    </Suspense>
  );
}
