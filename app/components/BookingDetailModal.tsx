"use client";

/** Full booking view. Admin/superadmin manage from here. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookingStatus, lunchHeadcountForItem, isMeetingTypeAllowedForRoom, getRoomName, resolveRoomRateTier, baseBookingCode } from "@/lib/types";
import { AdminEditBookingModal } from "@/app/components/AdminEditBookingModal";
import { actionLabel } from "@/app/components/AuditPanel";
import { useAlertDialog, type AlertDialogOptions } from "@/app/components/AlertDialog";
import { menusDiffer, groupFoodTotal } from "@/lib/day-menu";
import { formatSetupTime, formatDietSummary, formatSnackTimes, formatFoodAudience, onlineMeetingPlatformName, onlineMeetingUrl, parseExtraDetails, formatLunchDietBreakdown, verifiedPaymentLabel } from "@/lib/booking-extras";
import { CheckCircle, XCircle, Clock, AlertTriangle, Loader2, X, Users, Trash2, Building2, Link2, Check, Pencil, ExternalLink } from "lucide-react";

const STATUS_CONFIG: Record<BookingStatus, { label: string; bg: string; text: string; border: string; dot: string; pulse: boolean }> = {
  pending: { label: "รอการอนุมัติ", bg: "bg-amber-50", text: "text-amber-900", border: "border-amber-300", dot: "bg-amber-500", pulse: true },
  approved: { label: "อนุมัติแล้ว", bg: "bg-emerald-50", text: "text-emerald-900", border: "border-emerald-300", dot: "bg-emerald-500", pulse: false },
  rejected: { label: "ไม่อนุมัติ", bg: "bg-rose-50", text: "text-rose-900", border: "border-rose-300", dot: "bg-rose-500", pulse: false },
  cancelled: { label: "ยกเลิก", bg: "bg-gray-100", text: "text-gray-700", border: "border-gray-300", dot: "bg-gray-400", pulse: false },
};

const PAYMENT_BADGE_CONFIG: Record<string, { label: string; modalLabel: string; cls: string }> = {
  verified: { label: "ชำระเงินแล้ว", modalLabel: "ยืนยันรับชำระเงินแล้ว", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  submitted: { label: "รอตรวจสลิป", modalLabel: "ส่งสลิปแล้ว • รอตรวจสอบ", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  rejected: { label: "ขอสลิปใหม่", modalLabel: "ขอสลิปใหม่", cls: "bg-rose-50 text-rose-800 border-rose-200" },
  unpaid: { label: "รอชำระเงิน", modalLabel: "รอชำระเงิน", cls: "bg-amber-50 text-amber-800 border-amber-200" },
};

function bookingHasPaymentDue(b: any): boolean {
  return ((b?.room_fee_thb || 0) * (b?.days_total || 1) + groupFoodTotal(b) + (b?.deposit_thb || 0)) > 0;
}

function formatThaiDate(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const bangkok = new Date(d.getTime() + 7 * 3600 * 1000);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${bangkok.getUTCDate()} ${months[bangkok.getUTCMonth()]} ${bangkok.getUTCFullYear() + 543}`;
}

function formatThaiTime(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const bangkok = new Date(d.getTime() + 7 * 3600 * 1000);
  const h = String(bangkok.getUTCHours()).padStart(2, "0");
  const m = String(bangkok.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m} น.`;
}

const MEETING_TYPE_LABELS: Record<string, string> = {
  seminar: "อบรมสัมมนาทั่วไป",
  small_group: "อบรมสัมมนาทั่วไป",
  wedding: "จัดเลี้ยงและงานแต่งงาน",
  internal: "หน่วยงานภายในมหาวิทยาลัย (ฟรี)",
};

/** Admin/superadmin: change the event type of a pending booking (room fee + deposit are recomputed server-side). */
function MeetingTypeEditor({
  booking,
  disabled,
  onApply,
}: {
  booking: any;
  disabled: boolean;
  onApply: (newType: string) => void;
}) {
  const current = booking.meeting_type === "small_group" ? "seminar" : booking.meeting_type;
  const [value, setValue] = useState<string>(current);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
      <label htmlFor="admin-meeting-type" className="sr-only">เปลี่ยนประเภทงาน</label>
      <select
        id="admin-meeting-type"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={disabled}
        className="flex-1 px-3 py-2 rounded-xl border border-[#e6e2ea] bg-white text-xs font-medium touch-target"
      >
        <option value="seminar">{MEETING_TYPE_LABELS.seminar}</option>
        {isMeetingTypeAllowedForRoom(booking.room_id, "wedding") && (
          <option value="wedding">{MEETING_TYPE_LABELS.wedding}</option>
        )}
        <option value="internal">{MEETING_TYPE_LABELS.internal}</option>
      </select>
      <button
        type="button"
        disabled={disabled || value === current}
        onClick={() => onApply(value)}
        className="px-4 py-2 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold touch-target disabled:opacity-50 transition-colors"
      >
        เปลี่ยนประเภทงาน
      </button>
    </div>
  );
}

const actionBtn = "min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 touch-target transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

