"use client";

import { useEffect, useState } from "react";
import { CreateBookingPayload, FoodItemCatalog, FOOD_CATALOG, TableLayout, MeetingType, OnlineMeetingPlatform, LayoutImageAttachment } from "./types";

export type InvoiceBranchType = "" | "head" | "branch" | "none";

/** Branch text sent to the API: "สำนักงานใหญ่", the branch number, or null when the organization has no branch. */
export function resolveInvoiceBranch(f: Pick<BookingFormData, "invoice_branch_type" | "invoice_branch">): string | null {
  if (f.invoice_branch_type === "head") return "สำนักงานใหญ่";
  if (f.invoice_branch_type === "branch") return f.invoice_branch.trim() || null;
  return null;
}

/** Branch choice is answered (and a branch number is given when "branch" is chosen). */
export function isInvoiceBranchAnswered(f: Pick<BookingFormData, "invoice_branch_type" | "invoice_branch">): boolean {
  if (f.invoice_branch_type === "") return false;
  return f.invoice_branch_type !== "branch" || f.invoice_branch.trim() !== "";
}

export interface BookingFormData {
  request_key: string;
  /** request_key of the last submit attempt; editing after it gets a new key */
  submitted_key?: string;
  // Step 1
  activity_name: string;
  project_name: string;
  coordinator_name: string;
  coordinator_phone: string;
  coordinator_line_id: string;
  organization_name: string;
  coordinator_email: string;
  wants_invoice: boolean;
  invoice_name: string;
  invoice_address: string;
  invoice_tax_id: string;
  invoice_branch_type: InvoiceBranchType; // "" = not answered yet
  invoice_branch: string; // branch number, used only when invoice_branch_type = "branch"
  setup_time: string;   // HH:mm, "" = no setup/rehearsal time
  setup_days_before: number; // 0 = event day, 1-2 = calendar days before the event day (used with setup_time)
  online_platform: "" | OnlineMeetingPlatform; // "" = no online meeting
  online_platform_other: string; // platform name when online_platform = "other"
  online_url: string;            // optional https:// link
  meeting_type: MeetingType;
  attendees_count: number;
  staff_count: number;
  room_id: string;
  booking_date: string; // YYYY-MM-DD
  multi_day: boolean;   // consecutive days, same time window each day
  end_date: string;     // YYYY-MM-DD, last day when multi_day
  start_time: string;   // HH:mm
  end_time: string;     // HH:mm

  // Step 2
  table_layout: TableLayout;
  vvip_seats: number;
  vip_seats: number;
  equipment_items: string[];
  equipment_quantities?: Record<string, number>;
  equipment_other: string;
  equipment_notes: string;
  layout_images: LayoutImageAttachment[];

  // Step 3 (Lunch)
  wants_lunch: boolean;
  lunch_items: Record<string, number>;
  diet_halal: number;
  diet_vegetarian: number;
  diet_jay: number;
  diet_allergy: number;
  diet_allergy_note: string;

  // Step 4 (Snacks)
  wants_snacks: boolean;
  snack_items: Record<string, number>;
  snack_time_morning: string;   // HH:mm or ""
  snack_time_afternoon: string; // HH:mm or ""

  // Multi-day only: when per_day_menu is on, day_menus[i] is the menu of day i+1
  // (the four fields above stay as the shared menu used when it is off).
  per_day_menu: boolean;
  day_menus: DayMenuForm[];

  // Step 5: consent. Never restored from the saved draft (must be re-confirmed each visit).
  accept_terms: boolean;
  accept_pdpa: boolean;
}

/** Food choices (lunch + snacks) of one booked day. */
export interface DayMenuForm {
  wants_lunch: boolean;
  lunch_items: Record<string, number>;
  wants_snacks: boolean;
  snack_items: Record<string, number>;
}

const STORAGE_KEY = "suan_dusit_booking_draft_v1";

