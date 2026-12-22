"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { BookingStatus, TableLayout, MeetingType, lunchHeadcountForItem, ROOM_LIST, isMeetingTypeAllowedForRoom, getRoomName, resolveRoomRateTier, baseBookingCode, safeAdminNext } from "@/lib/types";
import { AdminCalendarPanel, AdminCalendarBooking, AdminCalendarViewMode } from "@/app/components/AdminCalendarPanel";
import { getBangkokTodayStr, getMonthGridDateStrs, getWeekDateStrs } from "@/lib/calendar-rooms";
import { AdminNotificationBell } from "@/app/components/AdminNotificationBell";
import { TelegramSettingsCard } from "@/app/components/TelegramSettingsCard";
import { EmailPaymentSettingsCard } from "@/app/components/EmailPaymentSettingsCard";
import { AdminUserManagementModal } from "@/app/components/AdminUserManagementModal";
import { FoodPriceManagementModal } from "@/app/components/FoodPriceManagementModal";
import { RoomFeeManagementModal } from "@/app/components/RoomFeeManagementModal";
import { LayoutImagesManagementModal } from "@/app/components/LayoutImagesManagementModal";
import { AdminEditBookingModal } from "@/app/components/AdminEditBookingModal";
import { AuditPanel } from "@/app/components/AuditPanel";
import { useAlertDialog } from "@/app/components/AlertDialog";
import { Pagination } from "@/app/components/Pagination";
import { ThaiDatePicker } from "@/app/components/ThaiDatePicker";
import { RoomSelect } from "@/app/components/RoomSelect";
import { menusDiffer, groupFoodTotal } from "@/lib/day-menu";
import { formatSetupTime, formatDietSummary, formatSnackTimes, formatFoodAudience, onlineMeetingPlatformName, onlineMeetingUrl, parseExtraDetails, formatLunchDietBreakdown } from "@/lib/booking-extras";
import {
  ShieldCheck,
  LogOut,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Clock,
  Phone,
  MessageSquare,
  AlertTriangle,
  Loader2,
  Calendar,
  List,
  Utensils,
  UtensilsCrossed,
  ChevronDown,
  X,
  User,
  Sparkles,
  Users,
  Trash2,
  LayoutGrid,
  Download,
  Building2,
  Link2,
  Check,
  Pencil,
} from "lucide-react";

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