export default function BookingDetailModal({
  code,
  role,
  adminHref,
  onClose,
  onChanged,
}: {
  code: string;
  role: string;
  /** Shortcut to this booking in /admin; only popups opened outside /admin pass it. */
  adminHref?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const rawDialog = useAlertDialog();
  const busy = useRef(false);
  // While a confirm/alert is open, Escape belongs to it
  const guard = async (run: () => Promise<boolean>) => {
    busy.current = true;
    try {
      return await run();
    } finally {
      busy.current = false;
    }
  };
  const dialog = {
    confirm: (o: AlertDialogOptions) => guard(() => rawDialog.confirm(o)),
    alert: (o: AlertDialogOptions) => guard(() => rawDialog.alert(o)),
  };

  const [selectedBookingDetails, setSelectedBookingDetails] = useState<any>(null);
  const [loadError, setLoadError] = useState("");
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [paymentActionNote, setPaymentActionNote] = useState("");
  const [isGeneratingPayLink, setIsGeneratingPayLink] = useState(false);
  const [copiedPayLinkId, setCopiedPayLinkId] = useState<string | null>(null);
  const [editingBooking, setEditingBooking] = useState<any>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const canManage = (role === "admin" || role === "superadmin");
  const isSuper = role === "superadmin";
  const canEditBooking = (b: { status: string }) => b.status === "pending" || (b.status === "approved" && isSuper);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/bookings?search=${encodeURIComponent(code)}&page=1`);
      const data = (await res.json().catch(() => null)) as { bookings?: any[]; error?: string } | null;
      const match = data?.bookings?.find((b) => baseBookingCode(b.booking_code) === code);
      if (!res.ok || !match) throw new Error(data?.error || "ไม่สามารถดึงรายละเอียดรายการจองได้");
      setSelectedBookingDetails(match);
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "ไม่สามารถดึงรายละเอียดรายการจองได้");
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = () => {
    if (!isProcessingAction) onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !busy.current && !editingBooking && !isProcessingAction) onClose();
    };
    document.addEventListener("keydown", onKey, true); // capture: runs before an open confirm box
    return () => document.removeEventListener("keydown", onKey, true);
  }, [editingBooking, isProcessingAction, onClose]);

  const fail = (title: string, message: string) => dialog.alert({ title, message, tone: "danger", confirmLabel: "รับทราบ", cancelLabel: "" });

  /** One write, then reload the record so the buttons match the new state. */
  const send = async (url: string, init: RequestInit, failTitle: string) => {
    setIsProcessingAction(true);
    try {
      const res = await fetch(url, init);
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        await fail(failTitle, `${data?.error || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์"} (รหัส ${res.status})`);
        await load();
        onChanged();
        return false;
      }
      return true;
    } catch {
      await fail("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบสถานะก่อนลองใหม่");
      return false;
    } finally {
      setIsProcessingAction(false);
    }
  };
  const jsonPatch = (body: unknown): RequestInit => ({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const refresh = async () => {
    await load();
    onChanged();
  };

  const changeStatus = async (to: BookingStatus, reason?: string) => {
    const b = selectedBookingDetails;
    if (await send(`/api/bookings/${b.id}/status`, jsonPatch({ from_status: b.status, to_status: to, reason }), "ไม่สามารถปรับสถานะได้")) {
      setRejecting(false);
      setRejectReason("");
      await refresh();
    }
  };

  const approve = async () => {
    const b = selectedBookingDetails;
    let bankWarning = "";
    if (bookingHasPaymentDue(b) && b.payment_method !== "cash" && isSuper) {
      setIsProcessingAction(true);
      try {
        const res = await fetch("/api/admin/email-settings");
        const cfg = res.ok ? ((await res.json().catch(() => null)) as any) : null;
        if (cfg && cfg.email_notify_enabled !== false && !cfg.bank_info?.account_number?.trim() && !cfg.bank_info?.qr_code_url?.trim()) {
          bankWarning = "\n\n⚠️ ยังไม่ได้ตั้งค่าเลขที่บัญชีหรือ QR Code รับโอนเงิน อีเมลอนุมัติจะไม่แสดงช่องทางโอนเงิน";
        }
      } catch {
        // never block approval on a settings fetch error
      } finally {
        setIsProcessingAction(false);
      }
    }
    const ok = await dialog.confirm({
      title: "ยืนยันการอนุมัติการจอง",
      message: `อนุมัติ ${code} (${b.activity_name}) ระบบจะแจ้งเตือนเข้ากลุ่ม LINE และ Telegram ทันที และเรียกคืนข้อความที่ส่งไปแล้วไม่ได้${bankWarning}`,
      tone: "info",
      confirmLabel: "ยืนยันอนุมัติ",
    });
    if (ok) await changeStatus("approved");
  };

  const reject = async () => {
    if (selectedBookingDetails.status === "approved") {
      const ok = await dialog.confirm({
        title: "ไม่อนุมัติรายการที่อนุมัติไปแล้ว",
        message: `ยกเลิกผลอนุมัติของ ${code} และเปลี่ยนกลับไม่ได้ ระบบไม่ส่งอีเมลแจ้งผู้จอง กรุณาติดต่อผู้จองเอง`,
        tone: "danger",
        confirmLabel: "ยืนยันไม่อนุมัติ",
      });
      if (!ok) return;
    }
    await changeStatus("rejected", rejectReason.trim());
  };

  const cancelBooking = async () => {
    const wasApproved = selectedBookingDetails.status === "approved";
    const ok = await dialog.confirm({
      title: "ยืนยันการยกเลิกการจอง",
      message: `ยกเลิก ${code} แล้วเปลี่ยนกลับไม่ได้ ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน)`,
      tone: "danger",
      confirmLabel: "ยืนยันยกเลิก",
    });
    if (ok) await changeStatus("cancelled", wasApproved ? "ผู้ดูแลยกเลิกหลังการอนุมัติ" : "ยกเลิกคำขอ");
  };

  const handleChangeMeetingType = async (booking: any, newType: string) => {
    const ok = await dialog.confirm({
      title: "ยืนยันการเปลี่ยนประเภทงาน",
      message: `เปลี่ยนเป็น "${MEETING_TYPE_LABELS[newType] ?? newType}" ระบบจะคำนวณค่าห้องและเงินมัดจำใหม่ทุกวันของการจองนี้ และบันทึกลงประวัติ ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน) และเรียกคืนข้อความที่ส่งแล้วไม่ได้`,
      confirmLabel: "ยืนยันเปลี่ยน",
    });
    if (ok && (await send(`/api/bookings/${booking.id}/meeting-type`, jsonPatch({ meeting_type: newType }), "ไม่สามารถเปลี่ยนประเภทงานได้"))) {
      await refresh();
    }
  };

  const remove = async (booking: any) => {
    const ok = await dialog.confirm({
      title: "ยืนยันการลบรายการจองถาวร",
      message: `ลบรายการ ${booking.booking_code} (${booking.activity_name}) ออกจากระบบถาวร กู้คืนไม่ได้ และรายการนี้จะหายจากสถิติและรายงานด้วย`,
      tone: "danger",
      confirmLabel: "ยืนยันลบถาวร",
    });
    if (ok && (await send(`/api/admin/bookings/${booking.id}`, { method: "DELETE" }, "ไม่สามารถลบรายการได้"))) {
      onChanged();
      onClose();
    }
  };

  if (!selectedBookingDetails) {
    return (
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="รายละเอียดรายการจอง" onClick={onClose}>
        <div className="bg-white rounded-2xl p-6 max-w-sm w-full text-center space-y-3" onClick={(e) => e.stopPropagation()}>
          {loadError ? (
            <p role="alert" className="text-sm font-semibold text-rose-700">{loadError}</p>
          ) : (
            <Loader2 className="w-6 h-6 animate-spin text-[#582c83] mx-auto" aria-label="กำลังโหลด" />
          )}
          <button type="button" onClick={onClose} className={`${actionBtn} border border-[#e6e2ea]`}>ปิดหน้าต่าง</button>
        </div>
      </div>
    );
  }

  const status: BookingStatus = selectedBookingDetails.status;
  const paid = Boolean(selectedBookingDetails.payment_slip_uploaded_at) || selectedBookingDetails.payment_status === "verified";
  const canReject = status === "pending" || (status === "approved" && isSuper && !paid);
  const statusCfg = STATUS_CONFIG[selectedBookingDetails.status as BookingStatus] ?? STATUS_CONFIG.pending;
  const modalDays = selectedBookingDetails.days_total > 1 ? selectedBookingDetails.days_total : 1;
  const isHalfDayBooking =
    selectedBookingDetails.starts_at && selectedBookingDetails.ends_at
      ? resolveRoomRateTier(selectedBookingDetails.ends_at - selectedBookingDetails.starts_at) === "half_day"
      : false;
  const roomTierText = isHalfDayBooking ? "ครึ่งวัน" : "เต็มวัน";
  const modalRoomTotal = (selectedBookingDetails.room_fee_thb || 0) * modalDays;
  const modalFoodTotal = groupFoodTotal(selectedBookingDetails);
  const modalGrandTotal = modalRoomTotal + modalFoodTotal;

  return (
    <>
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 lg:p-5 animate-in fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-modal-title"
          onClick={close}
        >
          <div
            className="bg-white sm:rounded-3xl w-full h-[100dvh] sm:h-auto sm:w-[94vw] lg:w-[96vw] max-w-6xl sm:max-h-[92dvh] lg:h-[92vh] [@media(max-height:600px)]:overflow-y-auto border border-[#e6e2ea] shadow-[0_25px_60px_rgba(88,44,131,0.22)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#e6e2ea] bg-[#faf7fd] space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id="booking-detail-modal-title" className="font-black text-base sm:text-lg text-[#1e1e24]">
                      รายละเอียดรายการจอง
                    </h3>
                    <span className="font-mono text-xs sm:text-sm text-[#582c83] font-bold bg-white border border-[#582c83]/20 px-2.5 py-0.5 rounded-lg">
                      {selectedBookingDetails.booking_code}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusCfg.bg} ${statusCfg.text} ${statusCfg.border}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                      {statusCfg.label}
                    </span>
                  </div>
                  <p className="font-extrabold text-sm sm:text-base text-[#1e1e24] break-words">
                    {selectedBookingDetails.activity_name}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#595963] font-medium">
                    <span className="inline-flex items-center gap-1.5 text-[#582c83] font-bold">
                      <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {getRoomName(selectedBookingDetails.room_id)}
                    </span>
                    <span className="text-gray-300 hidden sm:inline">•</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-[#582c83]" aria-hidden="true" />
                      {formatThaiDate(selectedBookingDetails.starts_at)}
                      {modalDays > 1 ? ` – ${formatThaiDate(selectedBookingDetails.starts_at + (modalDays - 1) * 86400)} (${modalDays} วัน)` : ""}{" "}
                      ({formatThaiTime(selectedBookingDetails.starts_at)} – {formatThaiTime(selectedBookingDetails.ends_at)}{modalDays > 1 ? " ทุกวัน" : ""})
                    </span>
                    <span className="text-gray-300 hidden sm:inline">•</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 shrink-0 text-[#582c83]" aria-hidden="true" />
                      ผู้เข้าร่วม {selectedBookingDetails.attendees_count} + เจ้าหน้าที่ {selectedBookingDetails.staff_count} = รวม {selectedBookingDetails.attendees_count + selectedBookingDetails.staff_count} คน
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="ปิดหน้าต่าง"
                  disabled={isProcessingAction}
                  onClick={close}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 flex items-center justify-center text-[#595963] shrink-0 touch-target cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body (2 Columns on Desktop, 1 Column on Mobile) */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 [@media(max-height:600px)]:flex-none [@media(max-height:600px)]:overflow-visible">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
                {/* Left Column: Financial, Meeting Type, Organization/Extra, Payment */}
                <div className="lg:col-span-5 space-y-4 min-w-0">
                  {/* Financial Summary */}
                  {selectedBookingDetails.room_fee_thb ? (
                    <div className="p-4 bg-[#faf7fd] rounded-2xl border border-[#e6e2ea] space-y-2.5 text-sm">
                      <h4 className="font-bold text-[#582c83]">สรุปยอดค่าบริการ</h4>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-[#595963]">
                          {modalDays > 1
                            ? `ค่าห้อง (${roomTierText} ${selectedBookingDetails.room_fee_thb.toLocaleString()} × ${modalDays} วัน):`
                            : `ค่าห้อง (${roomTierText}):`}
                        </span>
                        <span className="font-bold text-[#1e1e24] shrink-0">{modalRoomTotal.toLocaleString()} บาท</span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-amber-800 font-medium">เงินมัดจำการจองห้อง:</span>
                        <span className="font-bold text-amber-700 shrink-0">
                          {(selectedBookingDetails.deposit_thb || 0).toLocaleString()} บาท{modalDays > 1 ? " (ครั้งเดียว)" : ""}
                        </span>
                      </div>
                      {modalFoodTotal > 0 && (
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-[#595963]">
                            {modalDays > 1
                              ? menusDiffer(selectedBookingDetails.day_menus)
                                ? `ค่าอาหารและเครื่องดื่ม (รวม ${modalDays} วัน):`
                                : `ค่าอาหารและเครื่องดื่ม (${selectedBookingDetails.total_price_thb.toLocaleString()} × ${modalDays} วัน):`
                              : "ค่าอาหารและเครื่องดื่ม:"}
                          </span>
                          <span className="font-bold text-[#1e1e24] shrink-0">{modalFoodTotal.toLocaleString()} บาท</span>
                        </div>
                      )}
                      <div className="pt-2.5 border-t border-[#e6e2ea] flex justify-between items-center gap-2 text-base font-black">
                        <span className="text-[#1e1e24]">ยอดรวมทั้งสิ้น (รวม VAT):</span>
                        <span className="text-[#582c83] shrink-0">{modalGrandTotal.toLocaleString()} บาท</span>
                      </div>
                    </div>
                  ) : null}

                  {/* Event type (admin/superadmin can correct it while pending) */}
                  <div className="space-y-2.5 p-4 rounded-2xl border border-[#e6e2ea] bg-white text-sm">
                    <p>
                      <span className="font-bold text-[#582c83]">ประเภทงาน:</span>{" "}
                      <span className="font-semibold text-[#1e1e24]">{MEETING_TYPE_LABELS[selectedBookingDetails.meeting_type] ?? selectedBookingDetails.meeting_type}</span>
                    </p>
                    {selectedBookingDetails.meeting_type === "internal" && selectedBookingDetails.status === "pending" && (
                      <p className="text-xs sm:text-sm text-amber-800">ตรวจสอบว่าเป็นหน่วยงานภายในจริง หากไม่ใช่ให้เปลี่ยนเป็นอัตราปกติ</p>
                    )}
                    {canManage && selectedBookingDetails.status === "pending" && (
                      <MeetingTypeEditor
                        key={selectedBookingDetails.id}
                        booking={selectedBookingDetails}
                        disabled={isProcessingAction}
                        onApply={(t) => handleChangeMeetingType(selectedBookingDetails, t)}
                      />
                    )}
                    {selectedBookingDetails.terms_accepted_at ? (
                      <p className="text-xs sm:text-sm text-[#595963]">
                        ยอมรับเงื่อนไข/PDPA เมื่อ {formatThaiDate(selectedBookingDetails.terms_accepted_at)} {formatThaiTime(selectedBookingDetails.terms_accepted_at)} (เวอร์ชัน {selectedBookingDetails.terms_version})
                      </p>
                    ) : (
                      <p className="text-xs sm:text-sm text-gray-500 italic">ไม่มีบันทึกการยอมรับเงื่อนไข (การจองก่อนเริ่มใช้ระบบเงื่อนไข)</p>
                    )}
                  </div>

                  {/* Organization / invoice / setup / special requests */}
                  {(() => {
                    const d = selectedBookingDetails;
                    const setup = formatSetupTime(d);
                    const diet = formatDietSummary(d);
                    const snack = formatSnackTimes(d);
                    const onlineName = onlineMeetingPlatformName(d);
                    const onlineLink = onlineMeetingUrl(d);
                    return (
                      <div className="space-y-2 p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf8fd] text-sm break-words">
                        <h4 className="font-bold text-[#582c83]">ผู้ประสานงานและหน่วยงาน</h4>
                        <p><span className="text-[#595963]">ผู้ประสานงาน:</span> <span className="font-semibold">{d.coordinator_name}</span></p>
                        {d.coordinator_phone && (
                          <p>
                            <span className="text-[#595963]">โทร:</span>{" "}
                            <a href={`tel:${d.coordinator_phone}`} className="font-semibold text-[#582c83] underline relative before:absolute before:-inset-3.5 before:content-['']">{d.coordinator_phone}</a>
                          </p>
                        )}
                        {d.coordinator_line_id && <p className="break-all"><span className="text-[#595963]">LINE:</span> {d.coordinator_line_id}</p>}
                        {d.project_name && <p><span className="text-[#595963]">โครงการ:</span> {d.project_name}</p>}
                        {d.organization_name && <p><span className="text-[#595963]">หน่วยงาน:</span> <span className="font-semibold">{d.organization_name}</span></p>}
                        {d.coordinator_email && <p className="break-all"><span className="text-[#595963]">อีเมล:</span> {d.coordinator_email}</p>}
                        {onlineName && (
                          <p className="break-all">
                            <span className="text-[#595963]">ประชุมออนไลน์:</span> <span className="font-semibold">{onlineName}</span>
                            {onlineLink ? (
                              <>
                                {" – "}
                                <a href={onlineLink} target="_blank" rel="noopener noreferrer" className="text-[#582c83] underline relative before:absolute before:-inset-3.5 before:content-['']">{onlineLink}</a>
                              </>
                            ) : null}
                          </p>
                        )}
                        {setup && <p><span className="text-[#595963]">เข้าจัดเตรียม/ซ้อม:</span> {setup}</p>}
                        {snack && <p><span className="text-[#595963]">เสิร์ฟอาหารว่าง:</span> {snack}</p>}
                        {diet && <p><span className="text-[#595963]">อาหารพิเศษ:</span> {diet}</p>}
                        {formatFoodAudience(d) && <p><span className="text-[#595963]">จัดอาหารให้:</span> {formatFoodAudience(d)}</p>}
                        {!menusDiffer(d.day_menus) && (() => {
                          const dietObj = parseExtraDetails(d.extra_details)?.diet;
                          const lunchHeadcount = Array.isArray(d.items)
                            ? d.items.reduce(
                                (sum: number, it: { item_code: string; quantity: number }) =>
                                  sum + lunchHeadcountForItem(it.item_code, it.quantity),
                                0
                              )
                            : 0;
                          const breakdown = formatLunchDietBreakdown(lunchHeadcount, dietObj);
                          return breakdown ? (
                            <p className="font-semibold text-emerald-800">
                              <span className="text-[#595963] font-normal">ยอดจัดเตรียมอาหารกลางวัน:</span> {breakdown}
                            </p>
                          ) : null;
                        })()}
                        {d.invoice_requested ? (
                          <div className="pt-2 mt-2 border-t border-[#e6e2ea] space-y-1">
                            <p className="font-bold text-[#1e1e24]">ออกใบเสร็จรับเงินในนาม</p>
                            <p>{d.invoice_name}{d.invoice_branch ? ` (${d.invoice_branch})` : ""}</p>
                            <p className="text-[#595963] whitespace-pre-line">{d.invoice_address}</p>
                            <p className="text-[#595963]">เลขผู้เสียภาษี: <span className="font-mono">{d.invoice_tax_id}</span></p>
                          </div>
                        ) : null}
                      </div>
                    );
                  })()}

                  {/* Payment Slip & Verification */}
                  {(() => {
                    const hasPaymentDue = bookingHasPaymentDue(selectedBookingDetails);
                    const canManagePayLink =
                      canManage && selectedBookingDetails.status === "approved" && hasPaymentDue;
                    const canVerifyPayment =
                      canManage &&
                      selectedBookingDetails.status === "approved" &&
                      (hasPaymentDue || Boolean(selectedBookingDetails.payment_slip_url));
                    const showPaymentSection =
                      selectedBookingDetails.payment_slip_url ||
                      (selectedBookingDetails.payment_status && selectedBookingDetails.payment_status !== "unpaid") ||
                      canManagePayLink;
                    if (!showPaymentSection) return null;
                    const modalPayCfg = PAYMENT_BADGE_CONFIG[selectedBookingDetails.payment_status || "unpaid"] ?? PAYMENT_BADGE_CONFIG.unpaid;
                    return (
                    <div className="space-y-3 p-4 rounded-2xl border border-[#e6e2ea] bg-white text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-bold text-[#582c83]">{selectedBookingDetails.payment_method === "cash" ? "การชำระเงิน (เงินสด)" : "หลักฐานการชำระเงิน (สลิปโอนเงิน)"}</h4>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${modalPayCfg.cls}`}
                        >
                          {selectedBookingDetails.payment_status === "verified" ? verifiedPaymentLabel(selectedBookingDetails.deposit_thb, modalPayCfg.modalLabel) : modalPayCfg.modalLabel}
                        </span>
                      </div>

                      {canManagePayLink && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isGeneratingPayLink}
                            onClick={async () => {
                              setIsGeneratingPayLink(true);
                              try {
                                let payToken = selectedBookingDetails.payment_token as string | undefined;
                                let payUrl = payToken
                                  ? `${window.location.origin}/pay?token=${encodeURIComponent(payToken)}`
                                  : "";
                                if (!payUrl) {
                                  const res = await fetch(`/api/admin/bookings/${selectedBookingDetails.id}/payment`, {
                                    method: "POST",
                                  });
                                  const data = (await res.json().catch(() => ({}))) as any;
                                  if (!res.ok || !data.payment_token) {
                                    throw new Error(data.error || "สร้างลิงก์ชำระเงินไม่สำเร็จ");
                                  }
                                  payToken = data.payment_token;
                                  payUrl = data.pay_url || `${window.location.origin}/pay?token=${encodeURIComponent(data.payment_token)}`;
                                  setSelectedBookingDetails((prev: any) =>
                                    prev ? { ...prev, payment_token: payToken } : prev
                                  );
                                }
                                try {
                                  await navigator.clipboard.writeText(payUrl);
                                  setCopiedPayLinkId(selectedBookingDetails.id);
                                  setTimeout(() => {
                                    setCopiedPayLinkId((curr) => (curr === selectedBookingDetails.id ? null : curr));
                                  }, 2500);
                                } catch {
                                  await dialog.alert({
                                    title: selectedBookingDetails.payment_method === "cash" ? "ลิงก์ข้อมูลใบเสร็จ" : "ลิงก์แนบสลิปและใบเสร็จ",
                                    message: payUrl,
                                    tone: "info",
                                    confirmLabel: "ปิด",
                                    cancelLabel: "",
                                  });
                                }
                              } catch (err) {
                                await dialog.alert({
                                  title: "เกิดข้อผิดพลาด",
                                  message: err instanceof Error ? err.message : "สร้างลิงก์ชำระเงินไม่สำเร็จ",
                                  tone: "danger",
                                  confirmLabel: "รับทราบ",
                                  cancelLabel: "",
                                });
                              } finally {
                                setIsGeneratingPayLink(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-[#faf7fd] hover:bg-[#f2eaf9] text-[#582c83] text-xs sm:text-sm font-bold touch-target disabled:opacity-50 cursor-pointer transition-colors"
                          >
                            {copiedPayLinkId === selectedBookingDetails.id ? (
                              <>
                                <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                                <span>คัดลอกลิงก์แล้ว</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="w-4 h-4" aria-hidden="true" />
                                <span>{isGeneratingPayLink ? "กำลังสร้างลิงก์..." : selectedBookingDetails.payment_method === "cash" ? "คัดลอกลิงก์ข้อมูลใบเสร็จ" : "คัดลอกลิงก์แนบสลิป/ใบเสร็จ"}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {selectedBookingDetails.payment_note && (
                        <p className="text-xs sm:text-sm text-[#595963] break-words">หมายเหตุ: {selectedBookingDetails.payment_note}</p>
                      )}

                      {selectedBookingDetails.payment_slip_url && (
                        <div className="space-y-2">
                          <a
                            href={selectedBookingDetails.payment_slip_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block max-w-full rounded-2xl border border-[#e6e2ea] overflow-hidden bg-[#faf7fd]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={selectedBookingDetails.payment_slip_url}
                              alt="สลิปโอนเงิน"
                              className="max-h-72 max-w-full object-contain"
                            />
                          </a>
                        </div>
                      )}

                      {canVerifyPayment && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={paymentActionNote}
                            onChange={(e) => setPaymentActionNote(e.target.value)}
                            maxLength={500}
                            aria-label={selectedBookingDetails.payment_method === "cash" ? "หมายเหตุการชำระเงิน" : "หมายเหตุการชำระเงิน หรือเหตุผลขอสลิปใหม่"}
                            placeholder={selectedBookingDetails.payment_method === "cash" ? "หมายเหตุการชำระเงิน (เช่น เลขที่ใบเสร็จ)" : "หมายเหตุการชำระเงิน / เหตุผลขอสลิปใหม่ (เช่น สลิปไม่ชัด)"}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-sm text-[#1e1e24] placeholder:text-[#8e8e99] focus:outline-none focus:ring-2 focus:ring-[#582c83] min-h-[44px]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isProcessingAction || selectedBookingDetails.payment_status === "verified"}
                              onClick={async () => {
                                setIsProcessingAction(true);
                                try {
                                  const note = paymentActionNote.trim();
                                  const res = await fetch(`/api/admin/bookings/${selectedBookingDetails.id}/payment`, {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      payment_status: "verified",
                                      ...(note ? { payment_note: note } : {}),
                                    }),
                                  });
                                  const data = (await res.json().catch(() => ({}))) as any;
                                  if (!res.ok) throw new Error(data.error || "อัปเดตไม่สำเร็จ");
                                  setSelectedBookingDetails((prev: any) =>
                                    prev
                                      ? {
                                          ...prev,
                                          payment_status: "verified",
                                          payment_note: data.payment_note ?? (prev.payment_status === "rejected" ? null : prev.payment_note),
                                          payment_verified_at: data.payment_verified_at ?? prev.payment_verified_at,
                                        }
                                      : prev
                                  );
                                  setPaymentActionNote("");
                                  onChanged();
                                } catch (err) {
                                  await dialog.alert({
                                    title: "เกิดข้อผิดพลาด",
                                    message: err instanceof Error ? err.message : "อัปเดตไม่สำเร็จ",
                                    tone: "danger",
                                    confirmLabel: "รับทราบ",
                                    cancelLabel: "",
                                  });
                                } finally {
                                  setIsProcessingAction(false);
                                }
                              }}
                              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold touch-target disabled:opacity-50 cursor-pointer"
                            >
                              {selectedBookingDetails.payment_method === "cash" ? "รับเงินสดแล้ว" : "ยืนยันรับชำระเงิน"}
                            </button>
                            {selectedBookingDetails.payment_method !== "cash" && (selectedBookingDetails.payment_slip_url ||
                              selectedBookingDetails.payment_status === "submitted" ||
                              selectedBookingDetails.payment_status === "verified") && (
                              <button
                                type="button"
                                disabled={isProcessingAction}
                                onClick={async () => {
                                  const reason = paymentActionNote.trim();
                                  if (!reason) {
                                    await dialog.alert({
                                      title: "กรุณาระบุเหตุผล",
                                      message: "กรุณากรอกเหตุผลที่ขอสลิปใหม่ (เช่น สลิปไม่ชัด หรือยอดโอนไม่ครบ) เพื่อแสดงให้ผู้จองเห็น",
                                      tone: "info",
                                      confirmLabel: "รับทราบ",
                                      cancelLabel: "",
                                    });
                                    return;
                                  }
                                  setIsProcessingAction(true);
                                  try {
                                    const res = await fetch(`/api/admin/bookings/${selectedBookingDetails.id}/payment`, {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ payment_status: "rejected", payment_note: reason }),
                                    });
                                    const data = (await res.json().catch(() => ({}))) as any;
                                    if (!res.ok) throw new Error(data.error || "อัปเดตไม่สำเร็จ");
                                    setSelectedBookingDetails((prev: any) =>
                                      prev
                                        ? {
                                            ...prev,
                                            payment_status: "rejected",
                                            payment_note: data.payment_note ?? reason,
                                            payment_verified_at: null,
                                          }
                                        : prev
                                    );
                                    setPaymentActionNote("");
                                    onChanged();
                                    await dialog.alert({
                                      title: "บันทึกคำขอสลิปใหม่แล้ว",
                                      message: "ระบบไม่ได้ส่งอีเมลแจ้ง กรุณาคัดลอกลิงก์แนบสลิปส่งให้ผู้จองเอง",
                                      tone: "info",
                                      confirmLabel: "รับทราบ",
                                      cancelLabel: "",
                                    });
                                  } catch (err) {
                                    await dialog.alert({
                                      title: "เกิดข้อผิดพลาด",
                                      message: err instanceof Error ? err.message : "อัปเดตไม่สำเร็จ",
                                      tone: "danger",
                                      confirmLabel: "รับทราบ",
                                      cancelLabel: "",
                                    });
                                  } finally {
                                    setIsProcessingAction(false);
                                  }
                                }}
                                className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-bold touch-target disabled:opacity-50 cursor-pointer"
                              >
                                ขอสลิปใหม่
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })()}
                </div>

                {/* Right Column: Food items, Equipment & Notes, Status History */}
                <div className="lg:col-span-7 space-y-4 min-w-0">
                  {/* Food items */}
                  <div className="space-y-2.5 p-4 rounded-2xl border border-[#e6e2ea] bg-white">
                    <h4 className="font-bold text-sm text-[#582c83]">รายการอาหารและเครื่องดื่ม</h4>
                    {menusDiffer(selectedBookingDetails.day_menus) ? (
                      <div className="space-y-3">
                        {selectedBookingDetails.day_menus.map((m: any) => (
                          <div key={m.day_index} className="border border-[#e6e2ea] rounded-2xl overflow-hidden text-sm">
                            <div className="bg-[#f5f0fa] text-[#582c83] font-bold px-3.5 py-2.5 flex justify-between border-b border-[#e6e2ea]">
                              <span>วันที่ {m.day_index}</span>
                              <span>{(m.total_price_thb || 0).toLocaleString()} บาท</span>
                            </div>
                            {m.items.length === 0 ? (
                              <p className="px-3.5 py-3 text-gray-500 italic text-xs sm:text-sm">ไม่มีอาหารและเครื่องดื่ม</p>
                            ) : (
                              <>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left">
                                    <tbody className="divide-y divide-[#e6e2ea]">
                                      {m.items.map((it: any, idx: number) => (
                                        <tr key={idx}>
                                          <td className="py-2.5 px-3.5 font-medium text-[#1e1e24]">{it.item_name}</td>
                                          <td className="py-2.5 px-3 text-center text-[#595963] whitespace-nowrap">{it.quantity}</td>
                                          <td className="py-2.5 px-3.5 text-right font-bold text-[#1e1e24] whitespace-nowrap">{it.subtotal.toLocaleString()}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                                {(() => {
                                  const dietObj = parseExtraDetails(selectedBookingDetails.extra_details)?.diet;
                                  const dayHeadcount = m.items.reduce(
                                    (sum: number, it: { item_code: string; quantity: number }) =>
                                      sum + lunchHeadcountForItem(it.item_code, it.quantity),
                                    0
                                  );
                                  const dayBreakdown = formatLunchDietBreakdown(dayHeadcount, dietObj);
                                  return dayBreakdown ? (
                                    <p className="px-3.5 py-2.5 text-xs sm:text-sm text-emerald-800 font-semibold bg-emerald-50/70 border-t border-[#e6e2ea]">
                                      จัดเตรียมอาหารกลางวัน: {dayBreakdown}
                                    </p>
                                  ) : null;
                                })()}
                              </>
                            )}
                          </div>
                        ))}
                        <div className="flex justify-between px-3.5 py-2.5 rounded-2xl bg-[#faf8fd] border border-[#e6e2ea] text-sm font-bold">
                          <span className="text-gray-600">ยอดรวมอาหารทุกวัน (VAT):</span>
                          <span className="text-[#582c83] font-black">{modalFoodTotal.toLocaleString()} บาท</span>
                        </div>
                      </div>
                    ) : !selectedBookingDetails.items || selectedBookingDetails.items.length === 0 ? (
                      <p className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded-2xl border border-gray-100">ไม่มีรายการอาหารและเครื่องดื่ม</p>
                    ) : (
                      <div className="border border-[#e6e2ea] rounded-2xl overflow-hidden text-sm">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead className="bg-[#f5f0fa] text-[#582c83] font-bold border-b border-[#e6e2ea]">
                              <tr>
                                <th className="py-2.5 px-3.5">รายการ</th>
                                <th className="py-2.5 px-3 text-center whitespace-nowrap">จำนวน</th>
                                <th className="py-2.5 px-3.5 text-right whitespace-nowrap">รวม (บาท)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#e6e2ea]">
                              {selectedBookingDetails.items.map((it: any) => (
                                <tr key={it.id} className="hover:bg-gray-50">
                                  <td className="py-2.5 px-3.5 font-medium text-[#1e1e24]">{it.item_name}</td>
                                  <td className="py-2.5 px-3 text-center text-[#595963] whitespace-nowrap">{it.quantity}</td>
                                  <td className="py-2.5 px-3.5 text-right font-bold text-[#1e1e24] whitespace-nowrap">{it.subtotal.toLocaleString()}</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-[#faf8fd] border-t border-[#e6e2ea] font-bold">
                              <tr>
                                <td colSpan={2} className="py-2.5 px-3.5 text-right text-gray-600">{modalDays > 1 ? "ยอดรวมต่อวัน (VAT):" : "ยอดรวม (VAT):"}</td>
                                <td className="py-2.5 px-3.5 text-right text-[#582c83] font-black whitespace-nowrap">{selectedBookingDetails.total_price_thb?.toLocaleString()} บาท</td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Equipment & Notes */}
                  {(() => {
                    let eqItems: string[] = [];
                    let eqOther = "";
                    let eqNotes = "";
                    if (selectedBookingDetails.equipment_needed) {
                      try {
                        const parsed = typeof selectedBookingDetails.equipment_needed === "string"
                          ? JSON.parse(selectedBookingDetails.equipment_needed)
                          : selectedBookingDetails.equipment_needed;
                        if (Array.isArray(parsed.items)) eqItems = parsed.items;
                        if (parsed.other) eqOther = parsed.other;
                        if (parsed.notes) eqNotes = parsed.notes;
                      } catch {
                        eqOther = String(selectedBookingDetails.equipment_needed);
                      }
                    }
                    const hasEq = eqItems.length > 0 || eqOther || eqNotes;
                    return (
                      <div className="space-y-2.5 p-4 rounded-2xl border border-[#e6e2ea] bg-white">
                        <h4 className="font-bold text-sm text-[#582c83]">อุปกรณ์และหมายเหตุที่ต้องการ</h4>
                        {!hasEq ? (
                          <p className="text-sm text-gray-500 italic p-3 bg-gray-50 rounded-2xl border border-gray-100">
                            ไม่ได้ระบุอุปกรณ์หรือหมายเหตุเพิ่มเติม
                          </p>
                        ) : (
                          <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-100 text-sm space-y-1.5 break-words">
                            {eqItems.length > 0 && (
                              <div>
                                <span className="font-bold text-[#1e1e24]">อุปกรณ์: </span>
                                <span className="text-[#582c83] font-semibold">{eqItems.join(", ")}</span>
                              </div>
                            )}
                            {eqOther && (
                              <div>
                                <span className="font-bold text-[#1e1e24]">อุปกรณ์อื่นๆ: </span>
                                <span className="text-gray-700">{eqOther}</span>
                              </div>
                            )}
                            {eqNotes && (
                              <div>
                                <span className="font-bold text-[#1e1e24]">หมายเหตุเพิ่มเติม: </span>
                                <span className="text-gray-700">{eqNotes}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Status History */}
                  <details className="p-4 rounded-2xl border border-[#e6e2ea] bg-white">
                    <summary className="min-h-11 -my-2 flex items-center cursor-pointer font-bold text-sm text-[#582c83]">
                      ดูประวัติการเปลี่ยนสถานะ ({selectedBookingDetails.history?.length ?? 0})
                    </summary>
                    <div className="space-y-2 mt-4">
                      {selectedBookingDetails.history?.map((h: any, idx: number) => (
                        <div key={idx} className="p-3 rounded-xl bg-gray-50 border border-[#e6e2ea] text-xs sm:text-sm space-y-0.5 break-words">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                            <span className="text-[#1e1e24]">
                              {actionLabel(h)}
                            </span>
                            <span className="text-gray-500 text-xs">{formatThaiDate(h.changed_at)} {formatThaiTime(h.changed_at)}</span>
                          </div>
                          {(h.changed_by_name || h.changed_by === "booker") && <p className="text-gray-600 text-xs sm:text-sm">โดย: {h.changed_by_name || "ผู้จอง"}</p>}
                          {h.reason && <p className="text-gray-600 text-xs sm:text-sm">เหตุผล: {h.reason}</p>}
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 px-3 sm:px-6 py-3 border-t border-[#e6e2ea] bg-[#faf7fd] space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {rejecting && canReject && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (rejectReason.trim()) void reject();
                  }}
                  className="space-y-2"
                >
                  <textarea
                    required
                    autoFocus
                    rows={2}
                    maxLength={500}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    aria-label="เหตุผลการไม่อนุมัติ"
                    placeholder="เหตุผลการไม่อนุมัติ"
                    className="w-full p-3 rounded-xl border border-[#e6e2ea] bg-white text-sm"
                  />
                  <button type="submit" disabled={isProcessingAction || !rejectReason.trim()} className={`${actionBtn} w-full sm:w-auto bg-rose-600 hover:bg-rose-700 text-white`}>
                    ยืนยันไม่อนุมัติ
                  </button>
                </form>
              )}
              {isSuper && status === "approved" && paid && (
                <p className="text-xs font-semibold text-amber-800">ไม่อนุมัติไม่ได้ เพราะ{selectedBookingDetails.payment_method === "cash" ? "รับชำระเงินแล้ว" : "มีการแนบสลิปหรือรับชำระเงินแล้ว"}</p>
              )}
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-end gap-2">
                {canManage && canEditBooking(selectedBookingDetails) && (
                  <button type="button" disabled={isProcessingAction} onClick={() => setEditingBooking(selectedBookingDetails)} className={`${actionBtn} bg-white border border-[#582c83]/30 text-[#582c83] hover:bg-[#f5f0fa]`}>
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                    แก้ไขข้อมูล
                  </button>
                )}
                {canManage && (status === "pending" || status === "approved") && (
                  <button type="button" disabled={isProcessingAction} onClick={cancelBooking} className={`${actionBtn} bg-white border border-rose-300 text-rose-700 hover:bg-rose-50`}>
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    ยกเลิกการจอง
                  </button>
                )}
                {canManage && (status === "pending" || (isSuper && status === "approved")) && (
                  <>
                    <button type="button" disabled={isProcessingAction || !canReject} onClick={() => setRejecting((v) => !v)} className={`${actionBtn} bg-rose-600 hover:bg-rose-700 text-white`}>
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      ไม่อนุมัติ
                    </button>
                    <button type="button" disabled={isProcessingAction || status !== "pending"} onClick={approve} className={`${actionBtn} bg-emerald-600 hover:bg-emerald-700 text-white`}>
                      <CheckCircle className="w-4 h-4" aria-hidden="true" />
                      อนุมัติ
                    </button>
                  </>
                )}
                {canManage && isSuper && (status === "cancelled" || status === "rejected") && (
                  <button type="button" disabled={isProcessingAction} onClick={() => remove(selectedBookingDetails)} className={`${actionBtn} border border-red-300 bg-red-50 text-red-700 hover:bg-red-100`}>
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    ลบรายการ
                  </button>
                )}
                {adminHref && (
                  <Link href={adminHref} className={`${actionBtn} border border-[#d9d0e6] bg-white text-[#582c83] hover:bg-[#f5f0fa]`}>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    ไปรายการคำขอ
                  </Link>
                )}
                <button type="button" disabled={isProcessingAction} onClick={close} className={`${actionBtn} bg-white border border-[#e6e2ea] text-[#1e1e24] hover:bg-gray-50`}>
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      {editingBooking && (
        <AdminEditBookingModal
          booking={editingBooking}
          onClose={() => setEditingBooking(null)}
          onSaved={() => {
            setEditingBooking(null);
            void refresh();
          }}
        />
      )}
      {rawDialog.element}
    </>
  );
}
