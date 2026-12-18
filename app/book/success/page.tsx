"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Home } from "lucide-react";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import { formatSetupTime } from "@/lib/booking-extras";
import { getRoomName, resolveRoomRateTier } from "@/lib/types";
import { CoordinatorContactCard } from "@/app/components/CoordinatorContactCard";

export default function BookingSuccessPage() {
  const [booking, setBooking] = useState<any>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("last_booking_success");
      if (saved) {
        setBooking(JSON.parse(saved));
      }
    } catch {
      // ignore
    }
  }, []);

  const days: number = booking?.days_total > 1 ? booking.days_total : 1;
  const isHalfDay = booking?.starts_at && booking?.ends_at ? resolveRoomRateTier(booking.ends_at - booking.starts_at) === "half_day" : false;
  const tierLabel = isHalfDay ? "ครึ่งวัน" : "เต็มวัน";
  const hasRoomFee = typeof booking?.room_fee_thb === "number" && booking.room_fee_thb > 0;
  const roomFeeTotal = (booking?.room_fee_thb || 0) * days;
  const depositTotal = booking?.deposit_thb || 0; // deposit is charged once
  // Food is stored per day; the API sends the sum of every day's own total (menus may differ per day).
  const foodTotal: number = typeof booking?.group_food_total_thb === "number" ? booking.group_food_total_thb : (booking?.total_price_thb || 0) * days;
  const grandTotal = roomFeeTotal + foodTotal;

  return (
    <div className="w-full max-w-xl mx-auto py-8 text-center space-y-6">
      <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-3xl border border-emerald-200 flex items-center justify-center mx-auto shadow-sm">
        <span className="t-success-check" data-state="in" aria-hidden="true">
          <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="m9 12 2 2 4-4" />
          </svg>
        </span>
      </div>

      <div className="space-y-2">
        <span className="inline-block px-3.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300">
          สถานะ: รอการอนุมัติ (Pending)
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-balance text-[#1e1e24] tracking-tight">ส่งคำขอจองห้องประชุมเรียบร้อยแล้ว</h1>
        <p className="text-sm text-[#595963] max-w-md mx-auto leading-relaxed">
          ระบบได้บันทึกคำขอจองห้องประชุมของท่านแล้ว และช่วงเวลาดังกล่าวจะถูกกันไว้ในระบบ เจ้าหน้าที่จะตรวจสอบและดำเนินการอนุมัติต่อไป
        </p>
      </div>

      {booking && (
        <div className="bg-white/90 backdrop-blur-2xl rounded-3xl border border-white/80 p-6 sm:p-7 text-left space-y-3 shadow-[0_16px_48px_rgba(88,44,131,0.06)]">
          <div className="flex items-center justify-between pb-3 border-b border-[#e6e2ea]">
            <span className="text-xs text-[#595963] font-medium">รหัสอ้างอิงการจอง:</span>
            <span className="font-mono font-bold text-base text-[#582c83] bg-[#f5f0fa] border border-[#582c83]/15 px-3 py-1 rounded-xl">
              {booking.booking_code}
            </span>
          </div>

          <div className="text-xs text-[#595963] space-y-1.5 font-medium">
            <p><strong className="text-[#1e1e24]">กิจกรรม:</strong> {booking.activity_name}</p>
            {booking.organization_name && (
              <p><strong className="text-[#1e1e24]">หน่วยงาน:</strong> {booking.organization_name}</p>
            )}
            <p><strong className="text-[#1e1e24]">ห้อง:</strong> {getRoomName(booking.room_id)}</p>
            {booking.starts_at && (
              <p><strong className="text-[#1e1e24]">วัน-เวลา:</strong> <span className="text-[#582c83] font-semibold">
                {formatThaiEpochDate(booking.starts_at)}
                {days > 1 ? ` – ${formatThaiEpochDate(booking.starts_at + (days - 1) * 86400)} (${days} วัน)` : ""}{" "}
                ({formatThaiEpochTime(booking.starts_at)} – {formatThaiEpochTime(booking.ends_at)}{days > 1 ? " ทุกวัน" : ""})
              </span></p>
            )}
            {booking.setup_starts_at && (
              <p><strong className="text-[#1e1e24]">เข้าจัดเตรียม/ซ้อม:</strong> {formatSetupTime(booking)}</p>
            )}
            {booking.snack_times && (
              <p><strong className="text-[#1e1e24]">เสิร์ฟอาหารว่าง:</strong> {booking.snack_times}</p>
            )}

            {hasRoomFee ? (
              <div className="pt-2 mt-2 border-t border-[#e6e2ea] space-y-1">
                <p><strong className="text-[#1e1e24]">{days > 1 ? `ค่าห้อง (${tierLabel} ${booking.room_fee_thb.toLocaleString()} × ${days} วัน):` : `ค่าห้อง (${tierLabel}):`}</strong> <span className="font-bold text-[#1e1e24]">{roomFeeTotal.toLocaleString()} บาท</span></p>
                <p><strong className="text-amber-900">เงินมัดจำการจองห้อง:</strong> <span className="font-bold text-amber-800">{depositTotal.toLocaleString()} บาท{days > 1 ? " (ครั้งเดียว)" : ""}</span></p>
                {foodTotal > 0 && (
                  <p><strong className="text-[#1e1e24]">ค่าอาหารและเครื่องดื่ม:</strong> {foodTotal.toLocaleString()} บาท</p>
                )}
                <p className="pt-1 border-t border-dashed border-[#e6e2ea]"><strong className="text-[#1e1e24]">ยอดรวมทั้งสิ้น (รวม VAT):</strong> <span className="text-[#582c83] font-black text-sm">{grandTotal.toLocaleString()} บาท</span></p>
              </div>
            ) : (
              <p><strong className="text-[#1e1e24]">ยอดรวมทั้งสิ้น (รวม VAT):</strong> <span className="text-[#582c83] font-black">{foodTotal.toLocaleString()} บาท</span></p>
            )}
          </div>
        </div>
      )}

      <CoordinatorContactCard variant="compact" className="text-left" />

      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 text-left text-xs sm:text-sm text-amber-900 space-y-1.5">
        <p className="font-bold">ขั้นตอนต่อไป</p>
        <ul className="list-disc pl-5 space-y-1 leading-relaxed">
          <li>เจ้าหน้าที่จะตรวจสอบคำขอและติดต่อกลับภายใน 1 วันทำการ ทาง LINE หรือโทรศัพท์ตามข้อมูลที่ท่านให้ไว้</li>
          <li>เจ้าหน้าที่จะแจ้งวิธีการและกำหนดเวลาชำระเงินมัดจำให้ท่านเมื่อติดต่อกลับ (กรณีมีค่าใช้จ่าย)</li>
          <li>หากต้องการแก้ไขหรือยกเลิกการจอง กรุณาแจ้งเจ้าหน้าที่พร้อมรหัสอ้างอิงการจอง</li>
          <li>
            ตรวจสอบสถานะได้ที่{" "}
            <Link
              href={booking?.booking_code ? `/status?code=${encodeURIComponent(booking.booking_code)}` : "/status"}
              className="font-bold underline relative before:absolute before:-inset-3.5 before:content-['']"
            >
              หน้าเช็กสถานะการจอง
            </Link>{" "}
            โดยใช้รหัสอ้างอิงและเลข 4 ตัวท้ายของเบอร์โทร
          </li>
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
        <Link
          href="/"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] text-white font-bold text-sm touch-target transition-[transform,box-shadow,background-color] duration-150 shadow-[0_4px_16px_rgba(88,44,131,0.22)] border border-white/20 active:scale-95"
        >
          <Home className="w-4 h-4" />
          กลับสู่หน้าหลัก / ดูปฏิทิน
        </Link>
        <Link
          href="/book"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl border border-[#e6e2ea] bg-white hover:bg-gray-50 text-[#1e1e24] font-bold text-sm touch-target transition-[transform,background-color] duration-150 shadow-2xs active:scale-95"
        >
          จองรายการอื่นเพิ่มเติม
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
