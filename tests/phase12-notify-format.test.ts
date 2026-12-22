import { describe, it, expect } from 'vitest';
import {
  BookingWithDetails,
  formatBookingSchedule,
  formatThaiDateTimeRange,
  formatCateringText,
  buildLineFlexMessage,
  buildLinePendingFlexMessage,
  calendarBookingUrl,
} from '../lib/line-service';
import { pendingText, approvedText } from '../lib/telegram-service';

const H = 3600;
const DAY = 86400;
// 2030-03-04 09:00 Bangkok = 02:00 UTC
const nine = Math.floor(Date.UTC(2030, 2, 4, 2, 0, 0) / 1000);

const base = (o: Partial<BookingWithDetails> = {}): BookingWithDetails => ({
  id: 'b1',
  booking_code: 'BK-203003-ABCD',
  room_id: 'floor7',
  activity_name: 'อบรมหลายวัน',
  coordinator_name: 'สุดา',
  coordinator_phone: '0891234567',
  meeting_type: 'seminar',
  attendees_count: 50,
  staff_count: 5,
  table_layout: 'classroom',
  vvip_seats: 0,
  vip_seats: 0,
  starts_at: nine,
  ends_at: nine + 3 * H,
  status: 'approved',
  total_price_thb: 1500,
  room_fee_thb: 30000,
  deposit_thb: 15000,
  items: [],
  ...o,
});

const multi = (o: Partial<BookingWithDetails> = {}) => base({ days_total: 3, day_index: 1, ...o });

