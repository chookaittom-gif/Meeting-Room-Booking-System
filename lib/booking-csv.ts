import { groupFoodTotal } from "@/lib/day-menu";
import { formatSnackTimes } from "@/lib/booking-extras";
import { bookingGrandTotal, formatCateringText } from "@/lib/line-service";

const STATUS_LABELS: Record<string, string> = {
  pending: "รอการอนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิก",
};

const HEADERS = [
  "รหัสจอง", "สถานะ", "ห้อง", "วันที่เริ่ม", "วันที่สิ้นสุด", "เวลา", "จำนวนวัน", "ชื่อกิจกรรม", "โครงการ",
  "หน่วยงาน", "ผู้ประสานงาน", "เบอร์โทร", "รายการอาหาร", "เวลาเสิร์ฟอาหารว่าง", "ค่าอาหาร (บาท)", "ค่าห้อง (บาท)", "ยอดรวม (บาท)",
];

/** Quoted text cell. A leading = + - @ would run as a formula in Excel, so it gets an apostrophe. */
function text(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Digits-only numbers keep their leading zero in Excel when written as ="0812345678". */
function phone(value: string): string {
  return /^0\d+$/.test(value) ? `="${value}"` : text(value);
}

const bangkok = (epoch: number) => new Date((epoch + 7 * 3600) * 1000).toISOString();

/** UTF-8 CSV with BOM so Excel reads Thai. One row per booking (a multi-day group is one booking). */
export function bookingsToCsv(bookings: any[]): string {
  const rows = bookings.map((b) => {
    const days = b.days_total ?? 1;
    return [
      text(b.booking_code),
      text(STATUS_LABELS[b.status] ?? b.status),
      text(b.room_name),
      bangkok(b.starts_at).slice(0, 10),
      bangkok(b.last_starts_at ?? b.starts_at).slice(0, 10),
      text(`${bangkok(b.starts_at).slice(11, 16)}-${bangkok(b.ends_at).slice(11, 16)}`),
      days,
      text(b.activity_name),
      text(b.project_name),
      text(b.organization_name),
      text(b.coordinator_name),
      phone(b.coordinator_phone ?? ""),
      text(formatCateringText(b)),
      text(formatSnackTimes(b)),
      groupFoodTotal(b),
      (b.room_fee_thb ?? 0) * days,
      bookingGrandTotal(b),
    ].join(",");
  });
  return "﻿" + [HEADERS.map(text).join(","), ...rows].join("\r\n") + "\r\n";
}
