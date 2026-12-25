"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X, Loader2, AlertTriangle, Plus, Trash2, Save } from "lucide-react";
import {
  ROOM_LIST,
  TABLE_LAYOUT_CATALOG,
  FOOD_CATALOG,
  ROOM_FEE_CATALOG,
  type FoodItemCatalog,
  type RoomFeeInfo,
  type MeetingType,
  type TableLayout,
  getRoomFixedLayout,
  getRoomCapacity,
  getLayoutCapacity,
  isMeetingTypeAllowedForRoom,
  resolveRoomRateTier,
  FOOD_GROUPS,
  FOOD_AUDIENCE_LABELS,
  FOOD_CHIP_LABELS,
  type FoodAudience,
  type FoodGroup,
} from "@/lib/types";
import { foodGroupsOf, groupCounts, isOverOrdered, parseExtraDetails, speakerCount, toFoodAudience } from "@/lib/booking-extras";
import { RoomSelect } from "@/app/components/RoomSelect";
import { ThaiDatePicker } from "@/app/components/ThaiDatePicker";

interface AdminEditBookingModalProps {
  booking: any;
  onClose: () => void;
  onSaved: (updatedBooking: any, warning?: string) => void;
}

const MEETING_TYPE_OPTIONS: { value: MeetingType; label: string }[] = [
  { value: "seminar", label: "อบรมสัมมนาทั่วไป" },
  { value: "wedding", label: "จัดเลี้ยงและงานแต่งงาน" },
  { value: "internal", label: "หน่วยงานภายในมหาวิทยาลัย" },
];

const TIME_SLOTS: string[] = (() => {
  const slots: string[] = [];
  for (let h = 6; h <= 22; h++) {
    slots.push(`${String(h).padStart(2, "0")}:00`);
    if (h < 22) slots.push(`${String(h).padStart(2, "0")}:30`);
  }
  return slots;
})();

function epochToBangkokParts(epochSec: number): { date: string; time: string } {
  const bkk = new Date((epochSec + 7 * 3600) * 1000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, "0");
  const d = String(bkk.getUTCDate()).padStart(2, "0");
  const hh = String(bkk.getUTCHours()).padStart(2, "0");
  const mm = String(bkk.getUTCMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

function bangkokPartsToEpoch(dateStr: string, timeStr: string): number {
  return Math.floor(Date.parse(`${dateStr}T${timeStr}:00+07:00`) / 1000);
}

function parseEquipment(raw: any): { itemsText: string; other: string; notes: string } {
  if (!raw) return { itemsText: "", other: "", notes: "" };
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object") {
      return {
        itemsText: Array.isArray(parsed.items) ? parsed.items.join(", ") : "",
        other: typeof parsed.other === "string" ? parsed.other : "",
        notes: typeof parsed.notes === "string" ? parsed.notes : "",
      };
    }
  } catch {
    // Plain text fallback
  }
  return { itemsText: "", other: String(raw), notes: "" };
}