export default function AdminDashboardPage() {
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<any>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [roomFilter, setRoomFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyWithCatering, setOnlyWithCatering] = useState(false);

  // Server-side pagination: `bookings` holds only the current page
  const PAGE_SIZE = 10;
  const [currentPage, setCurrentPage] = useState(1);
  const [totalBookings, setTotalBookings] = useState(0);
  const [stats, setStats] = useState({ all: 0, pending: 0, approved: 0, rejected: 0, cancelled: 0, payment_submitted: 0 });
  const [appliedSearch, setAppliedSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const latestRequest = useRef(0);
  const [loadError, setLoadError] = useState(false);

  // Admin calendar view state (default straight to Calendar on fresh login)
  const [displayMode, setDisplayMode] = useState<"list" | "calendar" | "audit">("calendar");
  const [calViewMode, setCalViewMode] = useState<AdminCalendarViewMode>("month");
  const [calAnchorDate, setCalAnchorDate] = useState<string>(() => getBangkokTodayStr());
  const [calBookings, setCalBookings] = useState<AdminCalendarBooking[]>([]);
  const [isCalLoading, setIsCalLoading] = useState(false);
  const [calLoadError, setCalLoadError] = useState(false);
  const calLatestRequest = useRef(0);

  // Modal states
  const [rejectingBooking, setRejectingBooking] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [selectedBookingDetails, setSelectedBookingDetails] = useState<any>(null);
  const [editingBooking, setEditingBooking] = useState<any>(null);
  const [paymentActionNote, setPaymentActionNote] = useState("");
  const [isGeneratingPayLink, setIsGeneratingPayLink] = useState(false);
  const [copiedPayLinkId, setCopiedPayLinkId] = useState<string | null>(null);
  const dialog = useAlertDialog();

  // LINE Notification settings state
  const [lineSettings, setLineSettings] = useState<{ enabled: boolean; groupId: string | null; configured: boolean }>({
    enabled: true,
    groupId: null,
    configured: false,
  });
  const [isTogglingLine, setIsTogglingLine] = useState(false);
  const [isTestingPing, setIsTestingPing] = useState(false);
  const [pingFeedback, setPingFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);
  const [isFoodPriceModalOpen, setIsFoodPriceModalOpen] = useState(false);
  const [isRoomFeeModalOpen, setIsRoomFeeModalOpen] = useState(false);
  const [isLayoutImagesModalOpen, setIsLayoutImagesModalOpen] = useState(false);
  const [isNotifySettingsOpen, setIsNotifySettingsOpen] = useState(false);
  const [isSessionExpiredModalOpen, setIsSessionExpiredModalOpen] = useState(false);

  const loadSettings = async () => {
    try {
      const res = await fetch('/api/admin/settings');
      if (res.ok) {
        const data = (await res.json()) as any;
        if (data.success && data.settings) {
          setLineSettings({
            enabled: data.settings.line_notify_enabled,
            groupId: data.settings.group_id,
            configured: data.settings.configured,
          });
        }
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const handleToggleLine = async () => {
    setIsTogglingLine(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line_notify_enabled: !lineSettings.enabled }),
      });
      const data = (await res.json()) as any;
      if (data.success) {
        setLineSettings((prev) => ({ ...prev, enabled: data.line_notify_enabled }));
      }
    } catch (err) {
      console.error('Toggle error:', err);
    } finally {
      setIsTogglingLine(false);
    }
  };

  const handleTestPing = async () => {
    setIsTestingPing(true);
    setPingFeedback(null);
    try {
      const res = await fetch('/api/admin/settings', { method: 'POST' });
      const data = (await res.json()) as any;
      if (data.success) {
        setPingFeedback({ type: 'success', text: data.message });
      } else {
        setPingFeedback({ type: 'error', text: data.error || 'เกิดข้อผิดพลาดในการส่งข้อความทดสอบ' });
      }
    } catch (err: any) {
      setPingFeedback({ type: 'error', text: err?.message || 'เกิดข้อผิดพลาดในการส่งข้อความ' });
    } finally {
      setIsTestingPing(false);
      setTimeout(() => setPingFeedback(null), 6000);
    }
  };

  const buildLoginUrl = (expired?: boolean) => {
    const params = new URLSearchParams();
    if (expired) params.set("reason", "expired");
    if (typeof window !== "undefined") {
      const code = new URLSearchParams(window.location.search).get("code")?.trim();
      if (code) {
        params.set("next", safeAdminNext(`${window.location.pathname}${window.location.search}`));
      }
    }
    const qs = params.toString();
    return qs ? `/admin/login?${qs}` : "/admin/login";
  };

  // Check auth
  const checkAuth = async () => {
    try {
      const res = await fetch("/api/admin/me");
      if (!res.ok) {
        // Only show "session expired" on the login page if the user actually HAD a session
        // (avoids confusing first-time visitors with an expiry notice)
        const hadSession = typeof window !== "undefined" && sessionStorage.getItem("mrb_had_session") === "1";
        if (hadSession) {
          sessionStorage.removeItem("mrb_had_session");
          router.push(buildLoginUrl(true));
        } else {
          router.push(buildLoginUrl(false));
        }
        return;
      }
      const data = (await res.json()) as any;
      setAdminUser(data.admin);
      if (typeof window !== "undefined") {
        sessionStorage.setItem("mrb_had_session", "1");
      }
      if (data.admin?.role === "superadmin") {
        loadSettings();
      }
    } catch {
      router.push(buildLoginUrl(false));
    }
  };

  const canEditBooking = (b: { status: string }) =>
    adminUser?.role !== "staff" && (b.status === "pending" || (b.status === "approved" && adminUser?.role === "superadmin"));

  const handleSelectDisplayMode = (mode: "list" | "calendar" | "audit") => {
    setDisplayMode(mode);
    try {
      localStorage.setItem("mrb_admin_display_mode", mode);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code")?.trim();
    if (c) {
      setSearchQuery(c);
      setAppliedSearch(c);
      setDisplayMode("list");
    } else {
      try {
        if (localStorage.getItem("mrb_admin_display_mode") === "list") {
          setDisplayMode("list");
        }
      } catch {
        // ignore storage errors
      }
    }
    checkAuth();
  }, []);

  // Background 8-hour session expiry monitor
  useEffect(() => {
    if (!adminUser?.expiresAt) return;

    const verifySession = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      if (nowSec >= adminUser.expiresAt) {
        setIsSessionExpiredModalOpen(true);
      }
    };

    verifySession();
    const timer = setInterval(verifySession, 30000); // Check every 30 seconds
    return () => clearInterval(timer);
  }, [adminUser?.expiresAt]);

  // Load bookings
  // Same filters for the list and the CSV download
  const filterParams = () => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.append("status", statusFilter);
    if (roomFilter !== "all") params.append("room_id", roomFilter);
    if (appliedSearch) params.append("search", appliedSearch);
    if (dateFrom) params.append("from", dateFrom);
    if (dateTo) params.append("to", dateTo);
    return params;
  };

  const loadBookings = async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    setLoadError(false);
    try {
      const params = filterParams();
      params.set("page", String(currentPage));

      const res = await fetch(`/api/admin/bookings?${params.toString()}`);
      if (!res.ok) {
        if (res.status === 401) {
          router.push(buildLoginUrl(true));
          return;
        }
        throw new Error("Failed to load");
      }

      const data = (await res.json()) as any;
      if (requestId !== latestRequest.current) return; // a newer filter or page already asked
      setBookings(data.bookings || []);
      setTotalBookings(data.total || 0);
      if (data.counts) setStats({ ...data.counts, payment_submitted: data.payment_submitted_count ?? 0 });
      if (data.page) setCurrentPage(data.page); // server clamps, e.g. after deleting the last row of a page
    } catch (err) {
      console.error(err);
      if (requestId === latestRequest.current) setLoadError(true);
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
  };

  const loadCalendarBookings = async () => {
    const requestId = ++calLatestRequest.current;
    setIsCalLoading(true);
    setCalLoadError(false);
    try {
      const [y, m] = calAnchorDate.split("-").map(Number);
      const range =
        calViewMode === "month"
          ? (() => {
              const cells = getMonthGridDateStrs(y, m - 1);
              return { from: cells[0].dateStr, to: cells[cells.length - 1].dateStr };
            })()
          : (() => {
              const days = getWeekDateStrs(calAnchorDate);
              return { from: days[0], to: days[6] };
            })();
      const params = new URLSearchParams({ view: "calendar", from: range.from, to: range.to });
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (roomFilter !== "all") params.append("room_id", roomFilter);
      if (appliedSearch) params.append("search", appliedSearch);

      const res = await fetch(`/api/admin/bookings?${params.toString()}`);
      if (!res.ok) {
        if (res.status === 401) {
          router.push(buildLoginUrl(true));
          return;
        }
        throw new Error("Failed to load calendar");
      }
      const data = (await res.json()) as { bookings?: AdminCalendarBooking[] };
      if (requestId !== calLatestRequest.current) return;
      setCalBookings(data.bookings ?? []);
    } catch (err) {
      console.error(err);
      if (requestId === calLatestRequest.current) setCalLoadError(true);
    } finally {
      if (requestId === calLatestRequest.current) setIsCalLoading(false);
    }
  };

  useEffect(() => {
    if (adminUser && displayMode === "calendar") {
      loadCalendarBookings();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser, displayMode, calViewMode, calAnchorDate, statusFilter, roomFilter, appliedSearch, reloadKey]);

  useEffect(() => {
    if (adminUser) {
      loadBookings();
    }
  }, [adminUser, statusFilter, roomFilter, appliedSearch, dateFrom, dateTo, currentPage, reloadKey]);

  useEffect(() => {
    if (!selectedBookingDetails || editingBooking) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isProcessingAction) {
        setPaymentActionNote("");
        setSelectedBookingDetails(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedBookingDetails, editingBooking, isProcessingAction]);

  /** Every filter change starts again at page 1. */
  const changeFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setCurrentPage(1);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    changeFilter(setAppliedSearch, searchQuery.trim());
    setReloadKey((k) => k + 1); // pressing search again refreshes the list
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST" });
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("mrb_had_session");
        try {
          localStorage.removeItem("mrb_admin_display_mode");
        } catch {
          // ignore storage errors
        }
      }
      router.push("/admin/login");
    } catch {
      router.push("/admin/login");
    }
  };

  const handleUpdateStatus = async (
    bookingId: string,
    expectedCurrentStatus: BookingStatus,
    newStatus: BookingStatus,
    reason?: string
  ) => {
    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from_status: expectedCurrentStatus,
          to_status: newStatus,
          reason,
        }),
      });

      // Parse body defensively — the server may return non-JSON on some failures
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        await dialog.alert({
          title: "ไม่สามารถปรับสถานะได้",
          message: `${data?.error || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์"} (รหัส ${res.status})`,
          tone: "danger",
          confirmLabel: "รับทราบ",
          cancelLabel: "",
        });
        return;
      }

      // Reload
      setRejectingBooking(null);
      setRejectReason("");
      await loadBookings();
      if (displayMode === "calendar") {
        setReloadKey((k) => k + 1);
      }
    } catch {
      await dialog.alert({
        title: "เกิดข้อผิดพลาด",
        message: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง",
        tone: "danger",
        confirmLabel: "รับทราบ",
        cancelLabel: "",
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleConfirmApprove = async (b: any) => {
    if (isProcessingAction) return;
    const hasPaymentDue =
      (b.room_fee_thb || 0) * (b.days_total || 1) + groupFoodTotal(b) > 0 ||
      (b.deposit_thb || 0) > 0;
    let bankWarning = "";
    if (hasPaymentDue && adminUser?.role === "superadmin") {
      setIsProcessingAction(true);
      try {
        const res = await fetch("/api/admin/email-settings");
        if (res.ok) {
          const cfg = (await res.json().catch(() => null)) as any;
          if (
            cfg?.email_notify_enabled !== false &&
            !cfg?.bank_info?.account_number?.trim() &&
            !cfg?.bank_info?.qr_code_url?.trim()
          ) {
            bankWarning =
              "\n\n⚠️ ยังไม่ได้ตั้งค่าเลขที่บัญชีหรือ QR Code รับโอนเงิน อีเมลอนุมัติจะไม่แสดงช่องทางโอนเงิน (ตั้งค่าได้ที่ส่วนตั้งค่าอีเมลและบัญชีโอนเงิน)";
          }
        }
      } catch {
        // ignore settings fetch error so approval is never blocked
      } finally {
        setIsProcessingAction(false);
      }
    }
    const ok = await dialog.confirm({
      title: "ยืนยันการอนุมัติการจอง",
      message: `อนุมัติ ${b.booking_code} (${b.activity_name}) ระบบจะแจ้งเตือนเข้ากลุ่ม LINE และ Telegram ทันที และเรียกคืนข้อความที่ส่งไปแล้วไม่ได้${bankWarning}`,
      tone: "info",
      confirmLabel: "ยืนยันอนุมัติ",
    });
    if (ok) {
      handleUpdateStatus(b.lead_id ?? b.id, "pending", "approved");
    }
  };

  const handleOpenFullDetailsFromCalendar = async (
    calBooking: AdminCalendarBooking,
    open: (booking: any) => void = setSelectedBookingDetails
  ) => {
    setIsProcessingAction(true);
    try {
      const code = baseBookingCode(calBooking.booking_code);
      const res = await fetch(`/api/admin/bookings?search=${encodeURIComponent(code)}&page=1`);
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as { bookings?: any[] };
      const match = (data.bookings ?? []).find((x) => x.id === calBooking.lead_id) ?? data.bookings?.[0];
      if (match) {
        open(match);
      } else {
        throw new Error("Not found");
      }
    } catch {
      await dialog.alert({
        title: "โหลดรายละเอียดไม่สำเร็จ",
        message: "ไม่สามารถดึงรายละเอียดรายการจองได้ กรุณาลองอีกครั้ง",
        tone: "danger",
        confirmLabel: "รับทราบ",
        cancelLabel: "",
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleChangeMeetingType = async (booking: any, newType: string) => {
    const ok = await dialog.confirm({
      title: "ยืนยันการเปลี่ยนประเภทงาน",
      message: `เปลี่ยนเป็น "${MEETING_TYPE_LABELS[newType] ?? newType}" ระบบจะคำนวณค่าห้องและเงินมัดจำใหม่ทุกวันของการจองนี้ และบันทึกลงประวัติ ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน) และเรียกคืนข้อความที่ส่งแล้วไม่ได้`,
      confirmLabel: "ยืนยันเปลี่ยน",
    });
    if (!ok) return;

    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/meeting-type`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meeting_type: newType }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok) {
        await dialog.alert({
          title: "ไม่สามารถเปลี่ยนประเภทงานได้",
          message: `${data?.error || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์"} (รหัส ${res.status})`,
          tone: "danger",
          confirmLabel: "รับทราบ",
          cancelLabel: "",
        });
        return;
      }
      setSelectedBookingDetails(null);
      await loadBookings();
    } catch {
      await dialog.alert({
        title: "เกิดข้อผิดพลาด",
        message: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง",
        tone: "danger",
        confirmLabel: "รับทราบ",
        cancelLabel: "",
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleDeleteBooking = async (booking: any) => {
    const ok = await dialog.confirm({
      title: "ยืนยันการลบรายการจองถาวร",
      message: `ลบรายการ ${booking.booking_code} (${booking.activity_name}) ออกจากระบบถาวร กู้คืนไม่ได้ และรายการนี้จะหายจากสถิติและรายงานด้วย`,
      tone: "danger",
      confirmLabel: "ยืนยันลบถาวร",
    });
    if (!ok) return;

    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}`, { method: "DELETE" });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        await dialog.alert({
          title: "ไม่สามารถลบรายการได้",
          message: `${data?.error || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์"} (รหัส ${res.status})`,
          tone: "danger",
          confirmLabel: "รับทราบ",
          cancelLabel: "",
        });
        return;
      }

      await loadBookings();
    } catch {
      await dialog.alert({
        title: "เกิดข้อผิดพลาด",
        message: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง",
        tone: "danger",
        confirmLabel: "รับทราบ",
        cancelLabel: "",
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  if (!adminUser) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 sm:space-y-5 pb-12">
      {/* Top Admin Header */}
      {/* Top Admin Header — relative z-50 keeps the notification dropdown above later backdrop-blur cards */}
      <div className="relative z-50 bg-white/88 backdrop-blur-2xl rounded-2xl border border-white/80 p-4 sm:p-6 shadow-[0_8px_30px_rgba(88,44,131,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-violet-600 via-[#582c83] to-[#48236b] text-white flex items-center justify-center font-bold shadow-[0_3px_12px_rgba(88,44,131,0.22)] border border-white/20 shrink-0">
            <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-[#1e1e24] tracking-tight">
                แผงควบคุมระบบ (Admin Dashboard)
              </h1>
              {adminUser.role === "superadmin" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[#f5f0fa] text-[#582c83] border border-[#582c83]/20 shadow-2xs">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  Superadmin
                </span>
              ) : adminUser.role === "staff" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200">
                  <UtensilsCrossed className="w-3 h-3 text-sky-600" />
                  เจ้าหน้าที่ฝ่ายอาหาร (ดูข้อมูล)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  ผู้ดูแลระบบ
                </span>
              )}
            </div>
            <p className="text-xs text-[#595963] font-medium">
              เข้าสู่ระบบโดย: <strong className="text-[#582c83]">{adminUser.displayName}</strong> ({adminUser.username})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {adminUser.role !== "staff" && (
            <>
              <button
                type="button"
                onClick={() => setIsFoodPriceModalOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 rounded-xl border border-[#582c83]/20 bg-white hover:bg-[#faf7fd] text-[#582c83] text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95 cursor-pointer"
                title="แก้ไขชื่อเมนูและราคาอาหาร"
              >
                <Utensils className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ตั้งค่าราคาอาหาร</span>
              </button>
              <button
                type="button"
                onClick={() => setIsRoomFeeModalOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 rounded-xl border border-[#582c83]/20 bg-white hover:bg-[#faf7fd] text-[#582c83] text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95 cursor-pointer"
                title="แก้ไขราคาค่าห้องประชุม"
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ตั้งค่าราคาห้อง</span>
              </button>
              <button
                type="button"
                onClick={() => setIsLayoutImagesModalOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 rounded-xl border border-[#582c83]/20 bg-white hover:bg-[#faf7fd] text-[#582c83] text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95 cursor-pointer"
                title="อัปโหลดภาพตัวอย่างการจัดโต๊ะให้ผู้จองดู"
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ตั้งค่าภาพผังโต๊ะ</span>
              </button>
            </>
          )}
          {adminUser.role === "superadmin" && (
            <>
              <button
                type="button"
                aria-expanded={isNotifySettingsOpen}
                onClick={() => setIsNotifySettingsOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 rounded-xl border text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95 cursor-pointer ${
                  isNotifySettingsOpen
                    ? "border-[#582c83] bg-[#f5f0fa] text-[#582c83]"
                    : "border-[#582c83]/20 bg-white hover:bg-[#faf7fd] text-[#582c83]"
                }`}
                title="ตั้งค่าแจ้งเตือน LINE / Telegram / อีเมลและบัญชีโอนเงิน"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ตั้งค่าแจ้งเตือน / อีเมล</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${isNotifySettingsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={() => setIsUserManagementOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 rounded-xl border border-[#582c83]/20 bg-[#f5f0fa] hover:bg-[#ede5f7] text-[#582c83] text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95"
                title="จัดการผู้ดูแลระบบและรหัสผ่าน"
              >
                <Users className="w-3.5 h-3.5" />
                <span>จัดการผู้ดูแลระบบ</span>
              </button>
            </>
          )}
          <AdminNotificationBell
            onSelectBooking={(code) => {
              setDisplayMode("list");
              setSearchQuery(code);
              setAppliedSearch(code);
              setStatusFilter("all");
              setRoomFilter("all");
              setDateFrom("");
              setDateTo("");
              setCurrentPage(1);
              setReloadKey((k) => k + 1);
            }}
          />
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 text-xs font-bold touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </div>

      {/* Collapsible Superadmin Notification & Email Settings */}
      {adminUser.role === "superadmin" && isNotifySettingsOpen && (
      <div className="space-y-4">
      {/* LINE Notification Console */}
      <div className="p-4 sm:p-5 bg-white/88 backdrop-blur-xl rounded-2xl border border-[#e4e2ea] shadow-[0_4px_20px_rgba(88,44,131,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
            lineSettings.enabled
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-gray-100 text-gray-500 border-gray-200'
          }`}>
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-extrabold text-sm text-[#18181b]">การแจ้งเตือน LINE Messaging API</h3>
              <span className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-bold ${
                lineSettings.enabled
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-gray-100 text-gray-600 border border-gray-200'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${lineSettings.enabled ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                {lineSettings.enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
              </span>
            </div>
            <p className="text-xs text-[#52525b] mt-0.5">
              แจ้งเตือนเข้ากลุ่ม {lineSettings.groupId ? `(${lineSettings.groupId})` : ''} เมื่อมีคำขอจองใหม่ และเมื่ออนุมัติห้อง
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end md:self-auto flex-wrap">
          {pingFeedback && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
              pingFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}>
              {pingFeedback.text}
            </span>
          )}

          <button
            type="button"
            onClick={handleTestPing}
            disabled={isTestingPing || !lineSettings.enabled}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f8f8fc] text-xs font-bold text-[#18181b] touch-target disabled:opacity-40 transition-colors shadow-2xs"
          >
            {isTestingPing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-500" />}
            ทดสอบส่ง (Ping)
          </button>

          {/* Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={lineSettings.enabled}
            onClick={handleToggleLine}
            disabled={isTogglingLine}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#582c83] before:absolute before:-inset-2.5 before:rounded-full before:content-[''] ${
              lineSettings.enabled ? 'bg-[#059669]' : 'bg-gray-300'
            }`}
          >
            <span className="sr-only">เปิดปิดการแจ้งเตือน LINE</span>
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                lineSettings.enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      <TelegramSettingsCard />
      <EmailPaymentSettingsCard />
      </div>
      )}

      {/* Primary Top-Level Admin Tab Bar: Calendar First + Requests Badge */}
      <div className="relative z-30 bg-white/95 rounded-2xl border border-[#e4e2ea] p-2.5 sm:p-3 shadow-[0_6px_24px_rgba(88,44,131,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div
          className="inline-flex flex-wrap items-center gap-1 bg-[#f5f0fa] p-1 rounded-xl border border-[#e4e2ea] self-start"
          role="group"
          aria-label="แท็บหลักผู้ดูแลระบบ"
        >
          <button
            type="button"
            onClick={() => handleSelectDisplayMode("calendar")}
            aria-pressed={displayMode === "calendar"}
            className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold touch-target transition-colors cursor-pointer whitespace-nowrap ${
              displayMode === "calendar"
                ? "bg-[#582c83] text-white shadow-xs"
                : "text-[#582c83] hover:bg-white"
            }`}
          >
            <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
            ปฏิทินห้องประชุม
          </button>
          <button
            type="button"
            onClick={() => handleSelectDisplayMode("list")}
            aria-pressed={displayMode === "list"}
            className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold touch-target transition-colors cursor-pointer whitespace-nowrap ${
              displayMode === "list"
                ? "bg-[#582c83] text-white shadow-xs"
                : "text-[#582c83] hover:bg-white"
            }`}
          >
            <List className="w-4 h-4 shrink-0" aria-hidden="true" />
            รายการคำขอ
            {stats.pending > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  displayMode === "list"
                    ? "bg-amber-400 text-[#18181b]"
                    : "bg-amber-100 text-amber-900 border border-amber-300"
                }`}
              >
                {stats.pending} รออนุมัติ
              </span>
            )}
            {(stats.payment_submitted ?? 0) > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  displayMode === "list"
                    ? "bg-sky-300 text-[#18181b]"
                    : "bg-sky-100 text-sky-900 border border-sky-300"
                }`}
              >
                {stats.payment_submitted} สลิป
              </span>
            )}
          </button>
          {adminUser.role !== "staff" && (
            <button
              type="button"
              onClick={() => handleSelectDisplayMode("audit")}
              aria-pressed={displayMode === "audit"}
              className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold touch-target transition-colors cursor-pointer whitespace-nowrap ${
                displayMode === "audit" ? "bg-[#582c83] text-white shadow-xs" : "text-[#582c83] hover:bg-white"
              }`}
            >
              ประวัติ (Audit)
            </button>
          )}
        </div>

        {/* Compact Single-Row Room Filter when in Calendar Tab */}
        {displayMode === "calendar" && (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs lg:min-w-[240px]">
            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial sm:min-w-[220px] min-w-0">
              <span id="admin-cal-room-label" className="font-bold text-[#1e1e24] shrink-0">ห้อง:</span>
              <RoomSelect
                id="admin-cal-room-filter"
                labelledBy="admin-cal-room-label"
                sheetTitle="กรองตามห้องประชุม"
                rooms={ROOM_LIST}
                value={roomFilter}
                onChange={(val) => changeFilter(setRoomFilter, val)}
                allOptionLabel="ทุกห้อง"
                size="sm"
                className="flex-1 min-w-0"
              />
            </div>
          </div>
        )}
      </div>

      {/* Stats Counter Bar (shown in both Calendar and List modes) */}
      <div className={displayMode === "audit" ? "hidden" : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3"}>
        {[
          { id: "all", label: "ทั้งหมด", count: stats.all, color: "text-[#582c83]", dot: "bg-[#582c83]", pulse: false },
          { id: "pending", label: "รอการอนุมัติ", count: stats.pending, color: "text-amber-600", dot: "bg-amber-500", pulse: stats.pending > 0 },
          { id: "payment_submitted", label: "รอตรวจสลิป", count: stats.payment_submitted ?? 0, color: "text-sky-600", dot: "bg-sky-500", pulse: (stats.payment_submitted ?? 0) > 0 },
          { id: "approved", label: "อนุมัติแล้ว", count: stats.approved, color: "text-emerald-600", dot: "bg-emerald-500", pulse: false },
          { id: "rejected", label: "ไม่อนุมัติ", count: stats.rejected, color: "text-rose-600", dot: "bg-rose-500", pulse: false },
          { id: "cancelled", label: "ยกเลิก", count: stats.cancelled, color: "text-gray-600", dot: "bg-gray-400", pulse: false },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            aria-pressed={statusFilter === st.id}
            onClick={() => changeFilter(setStatusFilter, st.id)}
            className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-colors col-span-1 cursor-pointer min-h-[44px] ${
              statusFilter === st.id
                ? "bg-gradient-to-br from-white to-[#faf7fd] border-[#582c83] ring-2 ring-[#582c83]/30 shadow-md"
                : "bg-white/85 backdrop-blur-xl border-white/80 hover:border-[#582c83]/30 hover:bg-white shadow-[0_4px_20px_rgba(88,44,131,0.03)]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#595963] block">{st.label}</span>
              {st.pulse ? (
                <span className="relative flex h-2 w-2">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${st.id === "payment_submitted" ? "bg-sky-400" : "bg-amber-400"}`}></span>
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${st.dot}`}></span>
                </span>
              ) : (
                <span className={`inline-block w-2 h-2 rounded-full ${st.dot}`}></span>
              )}
            </div>
            <span className={`text-xl sm:text-2xl font-black ${st.color} block mt-1 tracking-tight tabular-nums`}>
              {st.count}
            </span>
          </button>
        ))}
      </div>

      {/* List-only Controls: Search/Room bar + Date/CSV bar */}
      {displayMode === "list" && (
      <>
      {/* Filter and Search Bar */}
      <div className="bg-white/88 backdrop-blur-2xl rounded-2xl border border-white/80 p-3.5 sm:p-4 shadow-[0_6px_24px_rgba(88,44,131,0.04)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <form onSubmit={handleSearchSubmit} className="flex-1 w-full flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8e8e99] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ค้นหาชื่อกิจกรรม, โครงการ, ผู้ประสานงาน หรือรหัสจอง..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#a1a1aa] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-xs touch-target shadow-2xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 sm:px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white font-bold touch-target hover:from-violet-700 hover:to-[#381a54] shadow-xs border border-white/20 transition-[background-color,box-shadow] duration-150 shrink-0"
          >
            ค้นหา
          </button>
        </form>

        <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[220px] sm:max-w-[340px] min-w-0 shrink-0">
          <span id="admin-room-filter-label" className="font-bold text-[#1e1e24] shrink-0 text-xs">ห้อง:</span>
          <RoomSelect
            id="admin-room-filter"
            labelledBy="admin-room-filter-label"
            sheetTitle="กรองตามห้องประชุม"
            rooms={ROOM_LIST}
            value={roomFilter}
            onChange={(val) => changeFilter(setRoomFilter, val)}
            allOptionLabel="ทุกห้อง"
            size="sm"
            className="flex-1 min-w-0"
          />
        </div>
      </div>

      {/* Date-of-use range and CSV export. z-20 keeps the date popover above the list cards. */}
      <div className="relative z-20 bg-white/88 backdrop-blur-2xl rounded-2xl border border-white/80 p-3.5 sm:p-4 shadow-[0_6px_24px_rgba(88,44,131,0.04)] flex flex-col sm:flex-row sm:items-start gap-3 text-xs">
        <div className="flex-1 min-w-0">
          <span className="block font-bold text-[#1e1e24] mb-1.5">วันที่ใช้ห้อง ตั้งแต่</span>
          <ThaiDatePicker value={dateFrom} onChange={(v) => changeFilter(setDateFrom, v)} minDate="2025-01-01" maxDate={dateTo || undefined} maxDaysAhead={730} placeholder="ไม่จำกัด" />
        </div>
        <div className="flex-1 min-w-0">
          <span className="block font-bold text-[#1e1e24] mb-1.5">ถึง</span>
          <ThaiDatePicker value={dateTo} onChange={(v) => changeFilter(setDateTo, v)} minDate={dateFrom || "2025-01-01"} maxDaysAhead={730} placeholder="ไม่จำกัด" />
        </div>
        <div className="flex flex-wrap gap-2 sm:pt-[22px]">
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                changeFilter(setDateFrom, "");
                setDateTo("");
              }}
              className="px-3.5 py-2.5 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f8f8fc] font-bold text-[#18181b] touch-target transition-colors"
            >
              ล้างช่วงวันที่
            </button>
          )}
          {adminUser.role !== "staff" &&
            (totalBookings > 0 && !isLoading && !loadError ? (
              <a
                href={`/api/admin/bookings/export?${filterParams().toString()}`}
                download
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap px-4 py-2.5 rounded-xl border border-[#582c83]/20 bg-[#f5f0fa] hover:bg-[#ede5f7] font-bold text-[#582c83] touch-target transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                ส่งออก CSV ({totalBookings} รายการ)
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap px-4 py-2.5 rounded-xl border border-[#e4e2ea] bg-white font-bold text-[#595963] touch-target opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                ส่งออก CSV
              </button>
            ))}
        </div>
      </div>
      </>
      )}

      {/* Bookings List or Calendar Mode */}
      {displayMode === "audit" ? (
        <AuditPanel />
      ) : displayMode === "calendar" ? (
        <AdminCalendarPanel
          bookings={calBookings}
          isLoading={isCalLoading}
          loadError={calLoadError}
          onRetry={() => setReloadKey((k) => k + 1)}
          anchorDate={calAnchorDate}
          viewMode={calViewMode}
          onAnchorChange={setCalAnchorDate}
          onViewModeChange={setCalViewMode}
          canManage={adminUser.role !== "staff"}
          isProcessingAction={isProcessingAction}
          onApprove={handleConfirmApprove}
          onReject={(b) => {
            setRejectingBooking({ ...b, id: b.lead_id });
            setRejectReason("");
          }}
          onCancel={async (b) => {
            const ok = await dialog.confirm({
              title: "ยืนยันการยกเลิกการจอง",
              message: `ยกเลิก ${baseBookingCode(b.booking_code)} (${b.activity_name}) แล้วเปลี่ยนกลับไม่ได้ ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน)`,
              tone: "danger",
              confirmLabel: "ยืนยันยกเลิก",
            });
            if (ok) {
              handleUpdateStatus(b.lead_id, b.status, "cancelled", b.status === "approved" ? "ผู้ดูแลยกเลิกหลังการอนุมัติ" : "ยกเลิกคำขอ");
            }
          }}
          onOpenFullDetails={(b) => handleOpenFullDetailsFromCalendar(b)}
          canEdit={canEditBooking}
          onEdit={(b) => handleOpenFullDetailsFromCalendar(b, setEditingBooking)}
          hasParentModal={Boolean(selectedBookingDetails || editingBooking || rejectingBooking || isProcessingAction)}
        />
      ) : isLoading ? (
        <div className="flex flex-col items-center justify-center p-8 sm:p-12 bg-white/90 backdrop-blur-xl rounded-2xl border border-white/80 shadow-[0_8px_30px_rgba(88,44,131,0.05)]">
          <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
          <p className="text-sm text-[#595963] mt-3 font-semibold">กำลังโหลดข้อมูลรายการจอง...</p>
        </div>
      ) : loadError ? (
        <div role="alert" className="bg-rose-50 rounded-2xl border border-rose-200 p-8 sm:p-10 text-center space-y-3">
          <p className="text-sm text-rose-800 font-semibold">โหลดรายการจองไม่สำเร็จ ข้อมูลที่เลือกยังไม่แสดง</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-5 py-2.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-100 text-xs font-bold text-rose-800 touch-target transition-colors"
          >
            ลองใหม่
          </button>
        </div>
      ) : bookings.length === 0 ? (
        <div className="bg-white/88 backdrop-blur-xl rounded-2xl border border-white/80 p-8 sm:p-10 text-center text-sm text-[#595963] shadow-[0_8px_30px_rgba(88,44,131,0.04)] font-medium">
          ไม่พบรายการจองตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <div className="space-y-3.5 sm:space-y-4">
          {bookings.map((b) => {
            const cfg = STATUS_CONFIG[b.status as BookingStatus];

            return (
              <div
                key={b.id}
                className="bg-white/88 backdrop-blur-xl rounded-2xl border border-white/80 p-4 sm:p-5 shadow-[0_8px_30px_rgba(88,44,131,0.04)] hover:border-[#582c83]/30 hover:shadow-[0_12px_40px_rgba(88,44,131,0.08)] transition-[border-color,box-shadow] duration-200 space-y-3.5"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e6e2ea]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${cfg.bg} ${cfg.text} ${cfg.border} shadow-2xs`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                      {cfg.label}
                    </span>
                    {b.status === "approved" && (bookingHasPaymentDue(b) || b.payment_slip_url) && (() => {
                      const pCfg = PAYMENT_BADGE_CONFIG[b.payment_status || "unpaid"] ?? PAYMENT_BADGE_CONFIG.unpaid;
                      return (
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${pCfg.cls}`}>
                          {pCfg.label}
                        </span>
                      );
                    })()}
                    <span className="text-xs font-bold text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-2.5 py-1 rounded-xl">
                      {b.room_name}
                    </span>
                    <span className="font-mono text-xs font-bold text-[#595963] bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-md">
                      {b.booking_code}
                    </span>
                  </div>

                  <div className="text-xs text-[#595963] font-medium">
                    ยื่นคำขอเมื่อ: {formatThaiDate(b.created_at)}
                  </div>
                </div>

                {/* Main info row */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 space-y-2">
                    <h3 className="font-extrabold text-base sm:text-lg text-[#1e1e24]">{b.activity_name}</h3>
                    {b.project_name && (
                      <p className="text-xs text-[#595963] font-medium">โครงการ: {b.project_name}</p>
                    )}
                    <div className="text-xs text-[#1e1e24] font-medium flex flex-wrap items-center gap-3 pt-1">
                      <span className="flex items-center gap-1.5 text-[#582c83] font-bold">
                        <Clock className="w-3.5 h-3.5 text-[#582c83]" />
                        {formatThaiDate(b.starts_at)}
                        {b.days_total > 1 ? ` – ${formatThaiDate(b.starts_at + (b.days_total - 1) * 86400)} (${b.days_total} วัน)` : ""}{" "}
                        ({formatThaiTime(b.starts_at)} – {formatThaiTime(b.ends_at)}{b.days_total > 1 ? " ทุกวัน" : ""})
                      </span>
                      <span className="text-gray-300">•</span>
                      <span>ผู้เข้าร่วม: <strong className="text-[#1e1e24]">{b.attendees_count}</strong> + เจ้าหน้าที่ {b.staff_count} = รวม {b.attendees_count + b.staff_count} คน</span>
                      <span className="text-gray-300">•</span>
                      <span>ผังโต๊ะ: <strong className="text-[#1e1e24]">{b.table_layout}</strong></span>
                    </div>
                    {menusDiffer(b.day_menus) && (
                      <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs space-y-1.5">
                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                          <Utensils className="w-3.5 h-3.5 text-amber-700" />
                          <span>อาหาร/เครื่องดื่ม (เมนูต่างกันรายวัน):</span>
                        </div>
                        {b.day_menus.map((m: any) => (
                          <div key={m.day_index} className="flex flex-wrap items-center gap-1.5">
                            <strong className="text-amber-900">วันที่ {m.day_index}:</strong>
                            {m.items.length === 0 ? (
                              <span className="text-amber-800/80">ไม่มีอาหาร/เครื่องดื่ม</span>
                            ) : (
                              m.items.map((item: any, idx: number) => (
                                <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-950 font-medium">
                                  {item.item_name} <strong className="ml-1 text-amber-800">× {item.quantity}</strong>
                                </span>
                              ))
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {!menusDiffer(b.day_menus) && b.items && b.items.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-amber-900 mb-1">
                          <Utensils className="w-3.5 h-3.5 text-amber-700" />
                          <span>รายการอาหาร/เครื่องดื่ม ({b.items.length} รายการ):</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {b.items.map((item: any, idx: number) => (
                            <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-950 font-medium">
                              {item.item_name} <strong className="ml-1 text-amber-800">× {item.quantity}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Coordinator & Price */}
                  <div className="bg-[#faf8fd] rounded-2xl p-3.5 border border-[#e6e2ea] space-y-1.5 text-xs">
                    <span className="font-bold text-[#582c83] block">ผู้ประสานงาน:</span>
                    {b.organization_name && (
                      <p className="text-[#595963]">หน่วยงาน: <span className="font-semibold text-[#1e1e24]">{b.organization_name}</span></p>
                    )}
                    <p className="font-bold text-[#1e1e24]">{b.coordinator_name}</p>
                    <p className="flex items-center gap-1 text-[#595963]">
                      <Phone className="w-3 h-3 text-[#582c83]" />
                      <a href={`tel:${b.coordinator_phone}`} className="hover:underline text-[#582c83] font-semibold relative before:absolute before:-inset-3.5 before:content-['']">
                        {b.coordinator_phone}
                      </a>
                    </p>
                    {b.coordinator_line_id && (
                      <p className="flex items-center gap-1 text-[#595963]">
                        <MessageSquare className="w-3 h-3 text-emerald-600" />
                        LINE: {b.coordinator_line_id}
                      </p>
                    )}
                    {b.coordinator_email && (
                      <p className="text-[#595963] break-all">
                        อีเมล: <a href={`mailto:${b.coordinator_email}`} className="hover:underline text-[#582c83] font-semibold relative before:absolute before:-inset-3.5 before:content-['']">{b.coordinator_email}</a>
                      </p>
                    )}
                    <div className="pt-2 border-t border-[#e6e2ea] space-y-1">
                      {b.room_fee_thb ? (
                        <>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-[#595963]">{(b.days_total || 1) > 1 ? `ค่าห้อง (${b.room_fee_thb.toLocaleString()} × ${b.days_total} วัน):` : "ค่าห้องจ่ายรายวัน:"}</span>
                            <span className="font-semibold text-[#1e1e24]">{(b.room_fee_thb * (b.days_total || 1)).toLocaleString()} บาท</span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-amber-800 font-medium">เงินมัดจำ:</span>
                            <span className="font-bold text-amber-700">{(b.deposit_thb || 0).toLocaleString()} บาท{(b.days_total || 1) > 1 ? " (ครั้งเดียว)" : ""}</span>
                          </div>
                          {groupFoodTotal(b) > 0 && (
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-[#595963]">{(b.days_total || 1) > 1 ? (menusDiffer(b.day_menus) ? `ค่าอาหาร/เครื่องดื่ม (รวม ${b.days_total} วัน):` : `ค่าอาหาร/เครื่องดื่ม (${b.total_price_thb.toLocaleString()} × ${b.days_total} วัน):`) : "ค่าอาหาร/เครื่องดื่ม:"}</span>
                              <span className="font-semibold text-[#1e1e24]">{groupFoodTotal(b).toLocaleString()} บาท</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center font-bold pt-1 border-t border-dashed border-[#e6e2ea]">
                            <span className="text-[#1e1e24]">ยอดรวมทั้งสิ้น:</span>
                            <span className="text-[#582c83] text-sm font-black">{(b.room_fee_thb * (b.days_total || 1) + groupFoodTotal(b)).toLocaleString()} บาท</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between items-center font-bold">
                          <span className="text-[#595963]">ยอดรวม (VAT):</span>
                          <span className="text-[#582c83] text-sm font-black">{groupFoodTotal(b).toLocaleString()} บาท</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#e6e2ea]">
                  <button
                    onClick={() => {
                      setPaymentActionNote("");
                      setSelectedBookingDetails(b);
                    }}
                    className="text-xs font-bold text-[#582c83] hover:underline flex items-center gap-1.5 touch-target transition-colors"
                  >
                    <Utensils className="w-3.5 h-3.5 text-[#582c83]" />
                    ดูรายการอาหาร/ของว่าง ({b.items?.length || 0} รายการ) และประวัติ
                  </button>

                  <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto justify-end flex-wrap">
                    {adminUser.role === "staff" ? (
                      <span className="text-xs font-semibold text-gray-500 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-xl">
                        สิทธิ์ดูข้อมูลอย่างเดียว
                      </span>
                    ) : (
                      <>
                    {canEditBooking(b) && (
                        <button
                          type="button"
                          disabled={isProcessingAction}
                          onClick={() => setEditingBooking(b)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#f5f0fa] text-[#582c83] border border-[#582c83]/30 text-xs font-bold touch-target disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          แก้ไขข้อมูล
                        </button>
                    )}
                    {b.status === "pending" && (
                      <>
                        <button
                          disabled={isProcessingAction}
                          onClick={() => handleConfirmApprove(b)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold touch-target shadow-xs disabled:opacity-50 transition-[transform,background-color] duration-150 active:scale-95"
                        >
                          <CheckCircle className="w-4 h-4" />
                          อนุมัติ
                        </button>
                        <button
                          disabled={isProcessingAction}
                          onClick={() => {
                            setRejectingBooking(b);
                            setRejectReason("");
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold touch-target shadow-xs disabled:opacity-50 transition-[transform,background-color] duration-150 active:scale-95"
                        >
                          <XCircle className="w-4 h-4" />
                          ไม่อนุมัติ
                        </button>
                        <button
                          disabled={isProcessingAction}
                          onClick={async () => {
                            const ok = await dialog.confirm({
                              title: "ยืนยันการยกเลิกคำขอจอง",
                              message: "คำขอนี้จะถูกเปลี่ยนเป็นสถานะยกเลิก และไม่สามารถเปลี่ยนกลับได้ ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน) และเรียกคืนข้อความที่ส่งแล้วไม่ได้",
                              tone: "danger",
                              confirmLabel: "ยืนยันยกเลิก",
                            });
                            if (ok) {
                              handleUpdateStatus(b.id, "pending", "cancelled", "ยกเลิกคำขอ");
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 text-xs font-bold touch-target transition-colors"
                        >
                          ยกเลิก
                        </button>
                      </>
                    )}

                    {b.status === "approved" && (
                      <button
                        disabled={isProcessingAction}
                        onClick={async () => {
                          const ok = await dialog.confirm({
                            title: "ยืนยันการยกเลิกรายการที่อนุมัติแล้ว",
                            message: "ช่วงเวลาจะถูกคืนสู่ระบบและผู้จองจะเห็นสถานะเปลี่ยนเป็นยกเลิก ระบบจะแจ้งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน) และเรียกคืนข้อความที่ส่งแล้วไม่ได้",
                            tone: "danger",
                            confirmLabel: "ยืนยันยกเลิก",
                          });
                          if (ok) {
                            handleUpdateStatus(b.id, "approved", "cancelled", "ผู้ดูแลยกเลิกหลังการอนุมัติ");
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-300 bg-red-50/70 text-red-700 hover:bg-red-100 text-xs font-bold touch-target transition-colors"
                      >
                        <AlertTriangle className="w-4 h-4 text-red-600" />
                        ยกเลิกการจองนี้
                      </button>
                    )}

                    {adminUser.role === "superadmin" && (b.status === "cancelled" || b.status === "rejected") && (
                      <button
                        disabled={isProcessingAction}
                        onClick={() => handleDeleteBooking(b)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-300 bg-red-50/70 text-red-700 hover:bg-red-100 text-xs font-bold touch-target disabled:opacity-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4 text-red-600" />
                        ลบรายการ
                      </button>
                    )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          <div className="bg-white/88 backdrop-blur-xl rounded-2xl border border-white/80 p-4 shadow-[0_8px_30px_rgba(88,44,131,0.04)]">
            <Pagination
              currentPage={currentPage}
              totalItems={totalBookings}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
              className="border-t-0 pt-0"
            />
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectingBooking && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full border border-white/80 shadow-[0_25px_60px_rgba(88,44,131,0.18)] p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#e6e2ea]">
              <h3 className="font-extrabold text-base text-rose-700 flex items-center gap-1.5">
                <XCircle className="w-5 h-5 text-rose-600" />
                ระบุเหตุผลที่ไม่อนุมัติคำขอ
              </h3>
              <button
                onClick={() => setRejectingBooking(null)}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:bg-gray-100 touch-target"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[#595963] font-medium">
              คำขอ: <strong className="text-[#1e1e24]">{rejectingBooking.activity_name}</strong> ({rejectingBooking.booking_code})
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#1e1e24]">
                เหตุผลการไม่อนุมัติ <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                placeholder="เช่น ห้องปิดปรับปรุงระบบไฟฟ้าในวันดังกล่าว หรือ ขัดต่อระเบียบการใช้สถานที่"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full p-3 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#a1a1aa] focus:outline-none focus:ring-2 focus:ring-rose-500 text-xs touch-target shadow-2xs"
              />
              <p className="text-xs text-gray-500">เหตุผลนี้จะถูกบันทึกในประวัติของระบบ และส่งเข้ากลุ่ม Telegram (ถ้าเปิดใช้งาน) ซึ่งเรียกคืนไม่ได้ จึงไม่ควรใส่ข้อมูลส่วนบุคคล</p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectingBooking(null)}
                className="px-4 py-2 rounded-xl border border-[#e6e2ea] text-xs font-bold text-gray-700 hover:bg-gray-50 touch-target"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!rejectReason.trim() || isProcessingAction}
                onClick={() => handleUpdateStatus(rejectingBooking.id, "pending", "rejected", rejectReason.trim())}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold touch-target shadow-xs disabled:opacity-50"
              >
                {isProcessingAction ? "กำลังบันทึก..." : "ยืนยันไม่อนุมัติ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Details & Items Modal */}
      {selectedBookingDetails && (() => {
        const closeDetailsModal = () => {
          if (isProcessingAction) return;
          setPaymentActionNote("");
          setSelectedBookingDetails(null);
        };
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
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 lg:p-5 animate-in fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-modal-title"
          onClick={closeDetailsModal}
        >
          <div
            className="bg-white rounded-2xl sm:rounded-3xl w-[95vw] sm:w-[94vw] lg:w-[96vw] max-w-6xl max-h-[92dvh] lg:h-[92vh] border border-[#e6e2ea] shadow-[0_25px_60px_rgba(88,44,131,0.22)] flex flex-col overflow-hidden"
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
                  onClick={closeDetailsModal}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 flex items-center justify-center text-[#595963] shrink-0 touch-target cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body (2 Columns on Desktop, 1 Column on Mobile) */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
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
                    {adminUser?.role !== "staff" && selectedBookingDetails.status === "pending" && (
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
                    if (!d.organization_name && !d.coordinator_email && !d.invoice_requested && !setup && !diet && !snack && !onlineName && !formatFoodAudience(d)) return null;
                    return (
                      <div className="space-y-2 p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf8fd] text-sm break-words">
                        <h4 className="font-bold text-[#582c83]">หน่วยงานและความต้องการเพิ่มเติม</h4>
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
                      adminUser.role !== "staff" && selectedBookingDetails.status === "approved" && hasPaymentDue;
                    const canVerifyPayment =
                      adminUser.role !== "staff" &&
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
                        <h4 className="font-bold text-[#582c83]">หลักฐานการชำระเงิน (สลิปโอนเงิน)</h4>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${modalPayCfg.cls}`}
                        >
                          {modalPayCfg.modalLabel}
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
                                    title: "ลิงก์แนบสลิปและใบเสร็จ",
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
                                <span>{isGeneratingPayLink ? "กำลังสร้างลิงก์..." : "คัดลอกลิงก์แนบสลิป/ใบเสร็จ"}</span>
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
                            aria-label="หมายเหตุการชำระเงิน หรือเหตุผลขอสลิปใหม่"
                            placeholder="หมายเหตุการชำระเงิน / เหตุผลขอสลิปใหม่ (เช่น ชำระเงินสด, สลิปไม่ชัด)"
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
                                          payment_note: data.payment_note ?? prev.payment_note,
                                          payment_verified_at: data.payment_verified_at ?? prev.payment_verified_at,
                                        }
                                      : prev
                                  );
                                  setPaymentActionNote("");
                                  setReloadKey((k) => k + 1);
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
                                    setReloadKey((k) => k + 1);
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
                  <div className="space-y-2.5 p-4 rounded-2xl border border-[#e6e2ea] bg-white">
                    <h4 className="font-bold text-sm text-[#582c83]">ประวัติการเปลี่ยนสถานะ</h4>
                    <div className="space-y-2">
                      {selectedBookingDetails.history?.map((h: any, idx: number) => (
                        <div key={idx} className="p-3 rounded-xl bg-gray-50 border border-[#e6e2ea] text-xs sm:text-sm space-y-0.5 break-words">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                            <span className="text-[#1e1e24]">
                              {h.from_status ? `${h.from_status} → ` : ""}{h.to_status}
                            </span>
                            <span className="text-gray-500 text-xs">{formatThaiDate(h.changed_at)} {formatThaiTime(h.changed_at)}</span>
                          </div>
                          {(h.changed_by_name || h.changed_by === "booker") && <p className="text-gray-600 text-xs sm:text-sm">โดย: {h.changed_by_name || "ผู้จอง"}</p>}
                          {h.reason && <p className="text-gray-600 text-xs sm:text-sm">เหตุผล: {h.reason}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-[#e6e2ea] bg-[#faf7fd] flex flex-wrap items-center justify-end gap-2.5">
              {canEditBooking(selectedBookingDetails) && (
                <button
                  type="button"
                  disabled={isProcessingAction}
                  onClick={() => setEditingBooking(selectedBookingDetails)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-sm font-bold inline-flex items-center gap-1.5 touch-target transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  แก้ไขข้อมูล
                </button>
              )}
              <button
                type="button"
                disabled={isProcessingAction}
                onClick={closeDetailsModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-[#e6e2ea] text-sm font-bold text-[#1e1e24] hover:bg-gray-50 touch-target transition-colors cursor-pointer disabled:opacity-50"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
        );
      })()}
      {/* Edit Pending Booking Modal */}
      {editingBooking && adminUser?.role !== "staff" && (
        <AdminEditBookingModal
          booking={editingBooking}
          onClose={() => setEditingBooking(null)}
          onSaved={(updated) => {
            setEditingBooking(null);
            if (selectedBookingDetails && selectedBookingDetails.id === updated?.id) {
              setSelectedBookingDetails(updated);
            }
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {/* User Management Modal */}
      {adminUser.role === 'superadmin' && (
        <AdminUserManagementModal
          isOpen={isUserManagementOpen}
          onClose={() => setIsUserManagementOpen(false)}
          currentAdmin={adminUser}
          onUserUpdated={checkAuth}
        />
      )}
      {adminUser.role !== "staff" && (
        <>
          <FoodPriceManagementModal
            isOpen={isFoodPriceModalOpen}
            onClose={() => setIsFoodPriceModalOpen(false)}
          />
          <RoomFeeManagementModal
            isOpen={isRoomFeeModalOpen}
            onClose={() => setIsRoomFeeModalOpen(false)}
          />
          <LayoutImagesManagementModal
            isOpen={isLayoutImagesModalOpen}
            onClose={() => setIsLayoutImagesModalOpen(false)}
          />
        </>
      )}

      {/* ── 8-Hour Session Expired Alert Modal ──────────────────────────────── */}
      {isSessionExpiredModalOpen && (
        <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full border border-white/80 shadow-[0_25px_60px_rgba(88,44,131,0.3)] p-6 space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto shadow-inner">
              <Clock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-black text-lg text-[#1e1e24]">เซสชันหมดอายุ</h3>
              <p className="text-xs text-[#595963] leading-relaxed">
                ระยะเวลาการเข้าสู่ระบบของคุณครบกำหนด <strong>8 ชั่วโมง</strong> แล้ว เพื่อความปลอดภัยของข้อมูล กรุณาเข้าสู่ระบบใหม่อีกครั้ง
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => router.push(buildLoginUrl(true))}
                className="w-full py-2.5 px-4 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold touch-target shadow-2xs transition-[transform,background-color] duration-150 active:scale-95"
              >
                เข้าสู่ระบบใหม่
              </button>
            </div>
          </div>
        </div>
      )}
      {dialog.element}
    </div>
  );
}