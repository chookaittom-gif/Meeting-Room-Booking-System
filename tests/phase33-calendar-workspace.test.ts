import { describe, it, expect, beforeEach, vi, onTestFinished } from "vitest";
import { NextRequest } from "next/server";
import { createMemoryD1Database, applyAllMigrations, useLegacyPending } from "./sqlite-d1-adapter";
import { setTestDatabase } from "../lib/db";
import { GET } from "../app/api/calendar/route";
import { GET as GET_ADMIN_BOOKINGS } from "../app/api/admin/bookings/route";
import { createBookingAtomic, updateBookingStatus } from "../lib/booking-service";
import { createSessionToken } from "./session";
import {
  bangkokDateToStartEpoch,
  computeRoomFreeSlotsForDay,
  computeVisibleHourRange,
  getWeekDateStrs,
  isRoomFreeInRange,
  layoutOverlappingEvents,
} from "../lib/calendar-rooms";
import type { PublicCalendarEvent } from "../lib/types";

function makeEv(
  id: string,
  room_id: string,
  dateStr: string,
  startHH: number,
  startMM: number,
  endHH: number,
  endMM: number,
  status: PublicCalendarEvent["status"] = "approved"
): PublicCalendarEvent {
  const base = bangkokDateToStartEpoch(dateStr);
  return {
    id,
    booking_code: `MTG-${id}`,
    room_id,
    room_name: room_id,
    activity_name: `กิจกรรม ${id}`,
    starts_at: base + (startHH * 60 + startMM) * 60,
    ends_at: base + (endHH * 60 + endMM) * 60,
    status,
  };
}