export function getDefaultFormData(): BookingFormData {
  // Generate random UUID for request_key
  const reqKey = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `req_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  // Default date to tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split("T")[0];

  return {
    request_key: reqKey,
    activity_name: "",
    project_name: "",
    coordinator_name: "",
    coordinator_phone: "",
    coordinator_line_id: "",
    organization_name: "",
    coordinator_email: "",
    wants_invoice: false,
    invoice_name: "",
    invoice_address: "",
    invoice_tax_id: "",
    invoice_branch_type: "none",
    invoice_branch: "",
    setup_time: "",
    setup_days_before: 0,
    online_platform: "",
    online_platform_other: "",
    online_url: "",
    meeting_type: "seminar",
    attendees_count: 50,
    staff_count: 5,
    room_id: "floor2",
    booking_date: tomorrowStr,
    multi_day: false,
    end_date: tomorrowStr,
    start_time: "09:00",
    end_time: "12:00",
    table_layout: "theater",
    vvip_seats: 0,
    vip_seats: 0,
    equipment_items: [],
    equipment_quantities: { projector: 1, microphone: 1, computer: 1, name_plates: 10 },
    equipment_other: "",
    equipment_notes: "",
    layout_images: [],
    wants_lunch: false,
    lunch_items: {},
    diet_halal: 0,
    diet_vegetarian: 0,
    diet_jay: 0,
    diet_allergy: 0,
    diet_allergy_note: "",
    wants_snacks: false,
    snack_items: {},
    snack_time_morning: "",
    snack_time_afternoon: "",
    per_day_menu: false,
    day_menus: [],
    accept_terms: false,
    accept_pdpa: false,
  };
}

export function useBookingStore() {
  const [formData, setFormData] = useState<BookingFormData>(getDefaultFormData);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setFormData({
          ...getDefaultFormData(),
          ...parsed,
          accept_terms: false,
          accept_pdpa: false,
          equipment_quantities: {
            ...getDefaultFormData().equipment_quantities,
            ...(parsed.equipment_quantities || {}),
          },
        });
      }
    } catch {
      // ignore
    }
    setIsLoaded(true);
  }, []);

  const updateFormData = (patch: Partial<BookingFormData>) => {
    setFormData((prev) => {
      const next = { ...prev, ...patch };
      // Edited after a submit attempt -> new request: the old key would return the earlier booking
      if (prev.submitted_key === prev.request_key && Object.keys(patch).some((k) => k !== "submitted_key")) {
        next.request_key = crypto.randomUUID();
      }
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetFormData = () => {
    const fresh = getDefaultFormData();
    setFormData(fresh);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return {
    formData,
    updateFormData,
    resetFormData,
    isLoaded,
  };
}

// Convert form date and time to Bangkok UTC epoch seconds
export function toEpochSeconds(dateStr: string, timeStr: string): number {
  // Asia/Bangkok is UTC+7
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hours, minutes] = timeStr.split(":").map(Number);
  // UTC time = Bangkok time - 7 hours
  const utcDate = new Date(Date.UTC(year, month - 1, day, hours - 7, minutes, 0));
  return Math.floor(utcDate.getTime() / 1000);
}

export interface EquipmentOption {
  id: string;
  name: string;
  label: string;
  hasQty: boolean;
  unit?: string;
}

export const EQUIPMENT_OPTIONS: EquipmentOption[] = [
  { id: "projector", name: "โปรเจ็คเตอร์", label: "โปรเจ็คเตอร์ (Projector)", hasQty: true },
  { id: "microphone", name: "ไมโครโฟน", label: "ไมโครโฟน (Microphone)", hasQty: true },
  { id: "sound_system", name: "เครื่องเสียง", label: "เครื่องเสียง (Sound System)", hasQty: false },
  { id: "computer", name: "คอมพิวเตอร์", label: "คอมพิวเตอร์ (Computer)", hasQty: true },
  { id: "wifi", name: "Wi-Fi", label: "Wi-Fi อินเทอร์เน็ต", hasQty: false, unit: "บัญชี" },
  // Ceremony equipment
  { id: "podium", name: "แท่นบรรยาย", label: "แท่นบรรยาย (Podium)", hasQty: false },
  { id: "stage", name: "เวที", label: "เวที (Stage)", hasQty: false },
  { id: "backdrop", name: "ฉากหลัง/Backdrop", label: "ฉากหลัง/Backdrop", hasQty: false },
  { id: "name_plates", name: "ป้ายชื่อตั้งโต๊ะ", label: "ป้ายชื่อตั้งโต๊ะ (Name plates)", hasQty: true },
  { id: "livestream", name: "ไลฟ์สตรีม", label: "ไลฟ์สตรีม (Live streaming)", hasQty: false },
];

export function formatEquipmentItems(
  items: string[],
  quantities?: Record<string, number>
): string[] {
  return (items || []).map((val) => {
    const opt = EQUIPMENT_OPTIONS.find(
      (o) => o.id === val || o.label === val || o.name === val || val.startsWith(o.name)
    );
    if (!opt) return val;
    if (opt.hasQty) {
      const qty = Math.max(1, quantities?.[opt.id] ?? 1);
      return `${opt.name} (${qty})`;
    }
    if (opt.unit) {
      const rawQty = quantities?.[opt.id];
      if (typeof rawQty === "number" && Number.isFinite(rawQty) && rawQty >= 1) {
        return `${opt.name} (${Math.floor(rawQty)} ${opt.unit})`;
      }
    }
    return opt.name;
  });
}