export function AdminEditBookingModal({ booking, onClose, onSaved }: AdminEditBookingModalProps) {
  const initialStart = epochToBangkokParts(booking.starts_at);
  const initialEnd = epochToBangkokParts(booking.ends_at);
  const initialEq = parseEquipment(booking.equipment_needed);
  const daysTotal = Math.max(1, Number(booking.days_total || 1));

  const [roomId, setRoomId] = useState<string>(booking.room_id);
  const [meetingType, setMeetingType] = useState<MeetingType>(
    booking.meeting_type === "small_group" ? "seminar" : booking.meeting_type
  );
  const [dateStr, setDateStr] = useState<string>(initialStart.date);
  const [startTime, setStartTime] = useState<string>(initialStart.time);
  const [endTime, setEndTime] = useState<string>(initialEnd.time);
  const [activityName, setActivityName] = useState<string>(booking.activity_name || "");
  const [projectName, setProjectName] = useState<string>(booking.project_name || "");
  const [organizationName, setOrganizationName] = useState<string>(booking.organization_name || "");
  const [coordinatorName, setCoordinatorName] = useState<string>(booking.coordinator_name || "");
  const [coordinatorPhone, setCoordinatorPhone] = useState<string>(booking.coordinator_phone || "");
  const [coordinatorEmail, setCoordinatorEmail] = useState<string>(booking.coordinator_email || "");
  const [coordinatorLineId, setCoordinatorLineId] = useState<string>(booking.coordinator_line_id || "");
  const [attendeesCount, setAttendeesCount] = useState<string>(String(booking.attendees_count ?? 1));
  const [staffCount, setStaffCount] = useState<string>(String(Math.max(0, (booking.staff_count ?? 0) - speakerCount(booking))));
  const [speakersCount, setSpeakersCount] = useState<string>(String(speakerCount(booking)));
  const storedAudience = parseExtraDetails(booking.extra_details)?.food_audience;
  // null = the admin has not touched that meal's groups
  const [pickedGroups, setPickedGroups] = useState<Record<"lunch" | "snack", FoodGroup[] | null>>({ lunch: null, snack: null });
  const [tableLayout, setTableLayout] = useState<TableLayout>(booking.table_layout || "theater");
  const [vvipSeats, setVvipSeats] = useState<string>(String(booking.vvip_seats ?? 0));
  const [vipSeats, setVipSeats] = useState<string>(String(booking.vip_seats ?? 0));
  const [eqItemsText, setEqItemsText] = useState<string>(initialEq.itemsText);
  const [eqOther, setEqOther] = useState<string>(initialEq.other);
  const [eqNotes, setEqNotes] = useState<string>(initialEq.notes);

  const [items, setItems] = useState<{ item_code: string; quantity: string }[]>(() =>
    Array.isArray(booking.items)
      ? booking.items.map((it: any) => ({ item_code: String(it.item_code), quantity: String(Number(it.quantity) || 1) }))
      : []
  );
  const [itemsDirty, setItemsDirty] = useState(false);
  const storedSnackTimes = parseExtraDetails(booking.extra_details)?.snack_times;
  const [snackTimes, setSnackTimes] = useState({ morning: storedSnackTimes?.morning ?? "", afternoon: storedSnackTimes?.afternoon ?? "" });
  const [newItemCode, setNewItemCode] = useState<string>("tea1");
  const [newItemQty, setNewItemQty] = useState<string>(String(booking.attendees_count ?? 1));

  const [foodCatalog, setFoodCatalog] = useState<Record<string, FoodItemCatalog>>(FOOD_CATALOG);
  const [roomFeeCatalog, setRoomFeeCatalog] = useState<Record<string, Record<MeetingType, RoomFeeInfo>>>(ROOM_FEE_CATALOG);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/food-catalog").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/room-fees").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([foodData, feeData]: any[]) => {
      if (!active) return;
      if (foodData?.catalog) setFoodCatalog(foodData.catalog);
      if (feeData?.catalog) setRoomFeeCatalog(feeData.catalog);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // An open dropdown or date picker claims Escape via preventDefault()
      if (e.key === "Escape" && !e.defaultPrevented && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSaving, onClose]);

  const fixedLayout = getRoomFixedLayout(roomId);
  useEffect(() => {
    if (fixedLayout && tableLayout !== fixedLayout) {
      setTableLayout(fixedLayout);
    }
    if (!isMeetingTypeAllowedForRoom(roomId, meetingType)) {
      setMeetingType("seminar");
    }
  }, [roomId, fixedLayout, tableLayout, meetingType]);

  const foodCatalogList = useMemo(() => Object.values(foodCatalog), [foodCatalog]);
  const roomCapacity = getRoomCapacity(roomId);

  const timeOptions = useMemo(() => {
    const extra = new Set(TIME_SLOTS);
    extra.add(initialStart.time);
    extra.add(initialEnd.time);
    return Array.from(extra).sort();
  }, [initialStart.time, initialEnd.time]);

  // Live financial preview (server always recomputes authoritatively on save)
  const preview = useMemo(() => {
    const foodPerDay = items.reduce((sum, it) => {
      const cat = foodCatalog[it.item_code];
      return sum + (cat ? cat.unitPrice * (Number(it.quantity) || 0) : 0);
    }, 0);
    const startEp = dateStr && startTime ? bangkokPartsToEpoch(dateStr, startTime) : booking.starts_at;
    const endEp = dateStr && endTime ? bangkokPartsToEpoch(dateStr, endTime) : booking.ends_at;
    const dur = endEp - startEp;
    const tier = dur > 0 ? resolveRoomRateTier(dur) : "full_day";
    const feeInfo = roomFeeCatalog[roomId]?.[meetingType];
    const roomFeePerDay = feeInfo ? (tier === "half_day" ? feeInfo.halfDayRate : feeInfo.dailyRate) : 0;
    const deposit = feeInfo ? feeInfo.deposit : 0;
    const totalRoom = roomFeePerDay * daysTotal;
    const totalFood = foodPerDay * daysTotal;
    return {
      tierLabel: tier === "half_day" ? "ครึ่งวัน" : "เต็มวัน",
      roomFeePerDay,
      deposit,
      foodPerDay,
      grandTotal: totalRoom + totalFood,
    };
  }, [items, foodCatalog, roomFeeCatalog, roomId, meetingType, dateStr, startTime, endTime, daysTotal, booking.starts_at, booking.ends_at]);

  const attendees = Math.floor(Number(attendeesCount) || 0);
  const speakers = Math.floor(Number(speakersCount) || 0);
  // The field holds organizers without speakers; storage keeps speakers inside staff_count.
  const staffTotal = Math.floor(Number(staffCount) || 0) + speakers;
  const totalPeople = attendees + staffTotal;
  const groupCount = groupCounts(attendees, staffTotal, speakers);
  const countsBefore = groupCounts(booking.attendees_count ?? 0, booking.staff_count ?? 0, speakerCount(booking));
  const presentGroups = FOOD_GROUPS.filter((g) => groupCount[g] > 0);
  const layoutCap = getLayoutCapacity(roomId, tableLayout);
  const presenceChanged = FOOD_GROUPS.some((g) => (groupCount[g] > 0) !== (countsBefore[g] > 0));
  const audienceOf = (meal: "lunch" | "snack"): FoodAudience =>
    toFoodAudience(pickedGroups[meal] ?? foodGroupsOf(storedAudience?.[meal]), presentGroups);
  // Untouched items may differ per day, so look at every day's menu until they are edited
  const servedItems: { item_code: string }[] = itemsDirty
    ? items
    : [...items, ...((booking.day_menus ?? []) as { items: { item_code: string }[] }[]).flatMap((m) => m.items)];
  const servedMeals = (["lunch", "snack"] as const).filter((meal) =>
    servedItems.some((it) => foodCatalog[it.item_code]?.category === meal)
  );

  const handleAddItem = () => {
    const qty = Math.floor(Number(newItemQty));
    if (!newItemCode || !Number.isFinite(qty) || qty <= 0) return;
    setItemsDirty(true);
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.item_code === newItemCode);
      if (idx >= 0) {
        const nextQty = (Math.floor(Number(prev[idx].quantity)) || 0) + qty;
        return prev.map((it, i) => (i === idx ? { ...it, quantity: String(nextQty) } : it));
      }
      return [...prev, { item_code: newItemCode, quantity: String(qty) }];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);

    const starts_at = bangkokPartsToEpoch(dateStr, startTime);
    const ends_at = bangkokPartsToEpoch(dateStr, endTime);
    if (!Number.isFinite(starts_at) || !Number.isFinite(ends_at) || ends_at <= starts_at) {
      setErrorMsg("เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น");
      return;
    }

    const eqItems = eqItemsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const equipment_needed =
      eqItems.length > 0 || eqOther.trim() || eqNotes.trim()
        ? JSON.stringify({ items: eqItems, other: eqOther.trim(), notes: eqNotes.trim() })
        : "";

    let parsedItems: { item_code: string; quantity: number }[] | undefined;
    if (itemsDirty) {
      parsedItems = [];
      for (const it of items) {
        const qty = Math.floor(Number(it.quantity));
        if (!Number.isFinite(qty) || qty < 1) {
          setErrorMsg(`กรุณาระบุจำนวนของ "${foodCatalog[it.item_code]?.name ?? it.item_code}" อย่างน้อย 1 หรือกดลบรายการออก`);
          return;
        }
        parsedItems.push({ item_code: it.item_code, quantity: qty });
      }
    }

    const payload = {
      room_id: roomId,
      meeting_type: meetingType,
      starts_at,
      ends_at,
      activity_name: activityName.trim(),
      project_name: projectName.trim(),
      organization_name: organizationName.trim(),
      coordinator_name: coordinatorName.trim(),
      coordinator_phone: coordinatorPhone.trim(),
      coordinator_email: coordinatorEmail.trim(),
      coordinator_line_id: coordinatorLineId.trim(),
      attendees_count: Math.floor(Number(attendeesCount)),
      staff_count: staffTotal,
      table_layout: tableLayout,
      vvip_seats: Math.floor(Number(vvipSeats) || 0),
      vip_seats: Math.floor(Number(vipSeats) || 0),
      equipment_needed,
      ...(parsedItems !== undefined ? { items: parsedItems } : {}),
      ...(speakers !== speakerCount(booking) ? { speaker_count: speakers } : {}),
      ...(servedMeals.includes("snack") &&
      (snackTimes.morning !== (storedSnackTimes?.morning ?? "") || snackTimes.afternoon !== (storedSnackTimes?.afternoon ?? ""))
        ? { snack_times: snackTimes }
        : {}),
      food_audience: Object.fromEntries(
        servedMeals.filter((meal) => pickedGroups[meal] || presenceChanged).map((meal) => [meal, audienceOf(meal)])
      ),
    };

    setIsSaving(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as any;
      if (!res.ok) {
        setErrorMsg(data?.error || `บันทึกข้อมูลไม่สำเร็จ (รหัส ${res.status})`);
        return;
      }
      onSaved(data.booking, data.warning);
    } catch (err: any) {
      setErrorMsg(
        err?.name === "AbortError"
          ? "การเชื่อมต่อหมดเวลา กรุณาตรวจสอบรายการก่อนลองใหม่"
          : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองอีกครั้ง"
      );
    } finally {
      window.clearTimeout(timer);
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-edit-booking-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl sm:rounded-3xl w-[96vw] max-w-4xl max-h-[92dvh] border border-[#e6e2ea] shadow-[0_25px_60px_rgba(88,44,131,0.28)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-[#e6e2ea] bg-[#faf7fd] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="admin-edit-booking-title" className="font-black text-base sm:text-lg text-[#1e1e24]">
              แก้ไขข้อมูลใบจอง ({booking.status === "approved" ? "อนุมัติแล้ว" : "รออนุมัติ"})
            </h3>
            <p className="text-xs text-[#595963] mt-0.5 font-mono font-semibold break-words">
              {booking.booking_code} • ระบบตรวจห้องชนและคำนวณราคาใหม่อัตโนมัติเมื่อบันทึก
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="ปิดหน้าต่างแก้ไข"
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 flex items-center justify-center text-[#595963] shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5 text-sm">
          {errorMsg && (
            <div role="alert" className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {daysTotal > 1 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
              ใบจองนี้เป็นการจองต่อเนื่อง {daysTotal} วัน การแก้ห้อง วันที่เริ่มต้น หรือเวลา จะปรับใช้กับทุกวัน (คง {daysTotal} วันเดิม) ส่วนรายการอาหารรายวันเดิมจะไม่ถูกเขียนทับหากไม่ได้แก้ไขส่วนรายการอาหาร
            </div>
          )}

          {/* Section 1: Room, Type & Schedule */}
          <fieldset className="p-4 rounded-2xl border border-[#e6e2ea] bg-[#faf9fd]/60 space-y-3.5">
            <legend className="px-2 text-xs font-bold text-[#582c83]">ห้องประชุม วันเวลา และประเภทงาน</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label id="edit-room-label" htmlFor="edit-room-select" className="block text-xs font-bold text-[#1e1e24]">
                  ห้องประชุม <span className="text-rose-600">*</span>
                </label>
                <RoomSelect
                  id="edit-room-select"
                  labelledBy="edit-room-label"
                  sheetTitle="เลือกห้องประชุม"
                  rooms={ROOM_LIST}
                  value={roomId}
                  onChange={setRoomId}
                  showCapacity
                  size="sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-meeting-type" className="block text-xs font-bold text-[#1e1e24]">
                  ประเภทงาน <span className="text-rose-600">*</span>
                </label>
                <select
                  id="edit-meeting-type"
                  value={meetingType}
                  onChange={(e) => setMeetingType(e.target.value as MeetingType)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-sm text-[#1e1e24] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                >
                  {MEETING_TYPE_OPTIONS.filter((o) => isMeetingTypeAllowedForRoom(roomId, o.value)).map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <span className="block text-xs font-bold text-[#1e1e24]">
                  {daysTotal > 1 ? "วันที่เริ่ม (วันแรก)" : "วันที่ใช้ห้อง"} <span className="text-rose-600">*</span>
                </span>
                <ThaiDatePicker value={dateStr} onChange={setDateStr} minDate="2025-01-01" maxDaysAhead={730} />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-start-time" className="block text-xs font-bold text-[#1e1e24]">
                  เวลาเริ่ม <span className="text-rose-600">*</span>
                </label>
                <select
                  id="edit-start-time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-sm text-[#1e1e24] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                >
                  {timeOptions.map((t) => (
                    <option key={t} value={t}>{t} น.</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-end-time" className="block text-xs font-bold text-[#1e1e24]">
                  เวลาสิ้นสุด <span className="text-rose-600">*</span>
                </label>
                <select
                  id="edit-end-time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-sm text-[#1e1e24] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                >
                  {timeOptions.map((t) => (
                    <option key={t} value={t}>{t} น.</option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Section 2: Activity & Organization */}
          <fieldset className="p-4 rounded-2xl border border-[#e6e2ea] bg-white space-y-3">
            <legend className="px-2 text-xs font-bold text-[#582c83]">ข้อมูลกิจกรรมและหน่วยงาน</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="edit-activity-name" className="block text-xs font-bold text-[#1e1e24]">
                  ชื่อกิจกรรม <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-activity-name"
                  required
                  maxLength={200}
                  value={activityName}
                  onChange={(e) => setActivityName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-project-name" className="block text-xs font-bold text-[#1e1e24]">ชื่อโครงการ</label>
                <input
                  id="edit-project-name"
                  maxLength={200}
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-org-name" className="block text-xs font-bold text-[#1e1e24]">หน่วยงาน / องค์กร</label>
                <input
                  id="edit-org-name"
                  maxLength={200}
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-coord-name" className="block text-xs font-bold text-[#1e1e24]">
                  ผู้ประสานงาน <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-coord-name"
                  required
                  maxLength={200}
                  value={coordinatorName}
                  onChange={(e) => setCoordinatorName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-coord-phone" className="block text-xs font-bold text-[#1e1e24]">
                  เบอร์โทรศัพท์ (10 หลัก) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-coord-phone"
                  required
                  maxLength={20}
                  value={coordinatorPhone}
                  onChange={(e) => setCoordinatorPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-coord-email" className="block text-xs font-bold text-[#1e1e24]">อีเมลผู้ประสานงาน</label>
                <input
                  id="edit-coord-email"
                  type="email"
                  maxLength={200}
                  value={coordinatorEmail}
                  onChange={(e) => setCoordinatorEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-coord-line" className="block text-xs font-bold text-[#1e1e24]">LINE ID</label>
                <input
                  id="edit-coord-line"
                  maxLength={100}
                  value={coordinatorLineId}
                  onChange={(e) => setCoordinatorLineId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
            </div>
          </fieldset>

          {/* Section 3: Capacity & Layout */}
          <fieldset className="p-4 rounded-2xl border border-[#e6e2ea] bg-white space-y-3">
            <legend className="px-2 text-xs font-bold text-[#582c83]">ผู้เข้าร่วม ผังห้อง และอุปกรณ์</legend>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label htmlFor="edit-attendees" className="block text-xs font-bold text-[#1e1e24]">
                  ผู้เข้าร่วม
                </label>
                <input
                  id="edit-attendees"
                  type="number"
                  min={1}
                  max={roomCapacity}
                  required
                  value={attendeesCount}
                  onChange={(e) => setAttendeesCount(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-staff" className="block text-xs font-bold text-[#1e1e24]">ผู้จัดงาน (ไม่รวมวิทยากร)</label>
                <input
                  id="edit-staff"
                  type="number"
                  min={0}
                  max={1000}
                  value={staffCount}
                  onChange={(e) => setStaffCount(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-speakers" className="block text-xs font-bold text-[#1e1e24]">วิทยากร</label>
                <input
                  id="edit-speakers"
                  type="number"
                  min={0}
                  max={1000}
                  value={speakersCount}
                  onChange={(e) => setSpeakersCount(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-vvip" className="block text-xs font-bold text-[#1e1e24]">ที่นั่ง VVIP</label>
                <input
                  id="edit-vvip"
                  type="number"
                  min={0}
                  max={1000}
                  value={vvipSeats}
                  onChange={(e) => setVvipSeats(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-vip" className="block text-xs font-bold text-[#1e1e24]">ที่นั่ง VIP</label>
                <input
                  id="edit-vip"
                  type="number"
                  min={0}
                  max={1000}
                  value={vipSeats}
                  onChange={(e) => setVipSeats(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
            </div>
            <p className="text-xs text-[#595963]">ผู้จัดงานไม่รวมวิทยากร ทุกช่องจำนวนคนบวกกันได้ไม่เกิน {roomCapacity} คน</p>
            {layoutCap !== undefined && totalPeople > layoutCap && (
              <p role="status" className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>จำนวนคนรวม {totalPeople} คน เกินความจุแนะนำของผังนี้ ({layoutCap} คน) ยังบันทึกได้</span>
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="edit-layout" className="block text-xs font-bold text-[#1e1e24]">รูปแบบผังโต๊ะ</label>
                <select
                  id="edit-layout"
                  disabled={Boolean(fixedLayout)}
                  value={tableLayout}
                  onChange={(e) => setTableLayout(e.target.value as TableLayout)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-sm disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                >
                  {TABLE_LAYOUT_CATALOG.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-eq-items" className="block text-xs font-bold text-[#1e1e24]">อุปกรณ์ (คั่นด้วยจุลภาค ,)</label>
                <input
                  id="edit-eq-items"
                  maxLength={1000}
                  value={eqItemsText}
                  onChange={(e) => setEqItemsText(e.target.value)}
                  placeholder="เช่น โปรเจ็คเตอร์, ไมโครโฟน"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-eq-other" className="block text-xs font-bold text-[#1e1e24]">อุปกรณ์อื่นๆ</label>
                <input
                  id="edit-eq-other"
                  maxLength={1000}
                  value={eqOther}
                  onChange={(e) => setEqOther(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-eq-notes" className="block text-xs font-bold text-[#1e1e24]">หมายเหตุเพิ่มเติม</label>
                <input
                  id="edit-eq-notes"
                  maxLength={1000}
                  value={eqNotes}
                  onChange={(e) => setEqNotes(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                />
              </div>
            </div>
          </fieldset>

          {/* Section 4: Food & Refreshments */}
          <fieldset className="p-4 rounded-2xl border border-[#e6e2ea] bg-white space-y-3">
            <legend className="px-2 text-xs font-bold text-[#582c83]">รายการอาหารและเครื่องดื่ม (ต่อวัน)</legend>

            {items.length === 0 ? (
              <p className="text-xs text-gray-500 italic">ไม่มีรายการอาหารและเครื่องดื่ม</p>
            ) : (
              <div className="space-y-2">
                {items.map((it, idx) => {
                  const cat = foodCatalog[it.item_code];
                  const unitPrice = cat?.unitPrice ?? 0;
                  return (
                    <div key={`${it.item_code}-${idx}`} className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-xl bg-[#faf9fd] border border-[#e6e2ea]">
                      <div className="flex-1 min-w-[160px] text-xs sm:text-sm font-semibold text-[#1e1e24]">
                        {cat?.name ?? it.item_code}
                        <span className="block text-xs text-[#595963] font-normal">
                          {unitPrice.toLocaleString()} บาท / {cat?.unit ?? "หน่วย"}
                        </span>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={2000}
                        aria-label={`จำนวน ${cat?.name ?? it.item_code}`}
                        value={it.quantity}
                        onChange={(e) => {
                          setItemsDirty(true);
                          const val = e.target.value;
                          setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: val } : x)));
                        }}
                        className="w-20 min-h-[44px] px-2.5 py-2 rounded-xl border border-[#e4e2ea] bg-white text-center text-sm font-bold"
                      />
                      <span className="w-24 text-right text-xs sm:text-sm font-bold text-[#582c83] tabular-nums">
                        {(unitPrice * (Math.floor(Number(it.quantity)) || 0)).toLocaleString()} ฿
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setItemsDirty(true);
                          setItems((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        aria-label={`ลบ ${cat?.name ?? it.item_code}`}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {servedMeals.map((meal) => {
              const value = audienceOf(meal);
              const picked = value === "all" ? presentGroups : foodGroupsOf(value);
              const total = picked.reduce((sum, g) => sum + groupCount[g], 0);
              return (
                <fieldset key={meal} className="space-y-1.5">
                  <legend className="text-xs font-bold text-[#582c83]">
                    จัด{meal === "lunch" ? "อาหารกลางวัน" : "อาหารว่าง"}ให้ใคร ({total.toLocaleString()} คน)
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {FOOD_GROUPS.map((g) => {
                      const checked = picked.includes(g);
                      return (
                        <label
                          key={g}
                          className={`min-h-[44px] inline-flex items-center gap-2 px-3 rounded-xl border text-xs sm:text-sm font-semibold ${
                            checked ? "border-[#582c83] bg-[#f5f0fa]" : "border-[#e6e2ea] bg-white"
                          } ${groupCount[g] < 1 ? "opacity-50" : "cursor-pointer"}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={groupCount[g] < 1}
                            onChange={() => {
                              const next = checked ? picked.filter((x) => x !== g) : [...picked, g];
                              if (next.length > 0) setPickedGroups((prev) => ({ ...prev, [meal]: next })); // at least one group stays
                            }}
                          />
                          {g === "organizers" && groupCount.speakers > 0 ? `${FOOD_CHIP_LABELS[g]} (ไม่รวมวิทยากร)` : FOOD_CHIP_LABELS[g]} ({groupCount[g].toLocaleString()} คน)
                        </label>
                      );
                    })}
                  </div>
                  {total > 0 && isOverOrdered(meal, items.map((it) => [it.item_code, Number(it.quantity) || 0]), total) && (
                    <p role="status" className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900">
                      จำนวนชุดมากกว่าคนที่จัดให้ ({total.toLocaleString()} คน) หากสั่งเผื่อ บันทึกได้
                    </p>
                  )}
                </fieldset>
              );
            })}
            {servedMeals.length > 0 && (
              <p className="text-xs text-[#595963]">เปลี่ยนกลุ่มหรือจำนวนคนแล้ว จำนวนชุดอาหารไม่ปรับอัตโนมัติ กรุณาแก้ในรายการด้านบน</p>
            )}

            {servedMeals.includes("snack") && (
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="text-xs font-bold text-[#582c83] mb-1.5">
                  เวลาเสิร์ฟอาหารว่าง{daysTotal > 1 ? " (ใช้เหมือนกันทุกวัน)" : ""}
                </legend>
                {([["morning", "รอบเช้า"], ["afternoon", "รอบบ่าย"]] as const).map(([key, label]) => (
                  <label key={key} className="space-y-1 text-xs text-[#595963]">
                    {label}
                    <select
                      id={`edit-snack-${key}`}
                      value={snackTimes[key]}
                      onChange={(e) => setSnackTimes((prev) => ({ ...prev, [key]: e.target.value }))}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-sm text-[#1e1e24] focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                    >
                      <option value="">ไม่ระบุ</option>
                      {/* A stored time outside the half-hour slots must stay selectable */}
                      {Array.from(new Set([...TIME_SLOTS, ...(storedSnackTimes?.[key] ? [storedSnackTimes[key]] : [])])).sort().map((t) => (
                        <option key={t} value={t}>{t} น.</option>
                      ))}
                    </select>
                  </label>
                ))}
              </fieldset>
            )}

            <div className="flex flex-wrap sm:flex-nowrap items-end gap-2 pt-2 border-t border-[#e6e2ea]">
              <div className="flex-1 min-w-[200px] space-y-1">
                <label htmlFor="edit-add-food" className="block text-xs font-bold text-[#1e1e24]">เพิ่มรายการอาหาร / เบรก</label>
                <select
                  id="edit-add-food"
                  value={newItemCode}
                  onChange={(e) => setNewItemCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#e4e2ea] bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#582c83]"
                >
                  {foodCatalogList.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.name} ({f.unitPrice.toLocaleString()} บาท/{f.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24 space-y-1">
                <label htmlFor="edit-add-food-qty" className="block text-xs font-bold text-[#1e1e24]">จำนวน</label>
                <input
                  id="edit-add-food-qty"
                  type="number"
                  min={1}
                  max={2000}
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[#e4e2ea] bg-white text-center text-sm font-bold"
                />
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#f5f0fa] hover:bg-[#ede5f7] border border-[#582c83]/30 text-[#582c83] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                เพิ่ม
              </button>
            </div>
          </fieldset>

          {/* Live Price Preview */}
          <div className="p-4 rounded-2xl bg-[#f5f0fa] border border-[#582c83]/20 text-xs sm:text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-[#595963]">ค่าห้อง ({preview.tierLabel} × {daysTotal} วัน)</span>
              <span className="font-bold text-[#1e1e24] tabular-nums">{(preview.roomFeePerDay * daysTotal).toLocaleString()} บาท</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#595963]">เงินมัดจำ (คืนหลังจบงาน แยกจากยอดรวม)</span>
              <span className="font-bold text-[#1e1e24] tabular-nums">{preview.deposit.toLocaleString()} บาท</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#595963]">ค่าอาหาร/เบรก ({preview.foodPerDay.toLocaleString()} × {daysTotal} วัน)</span>
              <span className="font-bold text-[#1e1e24] tabular-nums">{(preview.foodPerDay * daysTotal).toLocaleString()} บาท</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#582c83]/20 text-sm sm:text-base font-black text-[#582c83]">
              <span>ยอดรวมทั้งสิ้น (ไม่รวมเงินมัดจำ)</span>
              <span className="tabular-nums">{preview.grandTotal.toLocaleString()} บาท</span>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-[#e6e2ea] bg-[#faf7fd] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-[#e6e2ea] text-sm font-bold text-[#1e1e24] hover:bg-gray-50 cursor-pointer disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {isSaving ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
          </button>
        </div>
      </form>
    </div>
  );
}