describe("Phase 33: Calendar Workspace API & Helper Tests", () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    useLegacyPending(db);
    setTestDatabase(db);
  });

  it("returns events overlapping from/to across month boundary and omits PII", async () => {
    // Fixed dates below, so pin the clock before them or they become past bookings.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T00:00:00+07:00"));
    onTestFinished(() => void vi.useRealTimers());
    // 2026-12-30 09:00-12:00 BKK and 2027-01-02 13:00-16:00 BKK
    const d1 = bangkokDateToStartEpoch("2026-12-30");
    const d2 = bangkokDateToStartEpoch("2027-01-02");
    const dOutside = bangkokDateToStartEpoch("2027-01-10");

    await createBookingAtomic(db, {
      request_key: "p33-req-1",
      room_id: "floor7",
      activity_name: "ประชุมปลายปี",
      coordinator_name: "ผู้ประสานงาน ลับสุดยอด",
      coordinator_phone: "0891112222",
      coordinator_line_id: "secret_line",
      meeting_type: "internal",
      attendees_count: 80,
      staff_count: 5,
      table_layout: "theater",
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: d1 + 9 * 3600,
      ends_at: d1 + 12 * 3600,
      items: [],
    });

    await createBookingAtomic(db, {
      request_key: "p33-req-2",
      room_id: "floor2",
      activity_name: "ประชุมต้นปี",
      coordinator_name: "อีกคน ลับมาก",
      coordinator_phone: "0893334444",
      meeting_type: "seminar",
      attendees_count: 40,
      staff_count: 2,
      table_layout: "classroom",
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: d2 + 13 * 3600,
      ends_at: d2 + 16 * 3600,
      items: [],
    });

    await createBookingAtomic(db, {
      request_key: "p33-req-3",
      room_id: "teak",
      activity_name: "งานนอกช่วง",
      coordinator_name: "บุคคลภายนอก",
      coordinator_phone: "0895556666",
      meeting_type: "internal",
      attendees_count: 10,
      staff_count: 0,
      table_layout: "boardroom",
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: dOutside + 9 * 3600,
      ends_at: dOutside + 11 * 3600,
      items: [],
    });

    const req = new NextRequest("http://localhost:3000/api/calendar?from=2026-12-27&to=2027-01-02");
    const res = await GET(req);
    const data = (await res.json()) as { success: boolean; events: Record<string, unknown>[] };

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.events).toHaveLength(2);
    expect(data.events.map((e) => e.activity_name)).toEqual(["ประชุมปลายปี", "ประชุมต้นปี"]);

    for (const ev of data.events) {
      expect(ev.coordinator_name).toBeUndefined();
      expect(ev.coordinator_phone).toBeUndefined();
      expect(ev.coordinator_line_id).toBeUndefined();
      expect(ev.total_price_thb).toBeUndefined();
    }
  });

  it("rejects invalid from/to dates, inverted ranges, and spans over 93 days with 400", async () => {
    const cases = [
      "http://localhost:3000/api/calendar?from=2026-12-30",
      "http://localhost:3000/api/calendar?from=2026-02-31&to=2026-03-01",
      "http://localhost:3000/api/calendar?from=2026-12-25&to=2026-12-20",
      "http://localhost:3000/api/calendar?from=2026-01-01&to=2026-05-01",
    ];
    for (const url of cases) {
      const res = await GET(new NextRequest(url));
      expect(res.status).toBe(400);
    }
  });

  it("preserves existing ?month=YYYY-MM behavior and status filtering", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T00:00:00+07:00"));
    onTestFinished(() => { vi.useRealTimers(); });
    const start = bangkokDateToStartEpoch("2026-12-24") + 9 * 3600;
    const { booking } = await createBookingAtomic(db, {
      request_key: "p33-month-1",
      room_id: "aviation4",
      activity_name: "งานเดือนธันวาคม",
      coordinator_name: "ผู้จัด",
      coordinator_phone: "0812345678",
      meeting_type: "internal",
      attendees_count: 20,
      staff_count: 0,
      table_layout: "boardroom",
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: start,
      ends_at: start + 2 * 3600,
      items: [],
    });
    await updateBookingStatus(db, booking.id, "pending", "approved", "admin_chookait");

    const res = await GET(new NextRequest("http://localhost:3000/api/calendar?month=2026-12&status=approved"));
    const data = (await res.json()) as { success: boolean; events: PublicCalendarEvent[] };
    expect(res.status).toBe(200);
    expect(data.events).toHaveLength(1);
    expect(data.events[0].activity_name).toBe("งานเดือนธันวาคม");
  });

  it("computes free slots inside 08:30–16:30 and ignores rejected/cancelled bookings", () => {
    const date = "2026-12-22";

    // Empty day -> full 08:30-16:30 free
    expect(computeRoomFreeSlotsForDay([], "floor7", date)).toEqual([{ startMin: 510, endMin: 990 }]);

    // Morning approved + afternoon cancelled -> afternoon stays free
    const events = [
      makeEv("1", "floor7", date, 8, 30, 12, 0, "approved"),
      makeEv("2", "floor7", date, 13, 0, 16, 30, "cancelled"),
      makeEv("3", "floor7", date, 14, 0, 15, 0, "rejected"),
    ];
    expect(computeRoomFreeSlotsForDay(events, "floor7", date)).toEqual([{ startMin: 720, endMin: 990 }]);
    expect(isRoomFreeInRange(events, "floor7", date, 780, 900)).toBe(true);
    expect(isRoomFreeInRange(events, "floor7", date, 600, 660)).toBe(false);

    // Multi-booking gap >= 30 mins kept, gap < 30 mins dropped
    const multi = [
      makeEv("a", "floor2", date, 8, 30, 10, 0, "approved"),
      makeEv("b", "floor2", date, 10, 15, 12, 0, "pending"), // 15 min gap ignored
      makeEv("c", "floor2", date, 13, 0, 15, 0, "approved"), // 60 min gap kept
    ];
    expect(computeRoomFreeSlotsForDay(multi, "floor2", date)).toEqual([
      { startMin: 720, endMin: 780 },
      { startMin: 900, endMin: 990 },
    ]);
  });

  it("assigns side-by-side columns for overlapping events", () => {
    const layout = layoutOverlappingEvents([
      { id: "a", startMin: 540, endMin: 660 },
      { id: "b", startMin: 600, endMin: 720 },
      { id: "c", startMin: 660, endMin: 780 }, // reuses column 0 after a ends
      { id: "d", startMin: 900, endMin: 960 }, // isolated cluster
    ]);
    expect(layout.a).toEqual({ col: 0, totalCols: 2 });
    expect(layout.b).toEqual({ col: 1, totalCols: 2 });
    expect(layout.c).toEqual({ col: 0, totalCols: 2 });
    expect(layout.d).toEqual({ col: 0, totalCols: 1 });
  });

  it("returns Sunday-Saturday week dates and auto-expands visible hour range for overtime", () => {
    // 2026-12-21 is Monday
    expect(getWeekDateStrs("2026-12-21")).toEqual([
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
    ]);

    expect(computeVisibleHourRange([], ["2026-12-21"])).toEqual({ startHour: 7, endHour: 21 });

    const overtime = [
      makeEv("early", "floor7", "2026-12-21", 6, 0, 8, 0, "approved"),
      makeEv("late", "floor2", "2026-12-21", 18, 0, 22, 30, "approved"),
    ];
    expect(computeVisibleHourRange(overtime, ["2026-12-21"])).toEqual({ startHour: 6, endHour: 23 });
  });

  it("admin /api/admin/bookings?view=calendar requires auth, validates dates, and returns coordinator/org details", async () => {
    // 1. Unauthenticated -> 401
    const unauthRes = await GET_ADMIN_BOOKINGS(
      new NextRequest("http://localhost:3000/api/admin/bookings?view=calendar&from=2026-12-20&to=2026-12-26")
    );
    expect(unauthRes.status).toBe(401);

    const token = await createSessionToken({ adminId: "admin-p33", username: "admin_p33", displayName: "ผู้ดูแลทดสอบ", role: "admin" });
    const headers = { cookie: `admin_session=${token}` };

    // 2. Invalid date / range > 93 days -> 400
    const badRes1 = await GET_ADMIN_BOOKINGS(
      new NextRequest("http://localhost:3000/api/admin/bookings?view=calendar&from=2026-02-31&to=2026-03-01", { headers })
    );
    expect(badRes1.status).toBe(400);

    const badRes2 = await GET_ADMIN_BOOKINGS(
      new NextRequest("http://localhost:3000/api/admin/bookings?view=calendar&from=2026-01-01&to=2026-05-01", { headers })
    );
    expect(badRes2.status).toBe(400);

    // 3. Seed booking with coordinator + organization
    const d = bangkokDateToStartEpoch("2026-12-22");
    // Fixed dates below: create the booking "before" them so the past-date check never expires this test.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T00:00:00+07:00") });
    await createBookingAtomic(db, {
      request_key: "p33-admin-cal-1",
      room_id: "floor7",
      activity_name: "อบรมผู้ดูแลระบบ",
      organization_name: "คณะวิทยาการจัดการ",
      coordinator_name: "อาจารย์สมชาย",
      coordinator_phone: "0819998888",
      meeting_type: "internal",
      attendees_count: 50,
      staff_count: 5,
      table_layout: "classroom",
      vvip_seats: 0,
      vip_seats: 0,
      starts_at: d + 9 * 3600,
      ends_at: d + 12 * 3600,
      items: [],
    });

    vi.useRealTimers();

    const okRes = await GET_ADMIN_BOOKINGS(
      new NextRequest("http://localhost:3000/api/admin/bookings?view=calendar&from=2026-12-20&to=2026-12-26&room_id=floor7", { headers })
    );
    const okData = (await okRes.json()) as { success: boolean; bookings: Record<string, unknown>[] };
    expect(okRes.status).toBe(200);
    expect(okData.success).toBe(true);
    expect(okData.bookings).toHaveLength(1);
    expect(okData.bookings[0].coordinator_name).toBe("อาจารย์สมชาย");
    expect(okData.bookings[0].organization_name).toBe("คณะวิทยาการจัดการ");
    expect(okData.bookings[0].coordinator_phone).toBe("0819998888");
    expect(okData.bookings[0].lead_id).toBe(okData.bookings[0].id);

    // Search filter matches organization name
    const searchMiss = await GET_ADMIN_BOOKINGS(
      new NextRequest("http://localhost:3000/api/admin/bookings?view=calendar&from=2026-12-20&to=2026-12-26&search=ไม่มีหน่วยงานนี้", { headers })
    );
    const missData = (await searchMiss.json()) as { bookings: unknown[] };
    expect(missData.bookings).toHaveLength(0);
  });
});
