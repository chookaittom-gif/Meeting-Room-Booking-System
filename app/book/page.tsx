"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TERMS_BOOKING_TITLE, TERMS_BOOKING_ITEMS, TERMS_BOOKING_CHECKBOX, TERMS_PDPA_TITLE, TERMS_PDPA_TEXT, TERMS_PDPA_CHECKBOX } from "@/lib/terms";
import { useBookingStore, BookingFormData, toEpochSeconds, EQUIPMENT_OPTIONS, formatEquipmentItems, DayMenuForm, resolveInvoiceBranch, isInvoiceBranchAnswered, InvoiceBranchType } from "@/lib/booking-store";
import { isOverOrdered, formatLunchDietBreakdown, foodGroupsOf, groupCounts, peopleBreakdown, toFoodAudience, foodAudienceLabel } from "@/lib/booking-extras";
import { formatThaiDateString, addDaysToDateStr, countBookingDays, isOvertimeRange } from "@/lib/date-utils";
import { getBangkokTodayStr, isValidDateStr } from "@/lib/calendar-rooms";
import { findConflicts, suggestSlots, formatRange, statusLabel, toBangkokTime, BusyRange, FreeSlot } from "@/lib/availability";
import { ThaiDatePicker } from "@/app/components/ThaiDatePicker";
import { RoomSelect } from "@/app/components/RoomSelect";
import { CoordinatorContactCard } from "@/app/components/CoordinatorContactCard";
import { FOOD_CATALOG, FoodItemCatalog, LUNCH_ITEM_CODES, SNACK_SET_CODES, SNACK_DRINK_CODES, lunchHeadcountForItem, calculateLunchDietBreakdown, TableLayout, TABLE_LAYOUT_CATALOG, MeetingType, ROOM_FEE_CATALOG, RoomFeeInfo, getRoomFee, resolveRoomRateTier, isMeetingTypeAllowedForRoom, MAX_BOOKING_DAYS, MAX_SETUP_DAYS_BEFORE, isValidEmail, isValidThaiTaxId, BookingExtraDetails, ROOM_LIST, isRoomId, normalizeRoomId, getRoomName, getRoomCapacity, getLayoutCapacity, getRoomFixedLayout, OnlineMeetingPlatform, ONLINE_MEETING_PLATFORMS, MAX_ONLINE_PLATFORM_OTHER, MAX_ONLINE_MEETING_URL, isValidMeetingUrl, FoodAudience, FoodGroup, FOOD_GROUPS, FOOD_AUDIENCE_LABELS, FOOD_CHIP_LABELS } from "@/lib/types";
import type { TableLayoutImageMap } from "@/lib/layout-images";
import { Calendar, Users, Utensils, Coffee, CheckCircle, ChevronRight, ChevronLeft, AlertCircle, Loader2, Sparkles, Clock, ShieldCheck, Building2, Globe, ZoomIn, X } from "lucide-react";

const STEPS = [
  { id: 1, label: "ข้อมูลกิจกรรม", icon: Calendar },
  { id: 2, label: "สถานที่และผัง", icon: Users },
  { id: 3, label: "อาหารกลางวัน", icon: Utensils },
  { id: 4, label: "อาหารว่างและเครื่องดื่ม", icon: Coffee },
  { id: 5, label: "สรุปและยืนยัน", icon: CheckCircle },
];


const INPUT_CLS =
  "w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs";

// Selectable snack-serving times: every 30 minutes across the day (24-hour, regardless of device language)
const TIME_SLOTS: string[] = Array.from({ length: 48 }, (_, i) => {
  const mins = i * 30;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
});

// One-tap start/end pairs (all on the 30-minute grid)
const TIME_PRESETS = [
  { label: "ช่วงเช้า", start: "08:30", end: "12:00" },
  { label: "ช่วงบ่าย", start: "13:00", end: "16:30" },
  { label: "เต็มวัน", start: "08:30", end: "16:30" },
];