describe('Phase 12: multi-day / overtime notification text', () => {
  it('12.20 single-day regular hours: schedule is exactly the old format', () => {
    expect(formatBookingSchedule(base())).toEqual(formatThaiDateTimeRange(nine, nine + 3 * H));
  });

  it('12.21 multi-day: date shows range + day count, time says every day', () => {
    const last = formatThaiDateTimeRange(nine + 2 * DAY, nine + 2 * DAY + 3 * H).dateStr;
    const { dateStr, timeStr } = formatBookingSchedule(multi());
    expect(dateStr).toContain(formatThaiDateTimeRange(nine, nine + 3 * H).dateStr);
    expect(dateStr).toContain(last);
    expect(dateStr).toContain('(3 วัน)');
    expect(timeStr).toContain('ทุกวัน');
  });

  it('12.22 overtime flag: after 16:30 or before 08:30 only; boundaries are regular', () => {
    const at = (h: number, m: number, endH: number, endM: number) => {
      const s = Math.floor(Date.UTC(2030, 2, 4, h - 7, m, 0) / 1000);
      const e = Math.floor(Date.UTC(2030, 2, 4, endH - 7, endM, 0) / 1000);
      return formatBookingSchedule(base({ starts_at: s, ends_at: e })).timeStr;
    };
    expect(at(15, 0, 17, 0)).toContain('นอกเวลาทำการ');
    expect(at(7, 0, 10, 0)).toContain('นอกเวลาทำการ');
    expect(at(8, 30, 16, 30)).not.toContain('นอกเวลาทำการ');
    expect(at(9, 0, 12, 0)).not.toContain('นอกเวลาทำการ');
  });

  it('12.23 Telegram pending + approved show range, day count, and grand total without breakdown', () => {
    for (const text of [pendingText(multi({ status: 'pending' })), approvedText(multi())]) {
      expect(text).toContain('(3 วัน)');
      expect(text).toContain('ทุกวัน');
      expect(text).toContain('94,500');
      expect(text).not.toContain('เงินมัดจำ');
    }
  });

  it('12.28 approved messages multiply the per-day food total by days and label items per day', () => {
    const b = multi({ items: [{ item_code: 'lunch_set', item_name: 'ชุดอาหาร', quantity: 50, subtotal: 1500 }] });
    const tg = approvedText(b);
    const flex = JSON.stringify(buildLineFlexMessage(b));
    for (const text of [tg, flex]) {
      expect(text).toContain('94,500'); // room 90,000 + food 4,500 (1,500 x 3 days)
      expect(text).toContain('ต่อวัน × 3 วัน');
    }
  });

  it('12.29 single-day approved message keeps the plain food total and item text', () => {
    const b = base({ items: [{ item_code: 'lunch_set', item_name: 'ชุดอาหาร', quantity: 50, subtotal: 1500 }] });
    for (const text of [approvedText(b), JSON.stringify(buildLineFlexMessage(b))]) {
      expect(text).toContain('31,500');
      expect(text).not.toContain('ต่อวัน');
    }
  });

  it('12.24 Telegram single-day text has no multi-day lines', () => {
    for (const text of [pendingText(base({ status: 'pending' })), approvedText(base())]) {
      expect(text).not.toContain('วัน)');
      expect(text).not.toContain('ทุกวัน');
      expect(text).not.toContain('90,000');
      expect(text).not.toContain('โครงการ:');
    }
  });

  it('12.24b Telegram omits optional verbose project_name (view on web instead)', () => {
    const withProject = base({ project_name: 'โครงการพัฒนาศักยภาพบุคลากร' });
    for (const text of [pendingText({ ...withProject, status: 'pending' }), approvedText(withProject)]) {
      expect(text).not.toContain('โครงการ:');
    }
  });

  it('12.25 Telegram overtime booking is flagged', () => {
    const s = Math.floor(Date.UTC(2030, 2, 4, 8, 0, 0) / 1000); // 15:00 Bangkok
    expect(approvedText(base({ starts_at: s, ends_at: s + 2 * H }))).toContain('นอกเวลาทำการ');
  });

  it('12.26 LINE pending + approved flex show range, day count, and grand total without breakdown', () => {
    for (const flex of [buildLinePendingFlexMessage(multi({ status: 'pending' })), buildLineFlexMessage(multi())]) {
      const json = JSON.stringify(flex);
      expect(json).toContain('(3 วัน)');
      expect(json).toContain('ทุกวัน');
      expect(json).toContain('94,500');
      expect(json).not.toContain('เงินมัดจำ');
    }
  });

  it('12.26b LINE flex omits verbose project_name (view on web instead)', () => {
    const withProject = { ...base(), project_name: 'โครงการพัฒนาศักยภาพบุคลากร' };
    for (const flex of [buildLinePendingFlexMessage({ ...withProject, status: 'pending' }), buildLineFlexMessage(withProject)]) {
      expect(JSON.stringify(flex)).not.toContain('โครงการ:');
    }
  });

  it('12.27 LINE single-day flex has no multi-day text', () => {
    for (const flex of [buildLinePendingFlexMessage(base({ status: 'pending' })), buildLineFlexMessage(base())]) {
      const json = JSON.stringify(flex);
      expect(json).not.toContain('วัน)');
      expect(json).not.toContain('ทุกวัน');
      expect(json).not.toContain('90,000');
    }
  });

  const withLunch = { items: [{ item_code: 'lunch_set', item_name: 'ชุดอาหาร', quantity: 50, subtotal: 1500 }] };

  it('12.40 single-day: total = room fee + food (deposit not added or itemized in chat)', () => {
    for (const text of [
      approvedText(base(withLunch)),
      JSON.stringify(buildLineFlexMessage(base(withLunch))),
      pendingText(base({ status: 'pending' })),
      JSON.stringify(buildLinePendingFlexMessage(base({ status: 'pending' }))),
    ]) {
      expect(text).toContain('฿31,500 (รวม VAT)');
      expect(text).not.toContain('เงินมัดจำ');
      expect(text).not.toContain('ค่าห้อง 1 วัน');
    }
  });

  it('12.41 multi-day: total = room fee x days + food x days', () => {
    for (const text of [approvedText(multi(withLunch)), JSON.stringify(buildLineFlexMessage(multi(withLunch)))]) {
      expect(text).toContain('฿94,500 (รวม VAT)');
      expect(text).not.toContain('ค่าห้อง 3 วัน');
    }
  });

  it('12.43 LINE pending and approved include both calendar and admin links in priority order', () => {
    const pending = buildLinePendingFlexMessage(base({ status: 'pending' })) as any;
    const pendingButtons = pending.contents.footer.contents.filter((c: any) => c.type === 'button');
    expect(pendingButtons).toHaveLength(2);
    expect(pendingButtons[0].action).toEqual({
      type: 'uri',
      label: 'ตรวจสอบและอนุมัติ',
      uri: 'https://meeting-room-booking-system.chookait-tom.workers.dev/admin?code=BK-203003-ABCD&openExternalBrowser=1',
    });
    expect(pendingButtons[1].action).toEqual({
      type: 'uri',
      label: 'ดูปฏิทินวันงาน',
      uri: 'https://meeting-room-booking-system.chookait-tom.workers.dev/calendar?date=2030-03-04&code=BK-203003-ABCD&open=1&openExternalBrowser=1',
    });

    const approved = buildLineFlexMessage(base()) as any;
    const approvedButtons = approved.contents.footer.contents.filter((c: any) => c.type === 'button');
    expect(approvedButtons).toHaveLength(2);
    expect(approvedButtons[0].action).toEqual({
      type: 'uri',
      label: 'ดูปฏิทินวันงาน',
      uri: 'https://meeting-room-booking-system.chookait-tom.workers.dev/calendar?date=2030-03-04&code=BK-203003-ABCD&open=1&openExternalBrowser=1',
    });
    expect(approvedButtons[1].action).toEqual({
      type: 'uri',
      label: 'ดูรายละเอียด (ผู้ดูแล)',
      uri: 'https://meeting-room-booking-system.chookait-tom.workers.dev/admin?code=BK-203003-ABCD&openExternalBrowser=1',
    });

    expect(calendarBookingUrl('2030-03-04')).toBe(
      'https://meeting-room-booking-system.chookait-tom.workers.dev/calendar?date=2030-03-04'
    );
  });

  it('12.42 internal meeting: no room fee line, total stays food only', () => {
    const b = base({ meeting_type: 'internal', room_fee_thb: 0, deposit_thb: 0 });
    for (const text of [approvedText(b), JSON.stringify(buildLineFlexMessage(b))]) {
      expect(text).toContain('฿1,500 (เฉพาะค่าอาหาร — ฟรีค่าห้อง)');
      expect(text).not.toContain('ค่าห้อง 1 วัน');
    }
  });

  it('12.44 LINE pending is concise (no VVIP/catering/LINE ID) and caps altText at 400 chars', () => {
    const b = base({
      status: 'pending',
      activity_name: 'ก'.repeat(200),
      vvip_seats: 2,
      vip_seats: 5,
      coordinator_line_id: 'coord.line',
      items: [{ item_code: 'lunch_set', item_name: 'ชุดอาหาร', quantity: 50, subtotal: 1500 }],
    });
    const pending = buildLinePendingFlexMessage(b) as any;
    const json = JSON.stringify(pending);
    expect(pending.altText.length).toBeLessThanOrEqual(400);
    expect(json).toContain('รูปแบบโต๊ะ:');
    expect(json).toContain('อุปกรณ์ที่ขอ:');
    expect(json).toContain('ค่าบริการรวม:');
    expect(json).toContain('฿31,500 (รวม VAT)');
    expect(json).not.toContain('VVIP');
    expect(json).not.toContain('อาหาร/เครื่องดื่ม:');
    expect(json).not.toContain('LINE ID:');

    const approved = buildLineFlexMessage(b) as any;
    expect(approved.altText.length).toBeLessThanOrEqual(400);
    expect(JSON.stringify(approved)).toContain('ชุดอาหาร (50 ชุด)');
  });

  it('12.45 formatCateringText truncates 30 distinct daily menus within maxChars', () => {
    const day_menus = Array.from({ length: 30 }, (_, i) => ({
      day_index: i + 1,
      total_price_thb: 1000 + i,
      items: [{ item_code: `m${i}`, item_name: `ชุดอาหารกลางวันและเครื่องดื่มประจำวันที่ ${i + 1} แบบจัดเต็ม`, quantity: 50 + i, subtotal: 1000 }],
    }));
    const text = formatCateringText({ day_menus, days_total: 30 }, 1500);
    expect(text.length).toBeLessThanOrEqual(1500);
    expect(text).toContain('ดูทั้งหมดในระบบ');
    expect(text).toContain('วันที่ 1:');
  });
});
