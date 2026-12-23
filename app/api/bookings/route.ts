import { NextRequest, NextResponse } from "next/server";
import { getD1Database } from "@/lib/db";
import {
  createBookingAtomic,
  BookingConflictError,
  ValidationError,
} from "@/lib/booking-service";
import { sendLineApprovedNotification, attachGroupMenus } from "@/lib/line-service";
import { sendTelegramApprovedNotification } from "@/lib/telegram-service";
import { sendBookingReceivedEmail } from "@/lib/email-service";
import { CreateBookingPayload, isValidEmail } from "@/lib/types";
import { TERMS_VERSION } from "@/lib/terms";
import { formatSnackTimes } from "@/lib/booking-extras";
import { clientIdOf, hashClientKey, releaseAttempt, takeAttempt } from "@/lib/rate-limit";

const MAX_BOOKINGS_PER_HOUR = 20; // per address

export async function POST(req: NextRequest) {
  try {
    // Malformed JSON falls through to the validation below (400), not the generic 500.
    const body = (await req.json().catch(() => null)) as CreateBookingPayload;

    const db = await getD1Database();
    if (!db) {
      return NextResponse.json(
        { error: "ระบบฐานข้อมูลไม่พร้อมใช้งาน" },
        { status: 500 }
      );
    }

    // Public form: organization name, valid email, and terms/PDPA are required
    if (typeof body?.organization_name !== "string" || !body.organization_name.trim()) {
      throw new ValidationError("จำเป็นต้องระบุชื่อหน่วยงาน/องค์กร");
    }

    const email = typeof body?.coordinator_email === "string" ? body.coordinator_email.trim() : "";
    if (!email || !isValidEmail(email)) {
      throw new ValidationError("กรุณากรอกอีเมลที่ถูกต้องสำหรับรับข้อมูลยืนยันการจอง");
    }

    // Public form: terms + PDPA must be accepted. Acceptance time/version are set here, never taken from the client.
    if (body?.accept_terms !== true) {
      throw new ValidationError("กรุณายอมรับเงื่อนไขการจองและนโยบายข้อมูลส่วนบุคคลก่อนส่งคำขอ");
    }
    body.terms_accepted_at = Math.floor(Date.now() / 1000);
    body.terms_version = TERMS_VERSION;

    // Only bookings that are actually created count against the limit
    const attempt = await takeAttempt(db, `book:${await hashClientKey(clientIdOf(req.headers))}`, 3600);
    if (attempt.count > MAX_BOOKINGS_PER_HOUR) {
      return NextResponse.json(
        { error: "ส่งคำขอจองจำนวนมากเกินไป กรุณารอสักครู่หรือติดต่อผู้ดูแล", code: "RATE_LIMITED" },
        { status: 429, headers: { "Retry-After": String(attempt.retryAfterSec) } }
      );
    }
    const { booking, isExisting } = await createBookingAtomic(db, body).catch(async (err) => {
      await releaseAttempt(db, attempt);
      throw err;
    });
    if (isExisting) await releaseAttempt(db, attempt);
    // Multi-day: food differs per day, so the group total is the sum of every day's own total.
    const withMenus: { id: string; days_total?: number; booking_group_id?: string | null; group_food_total_thb?: number } = { ...booking };
    try {
      await attachGroupMenus(db, withMenus);
    } catch (menuErr) {
      console.error("Group menu totals failed (falling back to day-1 x days):", menuErr);
    }

    // Booking is approved on creation: notify once (all non-blocking)
    if (!isExisting) {
      try {
        await sendLineApprovedNotification(db, booking.id);
      } catch (lineErr) {
        console.error("Non-blocking LINE notification failed:", lineErr);
      }
      await sendTelegramApprovedNotification(db, booking.id); // never throws
      await sendBookingReceivedEmail(db, booking.id, req.nextUrl?.origin); // never throws
    }

    return NextResponse.json({
      success: true,
      isExisting,
      booking: {
        id: booking.id,
        booking_code: booking.booking_code,
        status: booking.status,
        room_id: booking.room_id,
        activity_name: booking.activity_name,
        organization_name: booking.organization_name ?? null,
        setup_starts_at: booking.setup_starts_at ?? null,
        snack_times: formatSnackTimes(booking),
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        total_price_thb: booking.total_price_thb,
        group_food_total_thb: withMenus.group_food_total_thb ?? booking.total_price_thb * (booking.days_total ?? 1),
        room_fee_thb: booking.room_fee_thb,
        deposit_thb: booking.deposit_thb,
        day_index: booking.day_index ?? 1,
        days_total: booking.days_total ?? 1,
        created_at: booking.created_at,
      },
    });
  } catch (err: any) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json(
        { error: err.message, code: "CONFLICT", conflicts: err.conflicts },
        { status: 409 }
      );
    }
    if (err instanceof ValidationError) {
      return NextResponse.json(
        { error: err.message, code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }
    console.error("Booking creation error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการประมวลผลคำขอจอง" },
      { status: 500 }
    );
  }
}