const toMins = (t: string): number => {
  const m = /^(\d\d):(\d\d)$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

// Time controls: a 3:1 border (WCAG 1.4.11) so unselected controls keep a visible shape
const TIME_FIELD_CLS = INPUT_CLS.replace("border-[#e6e2ea]", "border-[#8c8c96]");
const TIME_FIELD_ERR_CLS = INPUT_CLS.replace("border-[#e6e2ea]", "border-red-500");

const minsToTime =(m: number): string => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// 24-hour HH:MM text field. Auto-inserts ":", only passes a complete valid time up; reverts to the committed value on blur.
function TimeInput({
  value,
  onChange,
  ariaLabel,
  placeholder,
  allowEmpty,
  invalid,
  errorId,
  maxMins,
}: {
  value: string;
  onChange: (t: string) => void;
  ariaLabel: string;
  placeholder?: string;
  allowEmpty?: boolean;
  invalid?: boolean;
  errorId?: string; // id of the message shown while invalid
  maxMins?: number; // latest typable time (minutes from 00:00); keystrokes that can only lead past it are ignored
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const format = (raw: string) => {
    let d = raw.replace(/\D/g, "").slice(0, 4);
    if (d.length > 0 && d[0] > "2") d = "0" + d; // "9" -> "09"
    d = d.slice(0, 4);
    return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
  };
  const handle = (raw: string) => {
    const t = format(raw);
    if (maxMins !== undefined) {
      // smallest time this prefix could still become (missing digits = 0); past the limit -> ignore the keystroke
      const d = t.replace(":", "").padEnd(4, "0");
      if (Number(d.slice(0, 2)) * 60 + Number(d.slice(2)) > maxMins) return;
    }
    setDraft(t);
    if (t === "" && allowEmpty) return onChange("");
    const m = /^(\d\d):(\d\d)$/.exec(t);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) onChange(t);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      value={draft}
      placeholder={placeholder ?? "HH:MM"}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      onChange={(e) => handle(e.target.value)}
      onBlur={() => setDraft(value)}
      className={invalid ? TIME_FIELD_ERR_CLS : TIME_FIELD_CLS}
    />
  );
}

function BookingWizardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlType = searchParams.get("type");
  const urlRoom = searchParams.get("room");
  const urlDate = searchParams.get("date");
  const urlStart = searchParams.get("start");
  const urlEnd = searchParams.get("end");
  const { formData, updateFormData, resetFormData, isLoaded } = useBookingStore();
  const [orgTypeChosen, setOrgTypeChosen] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [stepDir, setStepDir] = useState<"next" | "back">("next"); // slide direction for the step transition
  const [errorTick, setErrorTick] = useState(0); // bumps each validation attempt so the error banner re-shakes
  const [activeDay, setActiveDay] = useState(0); // day tab shown in steps 3-4 when menus are set per day
  const [clash, setClash] = useState<{ conflicts: BusyRange[]; slots: FreeSlot[]; otherRoomId: string | null } | null>(null);

  // Busy ranges of the event day, used only to grey out taken time slots (null = unknown: stay open, server decides)
  const [dayBusy, setDayBusy] = useState<BusyRange[] | null>(null);
  const [foodCatalog, setFoodCatalog] = useState<Record<string, FoodItemCatalog>>(FOOD_CATALOG);
  const [roomFeeCatalog, setRoomFeeCatalog] = useState<Record<string, Record<MeetingType, RoomFeeInfo>>>(ROOM_FEE_CATALOG);
  const [layoutImages, setLayoutImages] = useState<TableLayoutImageMap>({});
  const [previewLayout, setPreviewLayout] = useState<{ name: string; desc: string; url: string } | null>(null);
  const [customTime, setCustomTime] = useState(false); // show typed start/end fields next to the presets
  const [setupCustom, setSetupCustom] = useState(false); // show the typed setup time field

  useEffect(() => {
    let stale = false;
    fetch("/api/food-catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const cat = (j as { catalog?: Record<string, FoodItemCatalog> } | null)?.catalog;
        if (!stale && cat) setFoodCatalog(cat);
      })
      .catch(() => {});
    fetch("/api/room-fees")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const cat = (j as { catalog?: Record<string, Record<MeetingType, RoomFeeInfo>> } | null)?.catalog;
        if (!stale && cat) setRoomFeeCatalog(cat);
      })
      .catch(() => {});
    fetch("/api/layout-images")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const imgs = (j as { images?: TableLayoutImageMap } | null)?.images;
        if (!stale && imgs) setLayoutImages(imgs);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    if (!previewLayout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewLayout(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [previewLayout]);
  useEffect(() => {
    setDayBusy(null);
    if (!formData.booking_date) return;
    let stale = false;
    fetch(`/api/availability?room=${formData.room_id}&date=${formData.booking_date}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!stale) setDayBusy((j as any)?.busy ?? null);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [formData.room_id, formData.booking_date]);

  // Sync ?type=internal|external, ?room=..., ?date=YYYY-MM-DD, ?start=HH:mm, ?end=HH:mm after sessionStorage draft loads
  useEffect(() => {
    if (!isLoaded) return;
    const patch: Partial<BookingFormData> = {};
    const normalizedUrlRoom = urlRoom ? normalizeRoomId(urlRoom) : urlRoom;
    if (normalizedUrlRoom && isRoomId(normalizedUrlRoom) && normalizedUrlRoom !== formData.room_id) {
      patch.room_id = normalizedUrlRoom;
    }
    if (isValidDateStr(urlDate) && urlDate >= getBangkokTodayStr()) {
      if (urlDate !== formData.booking_date || formData.multi_day) {
        patch.booking_date = urlDate;
        patch.multi_day = false;
        patch.end_date = "";
      }
    }
    const hhmmRe = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (urlStart && urlEnd && hhmmRe.test(urlStart) && hhmmRe.test(urlEnd) && toMins(urlEnd) > toMins(urlStart)) {
      if (urlStart !== formData.start_time) patch.start_time = urlStart;
      if (urlEnd !== formData.end_time) patch.end_time = urlEnd;
      const matchesPreset = TIME_PRESETS.some((p) => p.start === urlStart && p.end === urlEnd);
      if (!matchesPreset) setCustomTime(true);
    }
    if (urlType === "internal") {
      if (formData.meeting_type !== "internal" || formData.wants_invoice) {
        patch.meeting_type = "internal";
        patch.wants_invoice = false;
      }
      setOrgTypeChosen(true);
    } else if (urlType === "external") {
      if (formData.meeting_type === "internal" || formData.meeting_type === "small_group") {
        patch.meeting_type = "seminar";
      }
      setOrgTypeChosen(true);
    } else {
      setOrgTypeChosen(false);
    }
    if (Object.keys(patch).length > 0) updateFormData(patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, urlType, urlRoom, urlDate, urlStart, urlEnd]);

  const fixedLayout = getRoomFixedLayout(formData.room_id);
  useEffect(() => {
    if (isLoaded && fixedLayout && formData.table_layout !== fixedLayout) updateFormData({ table_layout: fixedLayout });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, fixedLayout, formData.table_layout]);

  useEffect(() => {
    if (isLoaded && !isMeetingTypeAllowedForRoom(formData.room_id, formData.meeting_type)) {
      updateFormData({ room_id: "floor7" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, formData.room_id, formData.meeting_type]);

  const selectBookingOrgType = (nextType: "internal" | "external") => {
    if (nextType === "internal") {
      updateFormData({ meeting_type: "internal", wants_invoice: false });
    } else {
      updateFormData({
        meeting_type: formData.meeting_type === "wedding" ? "wedding" : "seminar",
      });
    }
    setOrgTypeChosen(true);
    const params = new URLSearchParams(searchParams.toString());
    params.set("type", nextType);
    router.replace(`/book?${params.toString()}`, { scroll: false });
  };

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
      </div>
    );
  }

  if (!orgTypeChosen) {
    return (
      <div className="w-full max-w-3xl mx-auto py-6 sm:py-10 space-y-6">
        <div className="bg-white/90 backdrop-blur-2xl rounded-3xl border border-[#e6e2ea] p-6 sm:p-8 shadow-[0_16px_48px_rgba(88,44,131,0.06)] space-y-5">
          <div className="text-center space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-black text-[#1e1e24]">เลือกประเภทผู้ขอใช้สถานที่</h1>
            <p className="text-xs sm:text-sm text-[#595963]">
              กรุณาเลือกประเภทหน่วยงานก่อนกรอกแบบฟอร์ม เพื่อใช้สิทธิ์ได้อย่างถูกต้อง
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => selectBookingOrgType("internal")}
              className="flex items-start gap-3.5 text-left p-5 rounded-2xl border-2 border-[#e6e2ea] bg-white hover:border-[#582c83] hover:bg-[#faf7fd] transition-all touch-target cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-[#f5f0fa] border border-[#582c83]/15 text-[#582c83] flex items-center justify-center shrink-0 mt-0.5">
                <Building2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-bold text-[#1e1e24]">หน่วยงานภายใน ม.สวนดุสิต</span>
                <span className="block text-xs text-[#595963] mt-1 leading-relaxed">
                  สำหรับบุคลากรและหน่วยงานภายใน
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => selectBookingOrgType("external")}
              className="flex items-start gap-3.5 text-left p-5 rounded-2xl border-2 border-[#e6e2ea] bg-white hover:border-[#582c83] hover:bg-[#faf7fd] transition-all touch-target cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <Globe className="w-5 h-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-bold text-[#1e1e24]">หน่วยงานภายนอก / บุคคลทั่วไป</span>
                <span className="block text-xs text-[#595963] mt-1 leading-relaxed">
                  อบรมสัมมนาทั่วไป / จัดเลี้ยงและงานแต่งงาน
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxCapacity = getRoomCapacity(formData.room_id);
  const roomName = getRoomName(formData.room_id);
  const sMin = toMins(formData.start_time);
  const eMin = toMins(formData.end_time);
  const setMin = toMins(formData.setup_time);
  const durationSeconds =
    !Number.isNaN(sMin) && !Number.isNaN(eMin) && eMin > sMin ? (eMin - sMin) * 60 : 8 * 3600;
  const rateTier = resolveRoomRateTier(durationSeconds);
  const isHalfDay = rateTier === "half_day";
  const rateTierLabel = isHalfDay ? "ครึ่งวัน (≤ 4 ชม.)" : "เต็มวัน (> 4 ชม.)";
  const roomFeeInfo = roomFeeCatalog[formData.room_id]?.[formData.meeting_type] ?? getRoomFee(formData.room_id, formData.meeting_type);
  const roomFullDayFee = roomFeeInfo?.dailyRate ?? 0;
  const roomHalfDayFee = roomFeeInfo?.halfDayRate ?? 0;
  const roomDailyFee = isHalfDay ? roomHalfDayFee : roomFullDayFee;
  const roomDeposit = roomFeeInfo?.deposit ?? 0;
  const allowedRooms = ROOM_LIST.filter((r) => isMeetingTypeAllowedForRoom(r.id, formData.meeting_type));
  const bookingDays = formData.multi_day ? countBookingDays(formData.booking_date, formData.end_date) : 1;
  const isOvertime = isOvertimeRange(formData.start_time, formData.end_time);
  const isInternal = formData.meeting_type === "internal";
  const wantsInvoice = false; // invoice details are given to staff when paying
  const holdStartTime = formData.setup_time || formData.start_time; // the room is held from setup time
  // Epoch the room is held from for a given event day (setup may be 1-2 calendar days earlier)
  const holdStartEpoch = (eventDate: string) =>
    toEpochSeconds(formData.setup_time ? addDaysToDateStr(eventDate, -formData.setup_days_before) : eventDate, holdStartTime);
  const dietTotal = (formData.diet_halal || 0) + (formData.diet_vegetarian || 0) + (formData.diet_jay || 0) + (formData.diet_allergy || 0);
  const speakers = Math.max(0, Math.floor(Number(formData.speaker_count) || 0));
  // staff_count is stored with speakers inside it; the form asks for the two separately.
  const otherStaff = Math.max(0, (Number(formData.staff_count) || 0) - speakers);
  const seatedPeople = Number(formData.attendees_count) || 0; // general attendees only
  const totalPeople = seatedPeople + (Number(formData.staff_count) || 0); // counted against room capacity
  const groupCount = groupCounts(seatedPeople, Number(formData.staff_count) || 0, speakers);
  const presentGroups = FOOD_GROUPS.filter((g) => groupCount[g] > 0);
  const toAudience = (groups: FoodGroup[]) => toFoodAudience(groups, presentGroups);
  // Wi-Fi is opt-in: only what the booker typed (not every event uses it).
  const effectiveWifiAccounts = Math.max(0, Math.floor(Number(formData.equipment_quantities?.wifi ?? 0)));
  const lunchAudience = toAudience(foodGroupsOf(formData.lunch_audience));
  const snackAudience = toAudience(foodGroupsOf(formData.snack_audience));
  const audienceCount = (a: FoodAudience) => foodGroupsOf(a).reduce((sum, g) => sum + groupCount[g], 0);
  const activeEquipmentIds = (formData.equipment_items || []).filter((val) =>
    EQUIPMENT_OPTIONS.some((o) => o.id === val || o.label === val || o.name === val || val.startsWith(o.name))
  );
  const formattedEquipmentList = formatEquipmentItems(
    effectiveWifiAccounts >= 1 ? [...activeEquipmentIds, "wifi"] : activeEquipmentIds,
    effectiveWifiAccounts >= 1 ? { wifi: effectiveWifiAccounts } : {}
  );
  // Setup day choices: event day, or up to 2 days earlier, but never a day that has already passed (Bangkok)
  const todayBkk = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const setupDayOptions = Array.from({ length: MAX_SETUP_DAYS_BEFORE + 1 }, (_, n) => n).filter(
    (n) => !formData.booking_date || addDaysToDateStr(formData.booking_date, -n) >= todayBkk
  );
  // Slot is taken on the event day (only known once availability loaded; otherwise the server decides on submit)
  const busyBetween = (fromEpoch: number, toEpoch: number) =>
    !!dayBusy && !!formData.booking_date && findConflicts(dayBusy, fromEpoch, toEpoch).length > 0;
  const slotEpoch = (t: string) => toEpochSeconds(formData.booking_date, t);
  // Typed times (minute precision): same rules as validateStep, shown inline while typing
  const startErr = Number.isNaN(sMin) ? "กรุณาระบุเวลาเริ่มต้น" : null;
  const endErr = Number.isNaN(eMin)
    ? "กรุณาระบุเวลาสิ้นสุด"
    : eMin <= sMin
      ? "ต้องมากกว่าเวลาเริ่มต้น"
      : eMin - sMin < 120
        ? "จองขั้นต่ำ 2 ชั่วโมง"
        : null;
  const setupErr = !formData.setup_time
    ? null
    : formData.setup_days_before === 0 && setMin >= sMin
      ? "วันจัดงานต้องเข้าก่อนเวลาเริ่มต้น หรือเลือกวันก่อนวันจัดงาน"
      : null;
  const onlineUrl = formData.online_url.trim();
  const onlineUrlErr = formData.online_platform && onlineUrl && !isValidMeetingUrl(onlineUrl)
    ? "ลิงก์ต้องขึ้นต้นด้วย https:// เช่น https://zoom.us/j/123456789"
    : null;
  const liveClash =
    !startErr && !endErr && !setupErr && dayBusy && formData.booking_date
      ? findConflicts(dayBusy, holdStartEpoch(formData.booking_date), slotEpoch(formData.end_time))[0]
      : undefined;
  const presetMatch = TIME_PRESETS.some((p) => formData.start_time === p.start && formData.end_time === p.end);
  const showCustomTime = customTime || !presetMatch;
  // Setup dropdown options grouped by day: event day = 1h / 2h before the start; earlier days = morning / afternoon
  const setupGroups = setupDayOptions.map((n) => {
    const dateLabel = formData.booking_date ? ` (${formatThaiDateString(addDaysToDateStr(formData.booking_date, -n))})` : "";
    const options =
      n === 0
        ? [60, 120].map((d) => {
            const m = sMin - d;
            const time = Number.isNaN(m) || m < 0 ? "" : minsToTime(m);
            return {
              value: `0|${time}`,
              label: `ก่อนเริ่ม ${d / 60} ชม.${time ? ` (${time})` : ""}`,
              ok: !!time && !busyBetween(slotEpoch(time), slotEpoch(formData.start_time)),
            };
          })
        : [
            { value: `${n}|08:30`, label: "เช้า 08:30", ok: true },
            { value: `${n}|13:00`, label: "บ่าย 13:00", ok: true },
          ];
    return { label: `${n === 0 ? "วันจัดงาน" : `${n} วันก่อนวันจัดงาน`}${dateLabel}`, options };
  });
  const setupCurrent = `${formData.setup_days_before}|${formData.setup_time}`;
  const setupMatch = setupGroups.some((g) => g.options.some((o) => o.value === setupCurrent));
  const showSetupCustom = setupCustom || (!!formData.setup_time && !setupMatch);
  const setupSelectValue = showSetupCustom ? "custom" : formData.setup_time ? setupCurrent : "none";

  // ---- Menus: one shared menu, or one menu per booked day (multi-day only) ----
  const perDay = formData.per_day_menu && bookingDays > 1;
  const sharedMenu: DayMenuForm = {
    wants_lunch: formData.wants_lunch,
    lunch_items: formData.lunch_items,
    wants_snacks: formData.wants_snacks,
    snack_items: formData.snack_items,
  };
  // Per-day edits live in day_menus. They stay the source of truth while the option is on, even if the
  // range shrinks to one day (otherwise the stale shared menu would come back and be submitted).
  const perDayStore = formData.per_day_menu && formData.day_menus.length > 0;
  const menuForDay = (i: number): DayMenuForm => (perDayStore ? formData.day_menus[i] ?? sharedMenu : sharedMenu);
  const dayCount = Math.max(1, bookingDays);
  const currentDay = Math.min(activeDay, dayCount - 1);
  const menu = menuForDay(currentDay);

  // Edit the menu being shown (the shared one, or the active day's)
  const patchMenu = (patch: Partial<DayMenuForm>) => {
    if (!perDayStore) {
      updateFormData(patch);
      return;
    }
    // Keep the menus of days beyond the current range, in case the range grows again
    const next = Array.from({ length: Math.max(dayCount, formData.day_menus.length) }, (_, i) => menuForDay(i));
    next[currentDay] = { ...next[currentDay], ...patch };
    updateFormData({ day_menus: next });
  };

  const setPerDayMenu = (on: boolean) => {
    if (on) {
      // Start every day from the shared menu so nothing is lost
      updateFormData({ per_day_menu: true, day_menus: Array.from({ length: dayCount }, () => ({ ...sharedMenu })) });
    } else {
      // Back to one menu for all days: keep day 1's choices
      const first = formData.day_menus[0] ?? sharedMenu;
      updateFormData({ per_day_menu: false, day_menus: [], ...first });
      setActiveDay(0);
    }
  };

  const copyMenuFromPreviousDay = () => {
    if (!perDay || currentDay === 0) return;
    const next = Array.from({ length: dayCount }, (_, i) => menuForDay(i));
    next[currentDay] = JSON.parse(JSON.stringify(next[currentDay - 1]));
    updateFormData({ day_menus: next });
  };

  // Changing who eats resets the per-person quantities on every day (tables, booths and drinks keep theirs).
  const setAudience = (kind: "lunch" | "snack", value: FoodAudience) => {
    const n = Math.max(1, audienceCount(value));
    const codes: readonly string[] =
      kind === "lunch"
        ? LUNCH_ITEM_CODES.filter((c) => c !== "chinese_table" && c !== "food_booth")
        : SNACK_SET_CODES.filter((c) => c !== "afternoon_tea");
    const key = kind === "lunch" ? "lunch_items" : "snack_items";
    const apply = (m: DayMenuForm): DayMenuForm => ({
      ...m,
      [key]: Object.fromEntries(Object.entries(m[key]).map(([c, q]) => [c, q > 0 && codes.includes(c) ? n : q])),
    });
    updateFormData({
      [kind === "lunch" ? "lunch_audience" : "snack_audience"]: value,
      ...(perDayStore ? { day_menus: formData.day_menus.map(apply) } : { [key]: apply(sharedMenu)[key] }),
    });
  };

  // Changing the head counts on step 1 resets per-person quantities of meals whose eaters changed; others keep typed numbers
  const changeCounts = (patch: Partial<Pick<BookingFormData, "attendees_count" | "staff_count" | "speaker_count">>) => {
    const next = { ...formData, ...patch };
    const after = groupCounts(Number(next.attendees_count) || 0, Number(next.staff_count) || 0, Math.floor(Number(next.speaker_count) || 0));
    const sum = (counts: Record<FoodGroup, number>, groups: readonly FoodGroup[]) => groups.reduce((t, g) => t + counts[g], 0);
    const resized = (["lunch", "snack"] as const).flatMap((kind) => {
      const groups = foodGroupsOf(kind === "lunch" ? formData.lunch_audience : formData.snack_audience);
      const n = sum(after, groups) || sum(after, FOOD_GROUPS);
      if (n === (sum(groupCount, groups) || sum(groupCount, FOOD_GROUPS))) return [];
      const codes: readonly string[] =
        kind === "lunch"
          ? LUNCH_ITEM_CODES.filter((c) => c !== "chinese_table" && c !== "food_booth")
          : SNACK_SET_CODES.filter((c) => c !== "afternoon_tea");
      return [{ key: kind === "lunch" ? ("lunch_items" as const) : ("snack_items" as const), codes, n: Math.max(1, n) }];
    });
    const resize = (m: DayMenuForm): DayMenuForm => {
      const out = { ...m };
      for (const { key, codes, n } of resized) {
        out[key] = Object.fromEntries(Object.entries(m[key]).map(([c, q]) => [c, q > 0 && codes.includes(c) ? n : q]));
      }
      return out;
    };
    const shared = resize(sharedMenu);
    updateFormData({
      ...patch,
      ...(perDayStore ? { day_menus: formData.day_menus.map(resize) } : { lunch_items: shared.lunch_items, snack_items: shared.snack_items }),
    });
  };

  const goToSpeakerField = () => {
    setErrorMsg(null);
    setStepDir("back");
    setCurrentStep(1);
    window.setTimeout(() => {
      const field = document.getElementById("speaker-count");
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    }, 400);
  };

  const audiencePicker = (kind: "lunch" | "snack", value: FoodAudience) => {
    const picked = value === "all" ? presentGroups : foodGroupsOf(value);
    const chip = (key: string, label: string, count: number, checked: boolean, onChange: () => void) => (
      <label
        key={key}
        className={`min-h-[44px] inline-flex items-center gap-2 px-3 rounded-xl border text-xs sm:text-sm font-semibold ${
          checked ? "border-[#582c83] bg-[#f5f0fa]" : "border-[#e6e2ea] bg-white"
        } ${count < 1 ? "opacity-50" : "cursor-pointer"}`}
      >
        <input type="checkbox" checked={checked} disabled={count < 1} onChange={onChange} />
        {label} ({count.toLocaleString()} คน)
      </label>
    );
    const people = picked.reduce((t, g) => t + groupCount[g], 0) || totalPeople;
    const ordered = (perDayStore ? formData.day_menus : [sharedMenu]).flatMap((m) => Object.entries(kind === "lunch" ? m.lunch_items : m.snack_items));
    return (
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-bold text-[#582c83]">จัดให้ใคร (เลือกได้หลายกลุ่ม)</legend>
        <div className="flex flex-wrap gap-2">
          {chip("all", FOOD_AUDIENCE_LABELS.all, totalPeople, value === "all", () => setAudience(kind, "all"))}
          {FOOD_GROUPS.filter((g) => g !== "speakers" || speakers > 0).map((g) =>
            chip(g, g === "organizers" && speakers > 0 ? `${FOOD_CHIP_LABELS[g]} (ไม่รวมวิทยากร)` : FOOD_CHIP_LABELS[g], groupCount[g], groupCount[g] > 0 && picked.includes(g), () => {
              const next = picked.includes(g) ? picked.filter((x) => x !== g) : [...picked, g];
              if (next.length > 0) setAudience(kind, toAudience(next)); // at least one group stays
            })
          )}
        </div>
        {speakers < 1 && (
          <button type="button" onClick={goToSpeakerField} className="min-h-[44px] text-xs sm:text-sm font-semibold text-[#582c83] underline">
            มีวิทยากร? กรอกจำนวนวิทยากรที่หน้า 1
          </button>
        )}
        {people > 0 && isOverOrdered(kind, ordered, people) && (
          <p role="status" className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900">
            จำนวนชุดมากกว่าคนที่จัดให้ ({people.toLocaleString()} คน) หากสั่งเผื่อ ไปต่อได้
          </p>
        )}
      </fieldset>
    );
  };

  const itemsOfMenu = (m: DayMenuForm) => {
    const items: { item: FoodItemCatalog; qty: number; subtotal: number }[] = [];
    const push = (map: Record<string, number>) => {
      for (const [code, qty] of Object.entries(map)) {
        const item = foodCatalog[code] ?? FOOD_CATALOG[code];
        if (qty > 0 && item) {
          items.push({ item, qty, subtotal: item.unitPrice * qty });
        }
      }
    };
    if (m.wants_lunch) push(m.lunch_items);
    if (m.wants_snacks) push(m.snack_items);
    return items;
  };
  const dayItems = Array.from({ length: dayCount }, (_, i) => itemsOfMenu(menuForDay(i)));
  const dayFoodTotals = dayItems.map((list) => list.reduce((sum, i) => sum + i.subtotal, 0));
  const foodGrandTotal = dayFoodTotals.reduce((sum, t) => sum + t, 0);

  const anyLunch = Array.from({ length: dayCount }, (_, i) => menuForDay(i)).some((m) => m.wants_lunch);
  const anySnacks = Array.from({ length: dayCount }, (_, i) => menuForDay(i)).some((m) => m.wants_snacks);
  const snackTimeText = [
    formData.snack_time_morning ? `เช้า ${formData.snack_time_morning}` : "",
    formData.snack_time_afternoon ? `บ่าย ${formData.snack_time_afternoon}` : "",
  ].filter(Boolean).join(", ");

  // Special diets + snack serving times (null when nothing was filled in)
  const buildExtraDetails = (): BookingExtraDetails | null => {
    const extra: BookingExtraDetails = {};
    const note = formData.diet_allergy_note.trim();
    if (anyLunch && (dietTotal > 0 || note)) {
      extra.diet = {
        halal: formData.diet_halal || 0,
        vegetarian: formData.diet_vegetarian || 0,
        jay: formData.diet_jay || 0,
        allergy: formData.diet_allergy || 0,
        ...(note ? { allergy_note: note } : {}),
      };
    }
    if (anySnacks && (formData.snack_time_morning || formData.snack_time_afternoon)) {
      extra.snack_times = {
        ...(formData.snack_time_morning ? { morning: formData.snack_time_morning } : {}),
        ...(formData.snack_time_afternoon ? { afternoon: formData.snack_time_afternoon } : {}),
      };
    }
    if (speakers) extra.speaker_count = speakers;
    const audience = {
      ...(anyLunch && lunchAudience !== "all" ? { lunch: lunchAudience } : {}),
      ...(anySnacks && snackAudience !== "all" ? { snack: snackAudience } : {}),
    };
    if (audience.lunch || audience.snack) extra.food_audience = audience;
    if (formData.online_platform) {
      extra.online_meeting = {
        platform: formData.online_platform,
        ...(formData.online_platform === "other" ? { platform_other: formData.online_platform_other.trim() } : {}),
        ...(onlineUrl ? { url: onlineUrl } : {}),
      };
    }
    return extra.diet || extra.snack_times || extra.online_meeting || extra.food_audience || extra.speaker_count ? extra : null;
  };

  // Validate current step before advancing
  // Take the person to the field the banner is talking about
  const markInvalid = (id: string) => {
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      if (!field) return;
      field.setAttribute("aria-invalid", "true");
      field.focus();
      field.addEventListener("input", () => field.removeAttribute("aria-invalid"), { once: true });
    });
  };

  const validateStep = (step: number): boolean => {
    setErrorMsg(null);
    setErrorTick((t) => t + 1);

    if (step === 1) {
      if (!formData.activity_name.trim()) {
        markInvalid("bk-field-1");
        setErrorMsg("กรุณาระบุชื่อกิจกรรม");
        return false;
      }
      if (!formData.coordinator_name.trim()) {
        markInvalid("bk-field-4");
        setErrorMsg("กรุณาระบุชื่อผู้ประสานงาน");
        return false;
      }
      if (!formData.organization_name.trim()) {
        markInvalid("bk-field-3");
        setErrorMsg("กรุณาระบุชื่อหน่วยงาน/องค์กร");
        return false;
      }
      const phoneClean = formData.coordinator_phone.replace(/[-\s]/g, "");
      if (!/^0\d{9}$/.test(phoneClean)) {
        markInvalid("bk-field-5");
        setErrorMsg("เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลักและขึ้นต้นด้วย 0 (เช่น 0812345678)");
        return false;
      }
      const trimmedEmail = formData.coordinator_email.trim();
      if (!trimmedEmail) {
        markInvalid("coordinator-email");
        setErrorMsg("กรุณากรอกอีเมลสำหรับรับข้อมูลยืนยันการจอง");
        return false;
      }
      if (!isValidEmail(trimmedEmail)) {
        markInvalid("coordinator-email");
        setErrorMsg("รูปแบบอีเมลไม่ถูกต้อง");
        return false;
      }
      if (wantsInvoice) {
        if (!formData.invoice_name.trim() || !formData.invoice_address.trim()) {
          setErrorMsg("กรุณากรอกชื่อและที่อยู่ สำหรับออกใบเสร็จ/ใบแจ้งหนี้ให้ครบ");
          return false;
        }
        if (!isInvoiceBranchAnswered(formData)) {
          setErrorMsg(formData.invoice_branch_type === "branch" ? "กรุณาระบุเลขสาขา" : "กรุณาเลือกสาขา (สำนักงานใหญ่ / สาขา / ไม่มีสาขา)");
          return false;
        }
        if (!isValidThaiTaxId(formData.invoice_tax_id.replace(/[-\s]/g, ""))) {
          setErrorMsg("เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก)");
          return false;
        }
      }
      if (formData.attendees_count <= 0) {
        markInvalid("bk-field-7");
        setErrorMsg("จำนวนผู้เข้าร่วมต้องมากกว่า 0 คน");
        return false;
      }
      if (totalPeople > maxCapacity) {
        setErrorMsg(`จำนวนคนรวม (${totalPeople} คน) เกินความจุของ${roomName} (${maxCapacity} คน)`);
        return false;
      }
      if (!formData.booking_date) {
        setErrorMsg("กรุณาเลือกวันที่ต้องการจอง");
        return false;
      }

      // Check time range
      const [startH, startM] = formData.start_time.split(":").map(Number);
      const [endH, endM] = formData.end_time.split(":").map(Number);
      const startMins = startH * 60 + startM;
      const endMins = endH * 60 + endM;

      if (endMins <= startMins) {
        setErrorMsg("เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น");
        return false;
      }
      if (endMins - startMins < 120) {
        setErrorMsg("ระยะเวลาการจองขั้นต่ำต้องไม่น้อยกว่า 2 ชั่วโมง");
        return false;
      }
      if (formData.setup_time) {
        const [sh, sm] = formData.setup_time.split(":").map(Number);
        const setupMins = sh * 60 + sm;
        const daysBefore = formData.setup_days_before;
        if (formData.booking_date && addDaysToDateStr(formData.booking_date, -daysBefore) < todayBkk) {
          setErrorMsg("วันเข้าจัดเตรียมต้องไม่เป็นวันที่ผ่านมาแล้ว กรุณาเลือกวันเข้าจัดเตรียมใหม่");
          return false;
        }
        if (
          !Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > MAX_SETUP_DAYS_BEFORE ||
          (daysBefore === 0 && setupMins >= startMins)
        ) {
          setErrorMsg("เวลาเข้าจัดเตรียมต้องอยู่ก่อนเวลาเริ่ม และไม่เกิน 2 วันก่อนวันจัดงาน");
          return false;
        }
      }
      if (formData.online_platform === "other" && !formData.online_platform_other.trim()) {
        setErrorMsg("กรุณาระบุชื่อแพลตฟอร์มการประชุมออนไลน์");
        return false;
      }
      if (formData.online_platform && !onlineUrl) {
        setErrorMsg('กรุณากรอกลิงก์ประชุมออนไลน์ (หรือเลือก "ไม่มี" หากไม่มีการประชุมออนไลน์)');
        return false;
      }
      if (onlineUrlErr) {
        setErrorMsg("ลิงก์ประชุมออนไลน์ต้องขึ้นต้นด้วย https://");
        return false;
      }
      if (formData.multi_day && (bookingDays < 1 || bookingDays > MAX_BOOKING_DAYS)) {
        setErrorMsg(
          bookingDays < 1
            ? "วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น"
            : `จองต่อเนื่องได้ไม่เกิน ${MAX_BOOKING_DAYS} วัน`
        );
        return false;
      }
    }

    if (step === 2) {
      if (totalPeople > maxCapacity) {
        setErrorMsg(`จำนวนคนรวม (${totalPeople} คน) เกินความจุของ${roomName} (${maxCapacity} คน)`);
        return false;
      }
    }

    if (step === 3 || step === 4) {
      // Every booked day must be consistent: "wants" => at least one item with quantity > 0
      for (let i = 0; i < dayCount; i++) {
        const m = menuForDay(i);
        const dayLabel = perDay ? ` ของวันที่ ${i + 1}` : "";
        if (step === 3 && m.wants_lunch) {
          const activeLunchCodes = LUNCH_ITEM_CODES.filter((code) => (m.lunch_items[code] || 0) > 0);
          if (activeLunchCodes.length === 0) {
            setErrorMsg(`ท่านเลือกประสงค์อาหารกลางวัน${dayLabel} กรุณาเลือกรายการและระบุจำนวนอย่างน้อย 1 รายการ หรือเลือก 'ไม่ประสงค์'`);
            if (perDay) setActiveDay(i);
            return false;
          }
          if (activeLunchCodes.length > 1) {
            setErrorMsg(`สามารถเลือกอาหารกลางวันได้เพียง 1 ประเภทต่อวันเท่านั้น${dayLabel}`);
            if (perDay) setActiveDay(i);
            return false;
          }
          const dayLunchHeadcount = activeLunchCodes.reduce(
            (sum, code) => sum + lunchHeadcountForItem(code, m.lunch_items[code] || 0),
            0
          );
          if (dayLunchHeadcount > 0 && dietTotal > dayLunchHeadcount) {
            setErrorMsg(`จำนวนอาหารพิเศษและแพ้อาหารรวม (${dietTotal} คน) เกินจำนวนอาหารกลางวันที่สั่ง (${dayLunchHeadcount} คน)${dayLabel}`);
            if (perDay) setActiveDay(i);
            return false;
          }
        }
        if (step === 4 && m.wants_snacks) {
          if (!Object.values(m.snack_items).some((qty) => qty > 0)) {
            setErrorMsg(`ท่านเลือกประสงค์อาหารว่าง${dayLabel} กรุณาเลือกรายการและระบุจำนวนอย่างน้อย 1 รายการ หรือเลือก 'ไม่ประสงค์'`);
            if (perDay) setActiveDay(i);
            return false;
          }
          const activeSnackSets = SNACK_SET_CODES.filter((code) => (m.snack_items[code] || 0) > 0);
          if (activeSnackSets.length > 1) {
            setErrorMsg(`สามารถเลือกชุดอาหารว่างได้เพียง 1 แบบต่อวันเท่านั้น${dayLabel}`);
            if (perDay) setActiveDay(i);
            return false;
          }
        }
      }
    }

    return true;
  };

  const fetchBusy = async (room: string, date: string): Promise<BusyRange[] | null> => {
    try {
      const res = await fetch(`/api/availability?room=${room}&date=${date}`);
      if (!res.ok) return null;
      return ((await res.json()) as any).busy ?? null;
    } catch {
      return null;
    }
  };

  // Shows the clash panel and returns true when the chosen slot is taken.
  // `known` = conflicts already reported by the server (409). Without it the
  // availability API decides; if that API fails we stay open and let the server decide on submit.
  const explainClash = async (known?: BusyRange[]): Promise<boolean> => {
    if (bookingDays > 1) {
      // Multi-day: any busy day rejects the whole booking; no per-day suggestions
      const found: BusyRange[] = [];
      for (let i = 0; i < bookingDays; i++) {
        const d = addDaysToDateStr(formData.booking_date, i);
        const busy = await fetchBusy(formData.room_id, d);
        // setup time holds the room before day 1 only
        const from = i === 0 ? holdStartEpoch(d) : toEpochSeconds(d, formData.start_time);
        if (busy) found.push(...findConflicts(busy, from, toEpochSeconds(d, formData.end_time)));
      }
      const conflicts = known ?? found;
      if (conflicts.length === 0) return false;
      setClash({ conflicts, slots: [], otherRoomId: null });
      return true;
    }
    const start = holdStartEpoch(formData.booking_date); // setup time holds the room too
    const end = toEpochSeconds(formData.booking_date, formData.end_time);
    // Availability is only fetched for the event day, so skip suggestions when setup starts on an earlier day
    const earlierSetup = !!formData.setup_time && formData.setup_days_before > 0;
    const otherCandidates = [...allowedRooms]
      .filter((r) => r.id !== formData.room_id && seatedPeople <= r.capacity)
      .sort((a, b) => a.capacity - b.capacity);
    const [busy, ...otherBusies] = await Promise.all([
      fetchBusy(formData.room_id, formData.booking_date),
      ...(earlierSetup ? [] : otherCandidates.map((r) => fetchBusy(r.id, formData.booking_date))),
    ]);
    const conflicts = known ?? (busy ? findConflicts(busy, start, end) : []);
    if (conflicts.length === 0) return false;
    const freeRoom = earlierSetup
      ? null
      : otherCandidates.find((_, idx) => {
          const otherBusy = otherBusies[idx];
          return !!otherBusy && findConflicts(otherBusy, start, end).length === 0;
        }) ?? null;
    setClash({
      conflicts,
      slots: busy && !earlierSetup ? suggestSlots(busy, start, end, formData.booking_date) : [],
      otherRoomId: freeRoom ? freeRoom.id : null,
    });
    return true;
  };

  const handleNext = async () => {
    if (!validateStep(currentStep)) {
      // the error banner sits above the form; bring it into view
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (currentStep === 1) {
      setIsChecking(true);
      const clashed = await explainClash();
      setIsChecking(false);
      if (clashed) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setClash(null);
    }
    setStepDir("next");
    setCurrentStep((prev) => Math.min(prev + 1, 5));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBack = () => {
    setErrorMsg(null);
    setStepDir("back");
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Calculate price summary
  // (itemsOfMenu / dayItems / dayFoodTotals / foodGrandTotal are defined above, next to the menu helpers)
  const selectedItemsList = dayItems[0]; // shared menu, or day 1's menu when menus are set per day
  const totalPrice = dayFoodTotals[0];
  const grandTotalPrice = roomDailyFee * bookingDays + foodGrandTotal;
  const perDayNote =
    bookingDays > 1
      ? perDay
        ? `กำหนดเมนูแยกแต่ละวัน — กำลังเลือกเมนูของวันที่ ${currentDay + 1} จาก ${bookingDays} วัน`
        : `เมนูที่เลือกจะใช้เหมือนกันทุกวัน (จำนวนที่เลือกคือ "ต่อวัน" และคูณ ${bookingDays} วัน)`
      : "";

  // Shown at the top of steps 3-4 for multi-day bookings: same menu every day, or one menu per day
  const dayMenuControls =
    bookingDays > 1 ? (
      <div className="rounded-2xl border border-[#e6e2ea] bg-[#faf7fd] p-4 space-y-3">
        <label className="flex items-start gap-3 text-xs sm:text-sm font-bold text-[#1e1e24] cursor-pointer min-h-[44px]">
          <input
            type="checkbox"
            checked={perDay}
            onChange={(e) => setPerDayMenu(e.target.checked)}
            className="w-5 h-5 mt-0.5 accent-[#582c83] shrink-0"
          />
          <span>
            กำหนดเมนูแยกแต่ละวัน
            <span className="block text-xs font-medium text-[#595963] mt-0.5">
              เลือกเมื่อเมนูหรืองบอาหารแต่ละวันไม่เท่ากัน (ถ้าไม่เลือก เมนูเดียวกันจะใช้ทุกวัน)
            </span>
          </span>
        </label>

        {perDay && (
          <>
            <div role="tablist" aria-label="เลือกวันที่ต้องการกำหนดเมนู" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
              {Array.from({ length: dayCount }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={i === currentDay}
                  onClick={() => setActiveDay(i)}
                  className={`shrink-0 min-h-[44px] min-w-[104px] px-3 py-1.5 rounded-xl border text-left transition-colors ${
                    i === currentDay
                      ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white border-transparent shadow-xs"
                      : "bg-white text-[#1e1e24] border-[#e6e2ea] hover:bg-[#faf7fd]"
                  }`}
                >
                  <span className="block text-xs font-black">วันที่ {i + 1}</span>
                  <span className={`block text-xs whitespace-nowrap ${i === currentDay ? "text-white/85" : "text-[#595963]"}`}>
                    {formatThaiDateString(addDaysToDateStr(formData.booking_date, i))}
                  </span>
                  <span className={`block text-xs font-bold ${i === currentDay ? "text-white" : "text-[#582c83]"}`}>
                    {dayFoodTotals[i] > 0 ? `${dayFoodTotals[i].toLocaleString()} บาท` : "ไม่มีอาหาร"}
                  </span>
                </button>
              ))}
            </div>
            {currentDay > 0 && (
              <button
                type="button"
                onClick={copyMenuFromPreviousDay}
                className="inline-flex items-center min-h-[44px] px-4 py-2 rounded-xl border border-[#582c83]/30 bg-white text-[#582c83] text-xs font-bold hover:bg-[#f5f0fa] transition-colors"
              >
                คัดลอกเมนูจากวันที่ {currentDay}
              </button>
            )}
          </>
        )}
      </div>
    ) : null;

  // Submit to Server
  const handleSubmit = async () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(4)) {
      return;
    }
    if (!formData.accept_terms || !formData.accept_pdpa) {
      setErrorMsg("กรุณายอมรับเงื่อนไขการจองและนโยบายข้อมูลส่วนบุคคลให้ครบทั้ง 2 ข้อ");
      setErrorTick((t) => t + 1);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    updateFormData({ submitted_key: formData.request_key });

    const startsAt = toEpochSeconds(formData.booking_date, formData.start_time);
    const endsAt = toEpochSeconds(formData.booking_date, formData.end_time);

    const toPayloadItems = (list: typeof selectedItemsList) => list.map((i) => ({ item_code: i.item.code, quantity: i.qty }));
    const itemsPayload = toPayloadItems(selectedItemsList);

    const payload = {
      request_key: formData.request_key,
      room_id: formData.room_id,
      activity_name: formData.activity_name,
      project_name: formData.project_name.trim() || undefined,
      coordinator_name: formData.coordinator_name,
      coordinator_phone: formData.coordinator_phone,
      coordinator_line_id: formData.coordinator_line_id || undefined,
      meeting_type: formData.meeting_type,
      attendees_count: Number(formData.attendees_count),
      staff_count: Number(formData.staff_count || 0),
      table_layout: formData.table_layout,
      vvip_seats: Number(formData.vvip_seats || 0),
      vip_seats: Number(formData.vip_seats || 0),
      equipment_needed: JSON.stringify({
        items: formattedEquipmentList,
        other: "",
        notes: "",
      }),
      starts_at: startsAt,
      ends_at: endsAt,
      ...(bookingDays > 1 ? { days: bookingDays } : {}),
      items: itemsPayload,
      // Different menu per day: one item list per booked day (otherwise the server repeats `items` every day)
      ...(perDay ? { items_by_day: dayItems.map(toPayloadItems) } : {}),
      organization_name: formData.organization_name.trim(),
      coordinator_email: formData.coordinator_email.trim() || undefined,
      invoice: wantsInvoice
        ? {
            name: formData.invoice_name.trim(),
            address: formData.invoice_address.trim(),
            tax_id: formData.invoice_tax_id.replace(/[-\s]/g, ""),
            branch: resolveInvoiceBranch(formData),
          }
        : null,
      setup_starts_at: formData.setup_time ? holdStartEpoch(formData.booking_date) : null,
      extra_details: buildExtraDetails(),
      accept_terms: formData.accept_terms && formData.accept_pdpa,
    };

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      // A non-JSON error body (e.g. an edge 502/504 page) is a server error, not a connection problem
      const data = ((await res.json().catch(() => null)) ?? {}) as any;

      if (!res.ok || !data.booking) {
        if (res.status === 409) {
          const known = Array.isArray(data.conflicts) && data.conflicts.length > 0 ? data.conflicts : undefined;
          if (await explainClash(known)) {
            setCurrentStep(1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            setErrorMsg(data.error || "ห้องไม่ว่างในช่วงเวลาที่เลือก กรุณาเลือกเวลาอื่นหรือติดต่อผู้ดูแล");
          }
        } else {
          setErrorMsg(data.error || "เกิดข้อผิดพลาดในการส่งคำขอ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง");
        }
        setIsSubmitting(false);
        return;
      }

      // Success! Clear draft and redirect to success screen
      sessionStorage.setItem("last_booking_success", JSON.stringify(data.booking));
      resetFormData();
      router.push("/book/success");
    } catch (err) {
      console.error(err);
      setErrorMsg("ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 pb-12">
      <h1 className="sr-only">แบบฟอร์มขอจองห้องประชุม</h1>
      {/* Wizard Step Bar */}
      <div className="bg-white/88 backdrop-blur-2xl rounded-3xl border border-white/80 p-4 sm:p-6 shadow-[0_16px_48px_rgba(88,44,131,0.06)]">
        <div className="flex items-center justify-between overflow-x-auto pb-2 sm:pb-0 gap-1 sm:gap-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = currentStep === s.id;
            const isDone = currentStep > s.id;

            return (
              <div
                key={s.id}
                className={`flex items-center gap-2 shrink-0 px-2 sm:px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-colors ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white shadow-xs border border-white/20"
                    : isDone
                    ? "text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15"
                    : "text-[#595963] bg-transparent"
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${
                    isActive
                      ? "bg-white text-[#582c83] shadow-xs"
                      : isDone
                      ? "bg-[#582c83] text-white"
                      : "bg-[#e6e2ea] text-[#595963]"
                  }`}
                >
                  {s.id}
                </div>
                <span className="hidden lg:inline">{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div
          key={errorTick}
          role="alert"
          className="t-shake sticky top-[76px] z-30 bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-red-800 text-sm shadow-2xs"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMsg}</div>
        </div>
      )}

      {/* Booking clash: which slots are taken + free alternatives (times only, no personal data) */}
      {clash && currentStep === 1 && (
        <div role="alert" className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 text-amber-900 text-sm space-y-3">
          <div className="flex items-start gap-3 font-bold">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>ช่วงเวลานี้มีการจองแล้ว กรุณาเลือกวันหรือเวลาอื่น</span>
          </div>
          <ul className="list-disc pl-12 space-y-1">
            {clash.conflicts.slice(0, 3).map((c, i) => (
              <li key={i}>
                {formatRange(c.starts_at, c.ends_at)} ({statusLabel(c.status)})
              </li>
            ))}
          </ul>
          {clash.conflicts.length > 3 && <p className="pl-8">และอีก {clash.conflicts.length - 3} ช่วง</p>}
          {clash.conflicts.some((c) => c.status === "pending") && (
            <p className="pl-8 text-xs">ช่วงที่รออนุมัติอาจว่างหากรายการถูกยกเลิก</p>
          )}
          {(clash.slots.length > 0 || clash.otherRoomId) && (
            <div className="pl-8 space-y-2">
              <p className="font-bold">ตัวเลือกที่ว่าง (กดเพื่อเติมในฟอร์ม):</p>
              <div className="flex flex-wrap gap-2">
                {clash.slots.map((s) => {
                  // A slot spans the whole hold (same-day setup + event): move setup and event together
                  const lead = formData.setup_time
                    ? Math.max(0, toEpochSeconds(formData.booking_date, formData.start_time) - holdStartEpoch(formData.booking_date))
                    : 0;
                  return (
                    <button
                      key={s.starts_at}
                      type="button"
                      onClick={() => {
                        updateFormData({
                          ...(formData.setup_time ? { setup_time: toBangkokTime(s.starts_at) } : {}),
                          start_time: toBangkokTime(s.starts_at + lead),
                          end_time: toBangkokTime(s.ends_at),
                        });
                        setClash(null);
                      }}
                      className="inline-flex items-center px-4 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 font-bold text-xs touch-target transition-colors"
                    >
                      {toBangkokTime(s.starts_at + lead)} – {toBangkokTime(s.ends_at)} น.
                      {lead > 0 && ` (เตรียม ${toBangkokTime(s.starts_at)})`}
                    </button>
                  );
                })}
                {clash.otherRoomId && (
                  <button
                    type="button"
                    onClick={() => {
                      updateFormData({ room_id: clash.otherRoomId! });
                      setClash(null);
                    }}
                    className="inline-flex items-center px-4 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 font-bold text-xs touch-target transition-colors"
                  >
                    เวลาเดิมใน{getRoomName(clash.otherRoomId)}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Form Step Body */}
      <div className="bg-white/88 backdrop-blur-2xl rounded-3xl border border-white/80 p-6 sm:p-9 shadow-[0_16px_48px_rgba(88,44,131,0.06)] space-y-6">
        <div key={currentStep} className="t-step-enter space-y-6" data-dir={stepDir}>
        {/* ============================================================ */}
        {/* STEP 1: ข้อมูลกิจกรรม */}
        {/* ============================================================ */}
        {currentStep === 1 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-[#1e1e24] flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-500" />
                  หน้า 1: ข้อมูลกิจกรรมและวันเวลา
                </h2>
                <p className="text-xs sm:text-sm text-[#595963] mt-1 font-medium">
                  กรุณาระบุรายละเอียดกิจกรรม ข้อมูลผู้ประสานงาน และช่วงเวลาที่ต้องการจอง
                </p>
              </div>
            </div>

            {/* Active requester type summary banner */}
            <div className={`rounded-2xl border p-3.5 sm:p-4 flex items-start gap-2.5 ${
              isInternal
                ? "bg-[#f5f0fa] border-[#582c83]/25"
                : "bg-amber-50/70 border-amber-200"
            }`}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isInternal ? "bg-white text-[#582c83] border border-[#582c83]/20" : "bg-white text-amber-700 border border-amber-200"
              }`}>
                {isInternal ? <Building2 className="w-4 h-4" aria-hidden="true" /> : <Globe className="w-4 h-4" aria-hidden="true" />}
              </span>
              <div>
                <p className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  กำลังจองในสิทธิ์: {isInternal ? "หน่วยงานภายใน ม.สวนดุสิต" : "หน่วยงานภายนอก / บุคคลทั่วไป"}
                </p>
                <p className="text-xs text-[#595963] mt-0.5">
                  {isInternal
                    ? "สำหรับบุคลากรภายใน"
                    : "อบรมสัมมนา / จัดเลี้ยง"}
                </p>
              </div>
            </div>

            <CoordinatorContactCard variant="compact" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="bk-field-1" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  ชื่อกิจกรรม / หัวข้อการประชุม <span className="text-red-600">*</span>
                </label>
                <input id="bk-field-1"
                  type="text"
                  placeholder="เช่น อบรมการใช้งานระบบ AI"
                  value={formData.activity_name}
                  maxLength={200}
                  onChange={(e) => updateFormData({ activity_name: e.target.value })}
                  aria-required="true"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="bk-field-2" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  ชื่อโครงการ (ถ้ามี)
                </label>
                <input id="bk-field-2"
                  type="text"
                  placeholder="เช่น โครงการพัฒนาศักยภาพบุคลากร"
                  value={formData.project_name}
                  maxLength={200}
                  onChange={(e) => updateFormData({ project_name: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="bk-field-3" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  ชื่อหน่วยงาน/องค์กร <span className="text-red-600">*</span>
                </label>
                <input id="bk-field-3"
                  type="text"
                  maxLength={200}
                  placeholder={isInternal ? "เช่น ศูนย์การศึกษาลำปาง / คณะพยาบาลศาสตร์" : "เช่น สำนักงานสาธารณสุขจังหวัดลำปาง หรือ บริษัท ..."}
                  value={formData.organization_name}
                  onChange={(e) => updateFormData({ organization_name: e.target.value })}
                  aria-required="true"
                  className={INPUT_CLS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bk-field-4" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  ผู้ประสานงาน <span className="text-red-600">*</span>
                </label>
                <input id="bk-field-4"
                  type="text"
                  placeholder="ชื่อ - นามสกุล"
                  value={formData.coordinator_name}
                  maxLength={200}
                  onChange={(e) => updateFormData({ coordinator_name: e.target.value })}
                  aria-required="true"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bk-field-5" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  เบอร์โทรศัพท์ (10 หลัก) <span className="text-red-600">*</span>
                </label>
                <input id="bk-field-5"
                  type="tel"
                  maxLength={10}
                  placeholder="0812345678"
                  value={formData.coordinator_phone}
                  onChange={(e) => updateFormData({ coordinator_phone: e.target.value.replace(/\D/g, "") })}
                  aria-required="true"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bk-field-6" className="text-xs sm:text-sm font-bold text-[#1e1e24]">LINE ID (ถ้ามี)</label>
                <input id="bk-field-6"
                  type="text"
                  placeholder="LINE ID สำหรับการติดต่อ"
                  value={formData.coordinator_line_id}
                  maxLength={100}
                  onChange={(e) => updateFormData({ coordinator_line_id: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] focus:border-transparent text-sm touch-target shadow-2xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="coordinator-email" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  อีเมล <span className="text-red-600">*</span>
                </label>
                <input
                  id="coordinator-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={formData.coordinator_email}
                  onChange={(e) => updateFormData({ coordinator_email: e.target.value })}
                  aria-required="true"
                  className={INPUT_CLS}
                />
                <p className="text-xs text-[#595963]">
                  ใช้สำหรับรับอีเมลยืนยันรายละเอียดการจอง
                </p>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="online-platform" className="text-xs sm:text-sm font-bold text-[#1e1e24]">ลิงก์ประชุมออนไลน์ (ถ้ามี)</label>
                <select
                  id="online-platform"
                  value={formData.online_platform}
                  onChange={(e) => {
                    const v = e.target.value as "" | OnlineMeetingPlatform;
                    updateFormData(v ? { online_platform: v } : { online_platform: "", online_platform_other: "", online_url: "" });
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">ไม่มี</option>
                  <option value="zoom">Zoom</option>
                  <option value="teams">MS Teams</option>
                  <option value="meet">Google Meet</option>
                  <option value="other">อื่นๆ (โปรดระบุ)</option>
                </select>
                {formData.online_platform === "other" && (
                  <input
                    type="text"
                    placeholder="ระบุชื่อแพลตฟอร์ม เช่น Webex"
                    aria-label="ชื่อแพลตฟอร์มการประชุมออนไลน์"
                    value={formData.online_platform_other}
                    maxLength={MAX_ONLINE_PLATFORM_OTHER}
                    onChange={(e) => updateFormData({ online_platform_other: e.target.value })}
                    className={INPUT_CLS}
                  />
                )}
                {formData.online_platform && (
                  <input
                    type="url"
                    inputMode="url"
                    placeholder="https:// (จำเป็นต้องกรอก)"
                    aria-label="ลิงก์ประชุมออนไลน์"
                    aria-required
                    aria-invalid={!!onlineUrlErr}
                    aria-describedby={onlineUrlErr ? "online-url-error" : undefined}
                    value={formData.online_url}
                    maxLength={MAX_ONLINE_MEETING_URL}
                    onChange={(e) => updateFormData({ online_url: e.target.value })}
                    className={INPUT_CLS}
                  />
                )}
                {onlineUrlErr && <p id="online-url-error" role="alert" className="text-xs text-red-600">{onlineUrlErr}</p>}
                <p className="text-xs text-[#595963] text-pretty">
                  หากมีประชุมออนไลน์ (ทั้งแบบออนไลน์ล้วนและแบบผสม) กรุณาเลือกแพลตฟอร์มและวางลิงก์เพื่อส่งให้เจ้าหน้าที่ หากยังไม่มีให้เลือก &quot;ไม่มี&quot; ก่อน
                </p>
              </div>

              <div className="sm:col-span-2 pt-3 border-t border-[#e6e2ea] grid grid-cols-1 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    ลักษณะการประชุม <span className="text-red-600">*</span>
                  </label>
                  {isInternal ? (
                    <select
                      value="internal"
                      disabled
                      aria-label="ลักษณะการประชุม"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-[#f7f5fa] text-[#595963] text-sm touch-target font-medium cursor-not-allowed"
                    >
                      <option value="internal">ประชุมภายในองค์กร</option>
                    </select>
                  ) : (
                    <select
                      aria-label="ลักษณะการประชุม"
                      value={formData.meeting_type === "small_group" ? "seminar" : formData.meeting_type}
                      onChange={(e) => {
                        const nextType = e.target.value as MeetingType;
                        const nextPatch: Partial<BookingFormData> = { meeting_type: nextType };
                        if (!isMeetingTypeAllowedForRoom(formData.room_id, nextType)) {
                          nextPatch.room_id = "floor7";
                        }
                        updateFormData(nextPatch);
                      }}
                      aria-required="true"
                      className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target font-medium shadow-2xs"
                    >
                      <option value="seminar">อบรมสัมมนาทั่วไป</option>
                      <option value="wedding">จัดเลี้ยงและงานแต่งงาน (เฉพาะชั้น 7 / ชั้น 2)</option>
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label id="book-room-label" htmlFor="book-room-select" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    ห้องประชุมที่ต้องการจอง <span className="text-red-600">*</span>
                  </label>
                  <RoomSelect
                    id="book-room-select"
                    labelledBy="book-room-label"
                    sheetTitle="เลือกห้องประชุมที่ต้องการจอง"
                    rooms={allowedRooms}
                    value={formData.room_id}
                    onChange={(nextId) => {
                      const fl = getRoomFixedLayout(nextId);
                      updateFormData({ room_id: nextId, ...(fl ? { table_layout: fl } : {}) });
                    }}
                    showCapacity
                    required
                  />
                  {formData.meeting_type === "wedding" && (
                    <p className="text-xs font-semibold text-[#582c83]">
                      จัดเลี้ยงและงานแต่งงานรองรับเฉพาะห้องประชุมอาคารประถมศึกษา ชั้น 7 และอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2
                    </p>
                  )}
                </div>
              </div>

              {/* อัตราค่าบริการรายวันและเงินมัดจำ */}
              <div className="sm:col-span-2 p-4 rounded-2xl bg-gradient-to-br from-[#faf7fd] via-[#f5f0fa] to-white border border-[#582c83]/20 shadow-2xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6e2ea] pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#582c83] text-white">
                      อัตราค่าบริการ
                    </span>
                    <span className="text-xs font-semibold text-[#582c83]">
                      {roomName} • {roomFeeInfo?.categoryLabel}
                    </span>
                  </div>
                  <span className="text-xs text-[#595963] font-medium">
                    คำนวณตามช่วงเวลาที่เลือก ({rateTierLabel})
                  </span>
                </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <span className="text-xs text-[#595963] font-medium">
                        ค่าห้อง ({rateTierLabel}):
                      </span>
                      <p className="text-lg font-black text-[#1e1e24]">
                        {roomDailyFee.toLocaleString()} <span className="text-xs font-bold text-[#595963]">บาท/{isHalfDay ? "ครั้ง" : "วัน"}</span>
                      </p>
                      <p className="text-xs text-[#582c83] font-semibold">
                        ครึ่งวัน (≤ 4 ชม.) {roomHalfDayFee.toLocaleString()} บ. • เต็มวัน (&gt; 4 ชม.) {roomFullDayFee.toLocaleString()} บ.
                      </p>
                    </div>
                    <div className="space-y-0.5 sm:text-right">
                      <span className="text-xs text-amber-900 font-medium">เงินมัดจำการจองห้อง:</span>
                      <p className="text-lg font-black text-amber-800">
                        {roomDeposit.toLocaleString()} <span className="text-xs font-bold text-amber-800">บาท</span>
                      </p>
                      <p className="text-xs text-[#6b6b75] font-normal">*วางเงินมัดจำเพื่อยืนยันสิทธิ์การใช้งาน (คิดครั้งเดียว แม้จองหลายวัน)</p>
                    </div>
                  </div>
              </div>

              {/* Full width so organizers and speakers share the next row */}
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="bk-field-7" className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  จำนวนผู้เข้าร่วม (คน) <span className="text-red-600">*</span>
                </label>
                <input id="bk-field-7"
                  type="number"
                  min={1}
                  max={maxCapacity}
                  value={formData.attendees_count || ""}
                  placeholder="เช่น 50"
                  onChange={(e) => changeCounts({ attendees_count: Number(e.target.value) })}
                  aria-required="true"
                  aria-describedby="attendees-hint"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target shadow-2xs"
                />
                <p id="attendees-hint" className="text-xs text-[#595963]">ไม่รวมผู้จัดงาน เจ้าหน้าที่ และวิทยากร</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="staff-count" className="text-xs sm:text-sm font-bold text-[#1e1e24]">ผู้จัดงาน/เจ้าหน้าที่ ไม่รวมวิทยากร (คน)</label>
                <input
                  id="staff-count"
                  type="number"
                  min={0}
                  value={otherStaff || ""}
                  placeholder="เช่น 5"
                  onChange={(e) => changeCounts({ staff_count: Number(e.target.value) + speakers })}
                  aria-describedby="staff-hint"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target shadow-2xs"
                />
                <p id="staff-hint" className="text-xs text-[#595963]">ผู้ดูแลงาน ทีมงาน และเจ้าหน้าที่</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="speaker-count" className="text-xs sm:text-sm font-bold text-[#1e1e24]">จำนวนวิทยากร (คน)</label>
                <input
                  id="speaker-count"
                  type="number"
                  min={0}
                  max={1000}
                  value={formData.speaker_count || ""}
                  placeholder="ไม่มีให้เว้นว่าง"
                  onChange={(e) => {
                    const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    changeCounts({ speaker_count: n, staff_count: otherStaff + n });
                  }}
                  aria-describedby="speaker-hint"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target shadow-2xs"
                />
                <p id="speaker-hint" className="text-xs text-[#595963]">กรอกแยกจากผู้จัดงาน</p>
              </div>

              {seatedPeople > 0 && (
                <p role="status" className="sm:col-span-2 rounded-xl bg-[#f5f0fa] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#582c83]">
                  {peopleBreakdown({ attendees_count: seatedPeople, staff_count: Number(formData.staff_count) || 0, extra_details: JSON.stringify({ speaker_count: speakers }) })} = รวม {totalPeople.toLocaleString()} คน (สูงสุด {maxCapacity.toLocaleString()})
                </p>
              )}

              <div className="space-y-1.5">
                <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                  วันที่ต้องการจอง <span className="text-red-600">*</span>
                </label>
                <ThaiDatePicker
                  value={formData.booking_date}
                  onChange={(dateStr) => {
                    // Keep the end date inside [start, start + MAX_BOOKING_DAYS - 1]
                    const lastAllowed = addDaysToDateStr(dateStr, MAX_BOOKING_DAYS - 1);
                    updateFormData({
                      booking_date: dateStr,
                      ...(formData.end_date < dateStr
                        ? { end_date: dateStr }
                        : formData.end_date > lastAllowed
                        ? { end_date: lastAllowed }
                        : {}),
                    });
                  }}
                />
              </div>

              {formData.multi_day && (
                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    ถึงวันที่ <span className="text-red-600">*</span>
                  </label>
                  <ThaiDatePicker
                    value={formData.end_date}
                    minDate={formData.booking_date}
                    maxDate={addDaysToDateStr(formData.booking_date, MAX_BOOKING_DAYS - 1)}
                    onChange={(dateStr) => updateFormData({ end_date: dateStr })}
                  />
                </div>
              )}

              {/* Multi-day switch sits under BOTH date fields because it controls the pair */}
              <div className="sm:col-span-2 space-y-2">
                <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#1e1e24] cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={formData.multi_day}
                    onChange={(e) => updateFormData({ multi_day: e.target.checked, end_date: formData.booking_date })}
                    className="w-5 h-5 accent-[#582c83]"
                  />
                  จองหลายวันต่อเนื่อง (ใช้เวลาเดิมทุกวัน)
                </label>

                {formData.multi_day && (bookingDays < 1 || bookingDays > MAX_BOOKING_DAYS) && (
                  <p className="text-xs font-semibold text-red-600">
                    {bookingDays < 1 ? "วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น" : `จองต่อเนื่องได้ไม่เกิน ${MAX_BOOKING_DAYS} วัน`}
                  </p>
                )}

                {formData.multi_day && bookingDays >= 1 && bookingDays <= MAX_BOOKING_DAYS && (
                  <div className="rounded-2xl border border-[#582c83]/25 bg-[#f5f0fa] px-4 py-3 space-y-1.5">
                    <p className="text-sm font-black text-[#582c83]">
                      จอง {bookingDays} วันต่อเนื่อง ({isHalfDay ? "ครึ่งวัน" : "เต็มวัน"})
                    </p>
                    {roomDailyFee > 0 ? (
                      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-xs sm:text-sm text-[#1e1e24]">
                        <dt>ค่าห้อง ({roomDailyFee.toLocaleString()} × {bookingDays} วัน)</dt>
                        <dd className="text-right font-bold">{(roomDailyFee * bookingDays).toLocaleString()} บาท</dd>
                        <dt>เงินมัดจำ (คิดครั้งเดียว)</dt>
                        <dd className="text-right font-bold text-amber-800">{roomDeposit.toLocaleString()} บาท</dd>
                      </dl>
                    ) : (
                      <p className="text-xs sm:text-sm text-[#1e1e24]">ไม่มีค่าห้องและเงินมัดจำ</p>
                    )}
                  </div>
                )}
              </div>

              <div className="relative grid grid-cols-2 gap-3 sm:col-span-2">
                <div className="col-span-2 flex flex-wrap items-center gap-2" role="group" aria-labelledby="time-presets-label">
                  <span id="time-presets-label" className="text-xs sm:text-sm font-bold text-[#1e1e24]">เลือกช่วงเวลาด่วน:</span>
                  {TIME_PRESETS.map((p) => {
                    const selected = formData.start_time === p.start && formData.end_time === p.end;
                    const sameDaySetupClash = !!formData.setup_time && formData.setup_days_before === 0 && formData.setup_time >= p.start;
                    const from = formData.setup_time ? holdStartEpoch(formData.booking_date) : slotEpoch(p.start);
                    const ok = !sameDaySetupClash && !busyBetween(from, slotEpoch(p.end));
                    return (
                      <button
                        key={p.label}
                        type="button"
                        disabled={!ok && !selected}
                        aria-pressed={selected}
                        onClick={() => {
                          setCustomTime(false);
                          updateFormData({ start_time: p.start, end_time: p.end });
                        }}
                        className={`min-h-[44px] px-3 rounded-lg border text-sm font-semibold ${
                          selected
                            ? "bg-[#582c83] text-white border-[#582c83]"
                            : ok
                              ? "bg-white text-[#1e1e24] border-[#8c8c96] hover:border-[#582c83]"
                              : "bg-[#f4f4f5] text-[#6b6b76] border-[#e6e2ea] cursor-not-allowed"
                        }`}
                      >
                        {p.label} ({p.start} - {p.end})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={showCustomTime}
                    onClick={() => setCustomTime(true)}
                    className={`min-h-[44px] px-3 rounded-lg border text-sm font-semibold ${
                      showCustomTime && !presetMatch
                        ? "bg-[#582c83] text-white border-[#582c83]"
                        : "bg-white text-[#1e1e24] border-[#8c8c96] hover:border-[#582c83]"
                    }`}
                  >
                    กำหนดเอง
                  </button>
                </div>
                {showCustomTime && (<>
                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    เวลาเริ่มต้น <span className="text-red-600">*</span>
                  </label>
                  <TimeInput
                    value={formData.start_time}
                    onChange={(t) => updateFormData({ start_time: t })}
                    ariaLabel="เวลาเริ่มต้น (เช่น 09:15)"
                    invalid={!!startErr}
                    errorId="start-time-error"
                  />
                  {startErr && <p id="start-time-error" role="alert" className="text-xs text-red-600">{startErr}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    เวลาสิ้นสุด <span className="text-red-600">*</span>
                  </label>
                  <TimeInput
                    value={formData.end_time}
                    onChange={(t) => updateFormData({ end_time: t })}
                    ariaLabel="เวลาสิ้นสุด (เช่น 11:45)"
                    invalid={!!endErr}
                    errorId="end-time-error"
                  />
                  {endErr && <p id="end-time-error" role="alert" className="text-xs text-red-600">{endErr}</p>}
                </div>
                </>)}
                <p className="col-span-2 text-xs text-[#582c83] font-semibold">
                  เปิดให้บริการทุกวัน 08:30 – 16:30 น. • คิดค่าห้อง: <span className="underline">{rateTierLabel}</span> (พิมพ์เวลา เช่น 09:15 หรือ 14:30)
                </p>
                {liveClash && (
                  <p className="col-span-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-semibold" role="alert">
                    ช่วงเวลานี้มีการจองแล้ว ({toBangkokTime(liveClash.starts_at)} – {toBangkokTime(liveClash.ends_at)} น.) กรุณาเลือกเวลาอื่น
                  </p>
                )}
                {isOvertime && (
                  <p className="col-span-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-semibold">
                    ⚠️ เวลาที่เลือกอยู่นอกเวลาทำการปกติ (08:30 – 16:30 น.) เจ้าหน้าที่อาจติดต่อกลับ
                  </p>
                )}
                <div className="col-span-2 space-y-1.5">
                  <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">เวลาเข้าจัดเตรียม/ซ้อม (ถ้ามี)</label>
                  <select
                    value={setupSelectValue}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "none") {
                        setSetupCustom(false);
                        updateFormData({ setup_time: "", setup_days_before: 0 });
                      } else if (v === "custom") {
                        setSetupCustom(true);
                      } else {
                        const [d, t] = v.split("|");
                        setSetupCustom(false);
                        updateFormData({ setup_days_before: Number(d), setup_time: t });
                      }
                    }}
                    className={TIME_FIELD_CLS}
                    aria-label="เวลาเข้าจัดเตรียม/ซ้อม"
                  >
                    <option value="none">ไม่ต้องการ</option>
                    {setupGroups.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.options.map((o) => (
                          <option key={o.value} value={o.value} disabled={!o.ok && o.value !== setupCurrent}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="custom">กำหนดเอง…</option>
                  </select>
                  {showSetupCustom && (
                    <>
                      <select
                        value={formData.setup_days_before}
                        onChange={(e) => updateFormData({ setup_days_before: Number(e.target.value) })}
                        className={TIME_FIELD_CLS}
                        aria-label="วันที่เข้าจัดเตรียม/ซ้อม"
                      >
                        {setupDayOptions.map((n) => (
                          <option key={n} value={n}>
                            {n === 0 ? "วันจัดงาน" : `${n} วันก่อนวันจัดงาน`}
                            {formData.booking_date ? ` (${formatThaiDateString(addDaysToDateStr(formData.booking_date, -n))})` : ""}
                          </option>
                        ))}
                      </select>
                      <TimeInput
                        value={formData.setup_time}
                        onChange={(t) => updateFormData({ setup_time: t })}
                        ariaLabel="เวลาเข้าจัดเตรียม/ซ้อม (เช่น 07:30)"
                        placeholder="เช่น 07:30"
                        allowEmpty
                        invalid={!!setupErr}
                        errorId="setup-time-error"
                      />
                    </>
                  )}
                  {setupErr && <p id="setup-time-error" role="alert" className="text-xs text-red-600">{setupErr}</p>}
                  <p className="text-xs text-[#595963] text-pretty">
                    {formData.setup_days_before === 0
                      ? `วันจัดงานเข้าได้ก่อน ${formData.start_time} น. เท่านั้น (เวลาหลังจากนั้นให้เลือกวันก่อนวันจัดงาน)`
                      : "เข้าได้ตลอดวันของวันที่เลือก"}{" "}
                    ห้องถูกกันไว้ตั้งแต่เวลานี้ ไม่คิดค่าบริการเพิ่ม
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 2: สถานที่และรูปแบบโต๊ะ */}
        {/* ============================================================ */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1e1e24]">หน้า 2: รูปแบบการจัดโต๊ะและที่นั่งพิเศษ</h2>
              <p className="text-xs sm:text-sm text-[#595963] mt-1 font-medium">
                เลือกรูปแบบการจัดเก้าอี้และโต๊ะสำหรับ {roomName} (ความจุสูงสุด {maxCapacity} คน)
              </p>
            </div>

            <div className="space-y-3">
              <label className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                รูปแบบโต๊ะและเก้าอี้ <span className="text-red-600">*</span>
              </label>
              {fixedLayout && (<p className="text-xs font-medium text-[#582c83]">ห้องนี้จัดได้เฉพาะรูปแบบ Boardroom (โต๊ะประชุมยาว/วงรี) เท่านั้น</p>)}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {TABLE_LAYOUT_CATALOG.filter((item) => !fixedLayout || item.id === fixedLayout).map((item) => {
                  const cap = getLayoutCapacity(formData.room_id, item.id);
                  const overCap = cap !== undefined && totalPeople > cap;
                  const selected = formData.table_layout === item.id;
                  return (
                    <label
                      key={item.id}
                      className={`flex flex-col p-3.5 rounded-2xl border cursor-pointer transition-colors min-h-[44px] ${
                        selected
                          ? "border-[#582c83] bg-[#f5f0fa] ring-2 ring-[#582c83] shadow-xs"
                          : overCap
                            ? "border-amber-200 bg-amber-50/40 hover:bg-amber-50/70"
                            : "border-[#e6e2ea] bg-white hover:bg-[#faf7fd]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-sm text-[#1e1e24]">{item.name}</span>
                        <input
                          type="radio"
                          name="table_layout"
                          value={item.id}
                          checked={selected}
                          onChange={() => updateFormData({ table_layout: item.id as TableLayout })}
                          className="mt-0.5 shrink-0 text-[#582c83] focus:ring-[#582c83]"
                        />
                      </div>
                      {cap !== undefined && (
                        <div className="mt-1.5">
                          <span
                            className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                              overCap
                                ? "bg-amber-100 text-amber-900 border-amber-300"
                                : "bg-[#f5f0fa] text-[#582c83] border-[#582c83]/15"
                            }`}
                          >
                            รองรับสูงสุด {cap} คน
                          </span>
                        </div>
                      )}
                      <p className="text-xs text-[#595963] mt-1.5 leading-relaxed">{item.desc}</p>
                      {layoutImages[item.id] && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setPreviewLayout({
                              name: item.name,
                              desc: item.desc,
                              url: layoutImages[item.id]!.file_url,
                            });
                          }}
                          className="mt-3 relative w-full h-28 rounded-xl overflow-hidden border border-[#e6e2ea] bg-[#faf7fd] group cursor-zoom-in block text-left"
                          aria-label={`ดูภาพตัวอย่าง ${item.name} ขนาดใหญ่`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={layoutImages[item.id]!.file_url}
                            alt={`ตัวอย่างการจัดโต๊ะ ${item.name}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/65 text-white text-[11px] font-bold inline-flex items-center gap-1">
                            <ZoomIn className="w-3 h-3" aria-hidden="true" />
                            <span>คลิกเพื่อขยาย</span>
                          </span>
                        </button>
                      )}
                      {overCap && (
                        <p className="text-xs font-medium text-amber-800 mt-2 flex items-start gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>ผู้เข้าร่วม {seatedPeople} คน เกินความจุผังนี้ (ยังเลือกจองได้)</span>
                        </p>
                      )}
                    </label>
                  );
                })}
              </div>
              {(() => {
                const selectedCap = getLayoutCapacity(formData.room_id, formData.table_layout);
                if (selectedCap === undefined || totalPeople <= selectedCap) return null;
                return (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      หมายเหตุ: จำนวนคนรวม ({totalPeople} คน) เกินความจุแนะนำของผังที่เลือก ({selectedCap} คน) สามารถดำเนินการจองต่อได้ หรือเลือกผังที่รองรับได้มากกว่า
                    </span>
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#e6e2ea]">
              <div className="space-y-1.5">
                <label htmlFor="bk-field-8" className="text-xs sm:text-sm font-bold text-[#1e1e24]">จำนวนที่นั่ง VVIP</label>
                <input id="bk-field-8"
                  type="number"
                  min={0}
                  value={formData.vvip_seats}
                  onChange={(e) => updateFormData({ vvip_seats: Number(e.target.value) })}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target shadow-2xs"
                />
                <p className="text-xs text-[#595963]">แถวหน้าสุดสำหรับแขกคนสำคัญระดับประธาน</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bk-field-9" className="text-xs sm:text-sm font-bold text-[#1e1e24]">จำนวนที่นั่ง VIP</label>
                <input id="bk-field-9"
                  type="number"
                  min={0}
                  value={formData.vip_seats}
                  onChange={(e) => updateFormData({ vip_seats: Number(e.target.value) })}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm touch-target shadow-2xs"
                />
                <p className="text-xs text-[#595963]">แถวถัดมาสำหรับผู้บริหารหรือวิทยากร</p>
              </div>
            </div>

            {/* Equipment and Extra Notes */}
            <div className="pt-5 border-t border-[#e6e2ea] space-y-4">
              <div>
                <label className="text-xs sm:text-sm font-bold text-[#1e1e24] block">
                  อุปกรณ์และสิ่งอำนวยความสะดวกที่ต้องการใช้งาน
                </label>
                <p className="text-xs text-[#595963] mt-0.5">
                  เลือกอุปกรณ์พื้นฐานที่ต้องการให้เจ้าหน้าที่จัดเตรียมไว้ล่วงหน้า (เลือกได้มากกว่า 1 รายการ)
                </p>
              </div>

              {/* Equipment Grid: 2 Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {EQUIPMENT_OPTIONS.map((item) => {
                  const isChecked = (formData.equipment_items || []).some(
                    (x) => x === item.id || x === item.label || x === item.name || x.startsWith(item.name)
                  );
                  const toggleItem = (checked: boolean) => {
                    const current = formData.equipment_items || [];
                    const cleaned = current.filter(
                      (x) =>
                        x !== item.id &&
                        x !== item.label &&
                        x !== item.name &&
                        !x.startsWith(item.name) &&
                        EQUIPMENT_OPTIONS.some(
                          (o) => o.id === x || o.label === x || o.name === x || x.startsWith(o.name)
                        )
                    );
                    const updated = checked ? [...cleaned, item.id] : cleaned;
                    updateFormData({ equipment_items: updated });
                  };

                  return (
                    <label
                      key={item.id}
                      className={`flex items-center gap-2.5 p-3.5 rounded-xl border cursor-pointer transition-colors touch-target ${
                        isChecked
                          ? "border-[#582c83] bg-[#f5f0fa] text-[#582c83] font-semibold"
                          : "border-[#e6e2ea] bg-white text-[#1e1e24] hover:bg-[#faf7fd]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => toggleItem(e.target.checked)}
                        className="w-5 h-5 rounded accent-[#582c83] focus:ring-[#582c83] border-[#e6e2ea] shrink-0"
                      />
                      <span className="text-sm">{item.label}</span>
                    </label>
                  );
                })}
              </div>

              {/* Separate Wi-Fi Account Count Section */}
              {(() => {
                const displayWifiValue = formData.equipment_quantities?.wifi ?? "";
                const isWifiOverPeople = totalPeople > 0 && effectiveWifiAccounts > totalPeople;
                return (
                  <div className="p-4 rounded-2xl border border-[#d8c7eb] bg-[#faf7fd] space-y-2.5">
                    <div className="space-y-0.5">
                      <label htmlFor="wifi-account-count" className="block text-xs sm:text-sm font-bold text-[#1e1e24]">
                        Wi-Fi อินเทอร์เน็ต (จำนวนบัญชี/รหัสที่ต้องการ)
                      </label>
                      <p className="text-xs text-[#595963]">กรอกเฉพาะเมื่อต้องการใช้ Wi-Fi (เว้นว่างหรือ 0 = ไม่ใช้)</p>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          id="wifi-account-count"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          placeholder="0 (ไม่ต้องการ Wi-Fi)"
                          value={displayWifiValue}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const nextQuantities = { ...(formData.equipment_quantities || {}) };
                            if (raw === "") {
                              delete nextQuantities.wifi;
                              updateFormData({
                                equipment_quantities: nextQuantities,
                              });
                              return;
                            }
                            const parsed = parseInt(raw, 10);
                            if (!isNaN(parsed) && parsed >= 0) {
                              nextQuantities.wifi = parsed;
                              updateFormData({
                                equipment_quantities: nextQuantities,
                              });
                            }
                          }}
                          className="w-full sm:w-44 min-h-[44px] px-4 py-2.5 rounded-xl border border-[#d8c7eb] bg-white text-[#1e1e24] font-semibold placeholder:font-normal placeholder:text-[#6b6b75] focus:outline-none focus:ring-2 focus:ring-[#582c83] text-sm shadow-2xs"
                        />
                        <span className="text-xs sm:text-sm font-semibold text-[#595963] shrink-0">บัญชี</span>
                      </div>

                    </div>

                    {isWifiOverPeople && (
                      <div
                        role="status"
                        className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium"
                      >
                        จำนวนบัญชีที่ขอ ({effectiveWifiAccounts} บัญชี) มากกว่าจำนวนผู้เข้าร่วมและเจ้าหน้าที่รวม ({totalPeople} คน) — กรุณาตรวจสอบอีกครั้ง (หาก 1 คนใช้หลายอุปกรณ์ สามารถดำเนินการต่อได้)
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 3: อาหารกลางวัน */}
        {/* ============================================================ */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1e1e24]">หน้า 3: อาหารกลางวัน</h2>
              <p className="text-xs sm:text-sm text-[#595963] mt-1 font-medium">
                เลือก &ldquo;ไม่ประสงค์&rdquo; หรือ &ldquo;ประสงค์&rdquo; (ราคาทั้งหมดรวม VAT แล้ว เลือกได้ 1 ประเภทต่อวัน)
              </p>
              {perDayNote && <p className="text-xs sm:text-sm text-[#582c83] mt-1 font-bold">{perDayNote}</p>}
            </div>

            {dayMenuControls}

            {/* Toggle */}
            <div className="flex gap-4">
              <label className={`flex-1 p-4 rounded-2xl border cursor-pointer text-center font-bold text-sm touch-target flex items-center justify-center gap-2 transition-colors ${
                !menu.wants_lunch
                  ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white border-transparent shadow-xs"
                  : "bg-white text-[#1e1e24] border-[#e6e2ea] hover:bg-[#faf7fd]"
              }`}>
                <input
                  type="radio"
                  name="wants_lunch"
                  checked={!menu.wants_lunch}
                  onChange={() => patchMenu({ wants_lunch: false })}
                  className="sr-only"
                />
                ไม่ประสงค์อาหารกลางวัน
              </label>

              <label className={`flex-1 p-4 rounded-2xl border cursor-pointer text-center font-bold text-sm touch-target flex items-center justify-center gap-2 transition-colors ${
                menu.wants_lunch
                  ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white border-transparent shadow-xs"
                  : "bg-white text-[#1e1e24] border-[#e6e2ea] hover:bg-[#faf7fd]"
              }`}>
                <input
                  type="radio"
                  name="wants_lunch"
                  checked={menu.wants_lunch}
                  onChange={() => patchMenu({ wants_lunch: true })}
                  className="sr-only"
                />
                ประสงค์อาหารกลางวัน
              </label>
            </div>

            {menu.wants_lunch && (() => {
              const headcount = audienceCount(lunchAudience);
              const totalPeople = headcount; // people this lunch is for
              const selectedLunchCode =
                LUNCH_ITEM_CODES.find((c) => (menu.lunch_items[c] || 0) > 0) ??
                LUNCH_ITEM_CODES.find((c) => Object.prototype.hasOwnProperty.call(menu.lunch_items, c)) ??
                null;
              const lunchCovered = LUNCH_ITEM_CODES.reduce(
                (sum, code) => sum + lunchHeadcountForItem(code, menu.lunch_items[code] || 0),
                0
              );
              const dietBreakdown = calculateLunchDietBreakdown(lunchCovered, {
                halal: formData.diet_halal,
                vegetarian: formData.diet_vegetarian,
                jay: formData.diet_jay,
                allergy: formData.diet_allergy,
              });
              const defaultLunchQty = (code: string) => {
                if (code === "chinese_table") return Math.max(1, Math.ceil(totalPeople / 8));
                if (code === "food_booth") return Math.max(1, Math.ceil(totalPeople / 50));
                return Math.max(1, totalPeople);
              };

              return (
              <div className="space-y-4 pt-4 border-t border-[#e6e2ea]">
                <div>
                  <p className="text-xs font-bold text-[#582c83]">
                    เลือกประเภทอาหารกลางวัน (เลือกได้ 1 ประเภทต่อวัน เพื่อป้องกันการสั่งซ้ำซ้อน)
                  </p>
                </div>
                {audiencePicker("lunch", lunchAudience)}

                <div role="radiogroup" aria-label="ประเภทอาหารกลางวัน" className="grid grid-cols-1 gap-3">
                  {LUNCH_ITEM_CODES.map((code) => {
                    const item = foodCatalog[code] ?? FOOD_CATALOG[code];
                    const isSelected = selectedLunchCode === code;
                    const currentQty = menu.lunch_items[code] || 0;

                    return (
                      <div
                        key={code}
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={0}
                        onClick={() => {
                          if (!isSelected) {
                            patchMenu({ lunch_items: { [code]: defaultLunchQty(code) } });
                          }
                        }}
                        onKeyDown={(e) => {
                          if ((e.key === "Enter" || e.key === " ") && !isSelected) {
                            e.preventDefault();
                            patchMenu({ lunch_items: { [code]: defaultLunchQty(code) } });
                          }
                        }}
                        className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors cursor-pointer touch-target ${
                          isSelected
                            ? "border-2 border-[#582c83] bg-[#f5f0fa]/70 ring-2 ring-[#582c83]/15 shadow-2xs"
                            : "border-[#e6e2ea] bg-white hover:border-[#582c83]/40 hover:bg-[#faf7fd]"
                        }`}
                      >
                        <div className="flex items-start gap-3 flex-1">
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected ? "border-[#582c83]" : "border-[#8c8c96]"
                            }`}
                          >
                            {isSelected && <span className="w-2 h-2 rounded-full bg-[#582c83]" />}
                          </span>
                          <div className="flex-1">
                            <span className="font-bold text-sm text-[#1e1e24]">{item.name}</span>
                            <div className="text-xs text-[#595963] mt-1">
                              ราคา: <strong className="text-[#582c83] font-bold">{item.unitPrice.toLocaleString()} บาท</strong> / {item.unit}
                            </div>
                          </div>
                        </div>

                        {isSelected && (
                          <div
                            className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <label htmlFor={`lunch-qty-${code}`} className="text-xs font-medium text-[#595963]">
                              จำนวน ({item.unit}):
                            </label>
                            <input
                              id={`lunch-qty-${code}`}
                              type="number"
                              min={0}
                              value={currentQty}
                              onChange={(e) => {
                                const val = Math.min(2000, Math.max(0, Math.floor(Number(e.target.value) || 0))); // server limit
                                patchMenu({ lunch_items: { [code]: val } });
                              }}
                              className="w-24 px-3 py-1.5 rounded-xl border border-[#582c83]/40 bg-white text-[#1e1e24] text-sm text-center touch-target focus:outline-none focus:ring-2 focus:ring-[#582c83] font-bold shadow-2xs"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {lunchCovered > 0 && lunchCovered < totalPeople && (
                  <div role="alert" className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-medium text-amber-900">
                    อาหารที่เลือกรองรับได้ประมาณ {lunchCovered.toLocaleString()} คน แต่มีผู้เข้าร่วมและเจ้าหน้าที่ {totalPeople.toLocaleString()} คน — หากต้องการให้ครบทุกคนกรุณาปรับจำนวน (หรือกดถัดไปได้หากตั้งใจสั่งไม่ครบ)
                  </div>
                )}

                {/* อาหารพิเศษ / แพ้อาหาร (ใช้เหมือนกันทุกวัน) */}
                <div className="space-y-3 p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf7fd]">
                  <p className="text-xs sm:text-sm font-bold text-[#1e1e24]">
                    อาหารพิเศษ / แพ้อาหาร (ถ้ามี){bookingDays > 1 ? " — ใช้เหมือนกันทุกวัน" : ""}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {([
                      ["diet_halal", "ฮาลาล"],
                      ["diet_vegetarian", "มังสวิรัติ"],
                      ["diet_jay", "เจ"],
                      ["diet_allergy", "แพ้อาหาร"],
                    ] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <label htmlFor={`diet-${key}`} className="text-xs text-[#595963]">{label} (คน)</label>
                        <input
                          id={`diet-${key}`}
                          type="number"
                          min={0}
                          value={formData[key]}
                          onChange={(e) => updateFormData({ [key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                          className={`${INPUT_CLS} text-center font-bold`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="diet-allergy-note" className="text-xs text-[#595963]">รายละเอียดการแพ้อาหาร/ข้อจำกัดอื่น ๆ</label>
                    <input
                      id="diet-allergy-note"
                      type="text"
                      maxLength={500}
                      placeholder="เช่น แพ้กุ้ง 2 คน, ไม่ทานเนื้อวัว 3 คน"
                      value={formData.diet_allergy_note}
                      onChange={(e) => updateFormData({ diet_allergy_note: e.target.value })}
                      className={INPUT_CLS}
                    />
                  </div>

                  {lunchCovered > 0 && dietTotal > 0 && !dietBreakdown.exceeds && (
                    <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/80 space-y-1">
                      <p className="text-xs sm:text-sm font-bold text-emerald-900">
                        สรุปยอดจัดเตรียมอาหาร: อาหารปกติ {dietBreakdown.normalCount.toLocaleString()} คน + อาหารพิเศษ/แพ้อาหาร {dietBreakdown.totalSpecial.toLocaleString()} คน = รวม {dietBreakdown.totalHeadcount.toLocaleString()} คน
                      </p>
                      <p className="text-xs text-emerald-800/90">
                        ระบบหักลบจากยอดอาหารที่สั่งให้อัตโนมัติ (คิดราคาตามยอดรวม {dietBreakdown.totalHeadcount.toLocaleString()} คนเท่าเดิม)
                      </p>
                    </div>
                  )}

                  {dietBreakdown.exceeds && (
                    <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700">
                      จำนวนอาหารพิเศษและแพ้อาหารรวม ({dietTotal.toLocaleString()} คน) มากกว่าจำนวนอาหารกลางวันที่สั่ง ({lunchCovered.toLocaleString()} คน) กรุณาปรับลดจำนวนหรือเพิ่มจำนวนอาหารหลัก
                    </p>
                  )}

                  {lunchCovered === 0 && dietTotal > totalPeople && (
                    <p role="alert" className="text-xs font-medium text-amber-900">
                      จำนวนอาหารพิเศษรวม {dietTotal} คน มากกว่าจำนวนผู้เข้าร่วมและเจ้าหน้าที่ กรุณาตรวจสอบอีกครั้ง
                    </p>
                  )}
                </div>
              </div>
              );
            })()}
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 4: อาหารว่างและเครื่องดื่ม */}
        {/* ============================================================ */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1e1e24]">หน้า 4: อาหารว่างและเครื่องดื่ม</h2>
              <p className="text-xs sm:text-sm text-[#595963] mt-1 font-medium">
                เลือก &ldquo;ไม่ประสงค์&rdquo; หรือ &ldquo;ประสงค์&rdquo; (ชุดอาหารว่างเลือกได้ 1 แบบต่อวัน และสามารถสั่งเครื่องดื่มเสริมคู่กันได้)
              </p>
              {perDayNote && <p className="text-xs sm:text-sm text-[#582c83] mt-1 font-bold">{perDayNote}</p>}
            </div>

            {dayMenuControls}

            {/* University policy disclaimer note */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 leading-relaxed font-medium">
              ⚠️ หมายเหตุ: &ldquo;มหาวิทยาลัยไม่อนุญาตให้นำอาหารและเครื่องดื่มจากภายนอกเข้ามารับประทานในหอประชุมโดยไม่ได้รับอนุญาต ทั้งสำหรับมหาวิทยาลัยและหน่วยงานภายนอก&rdquo;
            </div>

            {/* Toggle */}
            <div className="flex gap-4">
              <label className={`flex-1 p-4 rounded-2xl border cursor-pointer text-center font-bold text-sm touch-target flex items-center justify-center gap-2 transition-colors ${
                !menu.wants_snacks
                  ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white border-transparent shadow-xs"
                  : "bg-white text-[#1e1e24] border-[#e6e2ea] hover:bg-[#faf7fd]"
              }`}>
                <input
                  type="radio"
                  name="wants_snacks"
                  checked={!menu.wants_snacks}
                  onChange={() => patchMenu({ wants_snacks: false })}
                  className="sr-only"
                />
                ไม่ประสงค์อาหารว่าง
              </label>

              <label className={`flex-1 p-4 rounded-2xl border cursor-pointer text-center font-bold text-sm touch-target flex items-center justify-center gap-2 transition-colors ${
                menu.wants_snacks
                  ? "bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] text-white border-transparent shadow-xs"
                  : "bg-white text-[#1e1e24] border-[#e6e2ea] hover:bg-[#faf7fd]"
              }`}>
                <input
                  type="radio"
                  name="wants_snacks"
                  checked={menu.wants_snacks}
                  onChange={() => patchMenu({ wants_snacks: true })}
                  className="sr-only"
                />
                ประสงค์อาหารว่างและเครื่องดื่ม
              </label>
            </div>

            {menu.wants_snacks && (() => {
              const totalPeople = audienceCount(snackAudience); // people these snacks are for
              const selectedSnackSetCode =
                SNACK_SET_CODES.find((c) => (menu.snack_items[c] || 0) > 0) ??
                SNACK_SET_CODES.find((c) => Object.prototype.hasOwnProperty.call(menu.snack_items, c)) ??
                null;

              const selectSnackSet = (code: string | null) => {
                const nextDrinksOnly: Record<string, number> = {};
                for (const dCode of SNACK_DRINK_CODES) {
                  if ((menu.snack_items[dCode] || 0) > 0) {
                    nextDrinksOnly[dCode] = menu.snack_items[dCode];
                  }
                }
                if (code) {
                  const defaultQty = code === "afternoon_tea" ? 1 : Math.max(1, totalPeople);
                  nextDrinksOnly[code] = defaultQty;
                }
                patchMenu({ snack_items: nextDrinksOnly });
              };

              return (
              <div className="space-y-5 pt-4 border-t border-[#e6e2ea]">
                {audiencePicker("snack", snackAudience)}

                {/* Group 1: Snack Set (mutually exclusive) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-bold text-[#582c83]">
                      หมวด 1: ชุดอาหารว่าง / เบรก (เลือกได้ 1 แบบต่อวัน)
                    </p>
                    {selectedSnackSetCode && (
                      <button
                        type="button"
                        onClick={() => selectSnackSet(null)}
                        className="text-xs font-bold text-[#595963] hover:text-[#582c83] underline px-2 py-1 min-h-[44px] inline-flex items-center cursor-pointer"
                      >
                        ไม่รับชุดอาหารว่าง (สั่งเฉพาะเครื่องดื่ม)
                      </button>
                    )}
                  </div>

                  <div role="radiogroup" aria-label="ชุดอาหารว่าง" className="grid grid-cols-1 gap-3">
                    {SNACK_SET_CODES.map((code) => {
                      const item = foodCatalog[code] ?? FOOD_CATALOG[code];
                      const isSelected = selectedSnackSetCode === code;
                      const currentQty = menu.snack_items[code] || 0;

                      return (
                        <div
                          key={code}
                          role="radio"
                          aria-checked={isSelected}
                          tabIndex={0}
                          onClick={() => {
                            if (!isSelected) selectSnackSet(code);
                          }}
                          onKeyDown={(e) => {
                            if ((e.key === "Enter" || e.key === " ") && !isSelected) {
                              e.preventDefault();
                              selectSnackSet(code);
                            }
                          }}
                          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors cursor-pointer touch-target ${
                            isSelected
                              ? "border-2 border-[#582c83] bg-[#f5f0fa]/70 ring-2 ring-[#582c83]/15 shadow-2xs"
                              : "border-[#e6e2ea] bg-white hover:border-[#582c83]/40 hover:bg-[#faf7fd]"
                          }`}
                        >
                          <div className="flex items-start gap-3 flex-1">
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                isSelected ? "border-[#582c83]" : "border-[#8c8c96]"
                              }`}
                            >
                              {isSelected && <span className="w-2 h-2 rounded-full bg-[#582c83]" />}
                            </span>
                            <div className="flex-1">
                              <span className="font-bold text-sm text-[#1e1e24]">{item.name}</span>
                              <div className="text-xs text-[#595963] mt-1">
                                ราคา: <strong className="text-[#582c83] font-bold">{item.unitPrice.toLocaleString()} บาท</strong> / {item.unit}
                              </div>
                            </div>
                          </div>

                          {isSelected && (
                            <div
                              className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <label htmlFor={`snack-qty-${code}`} className="text-xs font-medium text-[#595963]">
                                จำนวน ({item.unit}):
                              </label>
                              <input
                                id={`snack-qty-${code}`}
                                type="number"
                                min={0}
                                value={currentQty}
                                onChange={(e) => {
                                  const val = Math.min(2000, Math.max(0, Math.floor(Number(e.target.value) || 0))); // server limit
                                  patchMenu({
                                    snack_items: {
                                      ...menu.snack_items,
                                      [code]: val,
                                    },
                                  });
                                }}
                                className="w-24 px-3 py-1.5 rounded-xl border border-[#582c83]/40 bg-white text-[#1e1e24] text-sm text-center touch-target focus:outline-none focus:ring-2 focus:ring-[#582c83] font-bold shadow-2xs"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Group 2: Extra Drinks (can be paired or ordered alone) */}
                <div className="space-y-3 pt-2 border-t border-[#e6e2ea]">
                  <p className="text-xs sm:text-sm font-bold text-[#582c83]">
                    หมวด 2: เครื่องดื่มเสริม (สั่งเพิ่มคู่กับชุดอาหารว่างได้)
                  </p>
                  <div className="grid grid-cols-1 gap-3">
                    {SNACK_DRINK_CODES.map((code) => {
                      const item = foodCatalog[code] ?? FOOD_CATALOG[code];
                      const currentQty = menu.snack_items[code] || 0;

                      return (
                        <div
                          key={code}
                          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            currentQty > 0
                              ? "border-[#582c83] bg-[#f5f0fa]/60 shadow-2xs"
                              : "border-[#e6e2ea] bg-white hover:bg-[#faf7fd]"
                          }`}
                        >
                          <div className="flex-1">
                            <span className="font-bold text-sm text-[#1e1e24]">{item.name}</span>
                            <div className="text-xs text-[#595963] mt-1">
                              ราคา: <strong className="text-[#582c83] font-bold">{item.unitPrice.toLocaleString()} บาท</strong> / {item.unit}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <label htmlFor={`snack-drink-${code}`} className="text-xs text-[#595963]">จำนวน ({item.unit}):</label>
                            <input
                              id={`snack-drink-${code}`}
                              type="number"
                              min={0}
                              value={currentQty}
                              onChange={(e) => {
                                const val = Math.min(2000, Math.max(0, Math.floor(Number(e.target.value) || 0))); // server limit
                                patchMenu({
                                  snack_items: {
                                    ...menu.snack_items,
                                    [code]: val,
                                  },
                                });
                              }}
                              className="w-24 px-3 py-1.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] text-sm text-center touch-target focus:outline-none focus:ring-2 focus:ring-[#582c83] font-bold shadow-2xs"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* เวลาเสิร์ฟ (ใช้เหมือนกันทุกวัน) */}
                <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf7fd]">
                  <p className="col-span-2 text-xs sm:text-sm font-bold text-[#1e1e24]">
                    เวลาเสิร์ฟอาหารว่าง (ถ้ามี){bookingDays > 1 ? " — ใช้เหมือนกันทุกวัน" : ""}
                  </p>
                  {([
                    ["snack_time_morning", "รอบเช้า"],
                    ["snack_time_afternoon", "รอบบ่าย"],
                  ] as const).map(([key, label]) => (
                    <div key={key} className="space-y-1">
                      <label htmlFor={`bk-field-10-${key}`} className="text-xs text-[#595963]">{label}</label>
                      <select id={`bk-field-10-${key}`} value={formData[key]} onChange={(e) => updateFormData({ [key]: e.target.value })} className={INPUT_CLS}>
                        <option value="">ไม่ระบุ</option>
                        {TIME_SLOTS.map((t) => (
                          <option key={t} value={t}>{t} น.</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
              );
            })()}
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 5: สรุปและยืนยันการจอง */}
        {/* ============================================================ */}
        {currentStep === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1e1e24]">หน้า 5: สรุปข้อมูลและยืนยันคำขอจอง</h2>
              <p className="text-xs sm:text-sm text-[#595963] mt-1 font-medium">
                กรุณาตรวจสอบข้อมูลให้ถูกต้องครบถ้วน ก่อนกดยืนยันและส่งคำขอจอง
              </p>
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#faf7fd] border border-[#e6e2ea] space-y-2">
                <span className="text-xs font-bold text-[#582c83]">ข้อมูลกิจกรรม</span>
                <p className="text-sm font-bold text-[#1e1e24]">{formData.activity_name}</p>
                {formData.project_name.trim() && (
                  <p className="text-xs text-[#595963]">โครงการ: {formData.project_name}</p>
                )}
                <p className="text-xs text-[#595963]">ลักษณะงาน: {formData.meeting_type === "wedding" ? "จัดเลี้ยงและงานแต่งงาน" : formData.meeting_type === "internal" ? "ประชุมภายในองค์กร" : "อบรมสัมมนาทั่วไป"}</p>
                <p className="text-xs text-[#595963]">หน่วยงาน: <span className="font-semibold text-[#1e1e24]">{formData.organization_name}</span></p>
                <p className="text-xs text-[#595963]">ผู้ประสานงาน: {formData.coordinator_name} (โทร {formData.coordinator_phone})</p>
                {formData.coordinator_line_id && (
                  <p className="text-xs text-[#595963]">LINE: {formData.coordinator_line_id}</p>
                )}
                {formData.coordinator_email.trim() && (
                  <p className="text-xs text-[#595963] break-all">อีเมล: {formData.coordinator_email.trim()}</p>
                )}
                {wantsInvoice && (
                  <div className="pt-2 border-t border-[#e6e2ea]/60 space-y-0.5">
                    <span className="text-xs font-bold text-[#582c83]">ออกใบเสร็จ/ใบแจ้งหนี้ในนาม:</span>
                    <p className="text-xs text-[#1e1e24]">{formData.invoice_name}{resolveInvoiceBranch(formData) ? ` (${resolveInvoiceBranch(formData)})` : ""}</p>
                    <p className="text-xs text-[#595963]">{formData.invoice_address}</p>
                    <p className="text-xs text-[#595963]">เลขผู้เสียภาษี: {formData.invoice_tax_id}</p>
                    {!resolveInvoiceBranch(formData) && <p className="text-xs text-[#595963]">สาขา: ไม่มีสาขา</p>}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-[#faf7fd] border border-[#e6e2ea] space-y-2">
                <span className="text-xs font-bold text-[#582c83]">ห้องและช่วงเวลา</span>
                <p className="text-sm font-bold text-[#1e1e24]">{roomName}</p>
                <p className="text-xs text-[#595963]">วันที่: <span className="font-semibold text-[#1e1e24]">
                  {formatThaiDateString(formData.booking_date)}
                  {bookingDays > 1 ? ` – ${formatThaiDateString(formData.end_date)} (${bookingDays} วัน)` : ""}
                </span></p>
                <p className="text-xs text-[#595963]">เวลา: {formData.start_time} – {formData.end_time} น.</p>
                {formData.setup_time && (
                  <p className="text-xs text-[#595963]">
                    เข้าจัดเตรียม/ซ้อม: {formData.setup_days_before > 0 ? `${formatThaiDateString(addDaysToDateStr(formData.booking_date, -formData.setup_days_before))} ` : ""}{formData.setup_time} น.
                  </p>
                )}
                {(() => {
                  const extra = buildExtraDetails();
                  const d = extra?.diet;
                  const om = extra?.online_meeting;
                  return (
                    <>
                      {extra?.food_audience && (
                        <p className="text-xs text-[#595963]">
                          จัดอาหารให้:{" "}
                          <span className="font-semibold text-[#1e1e24]">
                            {[
                              extra.food_audience.lunch ? `อาหารกลางวัน ${foodAudienceLabel(extra.food_audience.lunch, speakers)}` : "",
                              extra.food_audience.snack ? `อาหารว่าง ${foodAudienceLabel(extra.food_audience.snack, speakers)}` : "",
                            ].filter(Boolean).join(", ")}
                          </span>
                        </p>
                      )}
                      {om && (
                        <p className="text-xs text-[#595963] break-all">
                          ประชุมออนไลน์: <span className="font-semibold text-[#1e1e24]">
                            {om.platform === "other" ? om.platform_other : ONLINE_MEETING_PLATFORMS[om.platform]}
                          </span>
                          {om.url ? ` – ${om.url}` : " (ยังไม่ระบุลิงก์)"}
                        </p>
                      )}
                      {d && (
                        <p className="text-xs text-[#595963]">
                          อาหารพิเศษ: {[d.halal ? `ฮาลาล ${d.halal}` : "", d.vegetarian ? `มังสวิรัติ ${d.vegetarian}` : "", d.jay ? `เจ ${d.jay}` : "", d.allergy ? `แพ้อาหาร ${d.allergy}` : ""].filter(Boolean).join(", ") || "-"}
                          {d.allergy_note ? ` • ${d.allergy_note}` : ""}
                        </p>
                      )}
                    </>
                  );
                })()}
                <p className="text-xs text-[#595963]">{peopleBreakdown({ attendees_count: seatedPeople, staff_count: Number(formData.staff_count) || 0, extra_details: JSON.stringify({ speaker_count: speakers }) })} = รวม {totalPeople} คน</p>
                <p className="text-xs text-[#595963]">ผังโต๊ะ: {TABLE_LAYOUT_CATALOG.find((l) => l.id === formData.table_layout)?.name ?? formData.table_layout} | VVIP: {formData.vvip_seats} | VIP: {formData.vip_seats}</p>
                {formattedEquipmentList.length > 0 && (
                  <div className="pt-2 border-t border-[#e6e2ea]/60 space-y-1">
                    <span className="text-xs font-bold text-[#582c83]">อุปกรณ์และสิ่งอำนวยความสะดวก:</span>
                    <p className="text-xs text-[#1e1e24]">• {formattedEquipmentList.join(", ")}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Financial Summary Breakdown */}
            <div className="space-y-3 pt-2">
              <span className="text-sm font-bold text-[#1e1e24]">สรุปประมาณการค่าใช้จ่าย</span>
              <div className="border border-[#e6e2ea] rounded-2xl overflow-hidden text-sm bg-white shadow-2xs">
                <div className="p-4 bg-[#faf7fd] border-b border-[#e6e2ea] space-y-2">
                  <div className="flex items-center justify-between text-xs sm:text-sm font-medium">
                    <span className="text-[#1e1e24]">
                      ค่าบำรุงสถานที่/ค่าห้อง ({roomName} • {roomFeeInfo?.categoryLabel} • {isHalfDay ? "ครึ่งวัน" : "เต็มวัน"})
                    </span>
                    <span className="font-bold text-[#1e1e24]">
                      {bookingDays > 1 ? `${roomDailyFee.toLocaleString()} × ${bookingDays} วัน = ` : ""}
                      {(roomDailyFee * bookingDays).toLocaleString()} บาท
                    </span>
                  </div>
                  <p className="text-xs text-[#6b6b75]">*อัตรานี้คำนวณตามช่วงเวลาที่เลือก ({rateTierLabel})</p>
                  <div className="flex items-center justify-between text-xs sm:text-sm font-medium">
                    <span className="text-[#595963]">
                      ค่าอาหารและเครื่องดื่ม ({perDay ? `รวม ${bookingDays} วัน • เมนูแยกรายวัน` : `${selectedItemsList.length} รายการ`})
                    </span>
                    <span className="font-bold text-[#1e1e24]">
                      {bookingDays > 1 && !perDay ? `${totalPrice.toLocaleString()} × ${bookingDays} วัน = ` : ""}
                      {foodGrandTotal.toLocaleString()} บาท
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#e6e2ea] flex items-center justify-between font-black text-base">
                    <span className="text-[#1e1e24]">ยอดรวมทั้งสิ้น (รวม VAT):</span>
                    <span className="text-[#582c83] text-lg shrink-0 whitespace-nowrap">{grandTotalPrice.toLocaleString()} บาท</span>
                  </div>
                </div>

                  <div className="p-4 bg-amber-50/70 border-t border-amber-200/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-700" />
                        เงินมัดจำการจองห้อง:
                      </span>
                      <p className="text-xs text-amber-800/80">
                        *วางเงินมัดจำเพื่อยืนยันสิทธิ์การใช้งาน (คิดครั้งเดียว)
                      </p>
                    </div>
                    <span className="text-base font-black text-amber-900 sm:text-right">
                      {roomDeposit.toLocaleString()} บาท{bookingDays > 1 ? " (ครั้งเดียว)" : ""}
                    </span>
                  </div>
              </div>
            </div>

            {/* Itemized Food Breakdown */}
            {perDay ? (
              <div className="space-y-3 pt-2">
                <span className="text-sm font-bold text-[#1e1e24]">รายละเอียดอาหารและเครื่องดื่มรายวัน</span>
                {dayItems.map((list, i) => {
                  const dayLunchHeadcount = list.reduce(
                    (sum, it) => sum + lunchHeadcountForItem(it.item.code, it.qty),
                    0
                  );
                  const dayDietBreakdown = formatLunchDietBreakdown(dayLunchHeadcount, buildExtraDetails()?.diet);
                  return (
                  <div key={i} className="border border-[#e6e2ea] rounded-2xl overflow-hidden text-sm">
                    <div className="bg-[#f5f0fa] text-[#582c83] text-xs font-bold px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#e6e2ea]">
                      <span>วันที่ {i + 1} • {formatThaiDateString(addDaysToDateStr(formData.booking_date, i))}</span>
                      <span>{dayFoodTotals[i].toLocaleString()} บาท</span>
                    </div>
                    {list.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-[#595963]">ไม่ประสงค์อาหารและเครื่องดื่ม</p>
                    ) : (
                      <table className="w-full text-left">
                        <tbody className="divide-y divide-[#e6e2ea]">
                          {list.map((it, idx) => (
                            <tr key={idx}>
                              <td className="py-2.5 px-4 font-medium text-[#1e1e24]">{it.item.name}</td>
                              <td className="py-2.5 px-4 text-center text-[#595963] whitespace-nowrap">{it.qty} {it.item.unit}</td>
                              <td className="py-2.5 px-4 text-right font-bold text-[#1e1e24]">{it.subtotal.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {dayDietBreakdown && (
                      <p className="px-4 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50/70 border-t border-[#e6e2ea]">
                        สรุปจัดเตรียมอาหารกลางวัน: {dayDietBreakdown}
                      </p>
                    )}
                    {menuForDay(i).wants_snacks && snackTimeText && (
                      <p className="px-4 py-2.5 text-xs text-[#595963] border-t border-[#e6e2ea]">
                        เสิร์ฟอาหารว่าง: {snackTimeText} น.
                      </p>
                    )}
                  </div>
                  );
                })}
                <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-[#faf8fd] border border-[#e6e2ea] text-sm font-bold">
                  <span className="text-[#1e1e24]">รวมค่าอาหารและเครื่องดื่มทุกวัน:</span>
                  <span className="text-[#582c83] font-black">{foodGrandTotal.toLocaleString()} บาท</span>
                </div>
              </div>
            ) : selectedItemsList.length > 0 ? (() => {
              const lunchHeadcount = selectedItemsList.reduce(
                (sum, it) => sum + lunchHeadcountForItem(it.item.code, it.qty),
                0
              );
              const dietBreakdownText = formatLunchDietBreakdown(lunchHeadcount, buildExtraDetails()?.diet);
              return (
              <div className="space-y-3 pt-2">
                <span className="text-sm font-bold text-[#1e1e24]">รายละเอียดอาหารและเครื่องดื่มที่เลือก</span>
                <div className="border border-[#e6e2ea] rounded-2xl overflow-hidden text-sm">
                  <table className="w-full text-left">
                    <thead className="bg-[#f5f0fa] text-[#582c83] text-xs font-bold border-b border-[#e6e2ea]">
                      <tr>
                        <th className="py-2.5 px-4">รายการ</th>
                        <th className="py-2.5 px-4 text-center">จำนวน</th>
                        <th className="py-2.5 px-4 text-right">ราคาต่อหน่วย</th>
                        <th className="py-2.5 px-4 text-right">รวม (บาท)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e6e2ea]">
                      {selectedItemsList.map((i, idx) => (
                        <tr key={idx} className="hover:bg-gray-50">
                          <td className="py-2.5 px-4 font-medium text-[#1e1e24]">{i.item.name}</td>
                          <td className="py-2.5 px-4 text-center text-[#595963]">{i.qty} {i.item.unit}</td>
                          <td className="py-2.5 px-4 text-right text-[#595963]">{i.item.unitPrice.toLocaleString()}</td>
                          <td className="py-2.5 px-4 text-right font-bold text-[#1e1e24]">{i.subtotal.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-[#faf8fd] border-t border-[#e6e2ea] font-bold text-sm">
                      <tr>
                        <td colSpan={3} className="py-3 px-4 text-right text-[#1e1e24]">รวมค่าอาหารและเครื่องดื่ม:</td>
                        <td className="py-3 px-4 text-right text-[#582c83] font-bold">{totalPrice.toLocaleString()} บาท</td>
                      </tr>
                    </tfoot>
                  </table>
                  {dietBreakdownText && (
                    <p className="px-4 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50/70 border-t border-[#e6e2ea]">
                      สรุปจัดเตรียมอาหารกลางวัน: {dietBreakdownText}
                    </p>
                  )}
                </div>
              </div>
              );
            })() : (
              <div className="p-4 rounded-2xl bg-[#faf7fd] border border-[#e6e2ea] text-xs text-[#595963] text-center">
                ไม่ประสงค์อาหารและเครื่องดื่ม
              </div>
            )}

            {/* Terms & PDPA consent (both required to submit) */}
            <div className="space-y-3 p-5 rounded-2xl border border-[#582c83]/20 bg-white">
              <div className="space-y-1.5">
                <h3 className="text-sm font-black text-[#1e1e24]">{TERMS_BOOKING_TITLE}</h3>
                <ul className="list-disc pl-5 space-y-1 text-xs text-[#595963]">
                  {TERMS_BOOKING_ITEMS.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <label className="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.accept_terms}
                  onChange={(e) => updateFormData({ accept_terms: e.target.checked })}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-[#582c83]"
                />
                <span className="text-sm font-semibold text-[#1e1e24]">{TERMS_BOOKING_CHECKBOX}</span>
              </label>

              <div className="space-y-1.5 pt-3 border-t border-[#e6e2ea]">
                <h3 className="text-sm font-black text-[#1e1e24]">{TERMS_PDPA_TITLE}</h3>
                <p className="text-xs text-[#595963]">{TERMS_PDPA_TEXT}</p>
              </div>
              <label className="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.accept_pdpa}
                  onChange={(e) => updateFormData({ accept_pdpa: e.target.checked })}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-[#582c83]"
                />
                <span className="text-sm font-semibold text-[#1e1e24]">{TERMS_PDPA_CHECKBOX}</span>
              </label>
            </div>
          </div>
        )}
        </div>

        {/* Wizard Controls */}
        <div className="flex items-center justify-between pt-6 border-t border-[#e6e2ea] mt-8 gap-4">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] hover:bg-gray-50 font-bold text-sm touch-target transition-colors disabled:opacity-50 shadow-2xs"
            >
              <ChevronLeft className="w-4 h-4" />
              ย้อนกลับ
            </button>
          ) : (
            <div />
          )}

          {currentStep < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              disabled={isChecking}
              className="inline-flex items-center gap-2 px-7 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] text-white font-bold text-sm touch-target shadow-xs border border-white/20 transition-[transform,background-color] duration-150 ml-auto active:scale-95 disabled:opacity-50"
            >
              {isChecking ? (
                <>
                  <span key="busy" className="t-icon-in"><Loader2 className="w-4 h-4 animate-spin" /></span>
                  กำลังตรวจสอบ...
                </>
              ) : (
                <>
                  ถัดไป
                  <span key="idle" className="t-icon-in"><ChevronRight className="w-4 h-4" /></span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || !formData.accept_terms || !formData.accept_pdpa}
              className="inline-flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] text-white font-black text-base touch-target shadow-md border border-white/20 transition-[transform,background-color] duration-150 ml-auto active:scale-95 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <span key="busy" className="t-icon-in"><Loader2 className="w-5 h-5 animate-spin" /></span>
                  กำลังส่งคำขอจอง...
                </>
              ) : (
                <>
                  <span key="idle" className="t-icon-in"><CheckCircle className="w-5 h-5" /></span>
                  ยืนยันและส่งคำขอจอง
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Lightbox Modal for Table Layout Example */}
      {previewLayout && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`ภาพตัวอย่าง ${previewLayout.name}`}
          onClick={() => setPreviewLayout(null)}
        >
          <div
            className="max-w-3xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-white/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#e6e2ea] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm sm:text-base text-[#1e1e24]">{previewLayout.name}</h3>
                <p className="text-xs text-[#595963]">{previewLayout.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLayout(null)}
                aria-label="ปิดภาพตัวอย่าง"
                className="w-11 h-11 rounded-xl border border-[#e6e2ea] hover:bg-gray-50 text-[#595963] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-[#18181b] flex items-center justify-center max-h-[75vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewLayout.url}
                alt={`ตัวอย่างการจัดโต๊ะ ${previewLayout.name}`}
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BookingWizardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px]">
          <Loader2 className="w-8 h-8 animate-spin text-[#582c83]" />
        </div>
      }
    >
      <BookingWizardContent />
    </Suspense>
  );
}
