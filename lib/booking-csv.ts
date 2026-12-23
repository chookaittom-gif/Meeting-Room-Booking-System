import { groupFoodTotal } from "@/lib/day-menu";
import { formatSetupTime, formatSnackTimes, formatOnlineMeeting } from "@/lib/booking-extras";
import { bookingGrandTotal, formatCateringText } from "@/lib/line-service";

const STATUS_LABELS: Record<string, string> = {
  pending: "รอการอนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ยกเลิกการจอง",
  cancelled: "ยกเลิกการจอง",
};

const HEADERS = [
  "รหัสจอง", "สถานะ", "ห้อง", "วันที่เริ่ม", "วันที่สิ้นสุด", "เวลา", "เข้าจัดเตรียม", "จำนวนวัน", "ชื่อกิจกรรม", "โครงการ",
  "หน่วยงาน", "ผู้ประสานงาน", "เบอร์โทร", "ต้องการใบกำกับภาษี", "ชื่อบนใบกำกับภาษี", "เลขผู้เสียภาษี", "ที่อยู่บนใบกำกับภาษี",
  "รายการอาหาร", "เวลาเสิร์ฟอาหารว่าง", "ค่าอาหาร (บาท)", "ค่าห้อง (บาท)", "ยอดรวม (บาท)", "ประชุมออนไลน์",
];

/** Quoted text cell. A leading = + - @ would run as a formula in Excel, so it gets an apostrophe. */
function text(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Digits-only cells (phone, 13-digit tax IDs) stay verbatim in Excel when written as ="...". */
function digits(value: string): string {
  return /^\d+$/.test(value) ? `="${value}"` : text(value);
}

const bangkok = (epoch: number) => new Date((epoch + 7 * 3600) * 1000).toISOString();

/** UTF-8 CSV with BOM so Excel reads Thai. One row per booking (a multi-day group is one booking). */
export function bookingsToCsv(bookings: any[]): string {
  const rows = bookings.map((b) => {
    const days = b.days_total ?? 1;
    // Invoice cells stay empty unless the booker asked for one (มีค่า→โชว์), mirroring the admin modal's "ชื่อ (สาขา)".
    const inv = b.invoice_requested
      ? {
          name: `${b.invoice_name || ""}${b.invoice_branch ? ` (${b.invoice_branch})` : ""}`,
          tax: b.invoice_tax_id || "",
          addr: b.invoice_address || "",
        }
      : { name: "", tax: "", addr: "" };
    return [
      text(b.booking_code),
      text(STATUS_LABELS[b.status] ?? b.status),
      text(b.room_name),
      bangkok(b.starts_at).slice(0, 10),
      bangkok(b.last_starts_at ?? b.starts_at).slice(0, 10),
      text(`${bangkok(b.starts_at).slice(11, 16)}-${bangkok(b.ends_at).slice(11, 16)}`),
      text(formatSetupTime(b)),
      days,
      text(b.activity_name),
      text(b.project_name),
      text(b.organization_name),
      text(b.coordinator_name),
      digits(b.coordinator_phone ?? ""),
      text(b.invoice_requested ? "ใช่" : ""),
      text(inv.name),
      digits(inv.tax),
      text(inv.addr),
      text(formatCateringText(b)),
      text(formatSnackTimes(b)),
      groupFoodTotal(b),
      (b.room_fee_thb ?? 0) * days,
      bookingGrandTotal(b),
      text(formatOnlineMeeting(b)),
    ].join(",");
  });
  return "﻿" + [HEADERS.map(text).join(","), ...rows].join("\r\n") + "\r\n";
}
