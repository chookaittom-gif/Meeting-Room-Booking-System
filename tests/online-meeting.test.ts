import { describe, it, expect, beforeEach } from 'vitest';
import { createMemoryD1Database, applyAllMigrations } from './sqlite-d1-adapter';
import { setTestDatabase } from '../lib/db';
import { createBookingAtomic, ValidationError } from '../lib/booking-service';
import { CreateBookingPayload, isValidMeetingUrl } from '../lib/types';
import { formatOnlineMeeting, notificationExtras, onlineMeetingUrl } from '../lib/booking-extras';
import { pendingText, approvedText } from '../lib/telegram-service';
import { buildLinePendingFlexMessage, buildLineFlexMessage } from '../lib/line-service';
import { bookingsToCsv } from '../lib/booking-csv';

// Tomorrow 09:00 Bangkok (02:00 UTC)
const t = new Date();
t.setUTCDate(t.getUTCDate() + 1);
t.setUTCHours(2, 0, 0, 0);
const nine = Math.floor(t.getTime() / 1000);
const H = 3600;

describe('online meeting link', () => {
  let db: D1Database;

  beforeEach(() => {
    db = createMemoryD1Database();
    applyAllMigrations(db);
    setTestDatabase(db);
  });

  const payload = (o: Partial<CreateBookingPayload> = {}): CreateBookingPayload => ({
    request_key: crypto.randomUUID(),
    room_id: 'floor2',
    activity_name: 'ประชุมไฮบริด',
    coordinator_name: 'ผู้ประสานงาน',
    coordinator_phone: '0891234567',
    organization_name: 'หน่วยงานทดสอบ', accept_terms: true,
    meeting_type: 'seminar',
    attendees_count: 50,
    staff_count: 5,
    table_layout: 'theater',
    vvip_seats: 0,
    vip_seats: 0,
    starts_at: nine,
    ends_at: nine + 3 * H,
    items: [],
    ...o,
  });

  it('accepts https URLs only', () => {
    expect(isValidMeetingUrl('https://zoom.us/j/123456789?pwd=abc')).toBe(true);
    expect(isValidMeetingUrl('http://zoom.us/j/1')).toBe(false);
    expect(isValidMeetingUrl('javascript:alert(1)')).toBe(false);
    expect(isValidMeetingUrl('zoom.us/j/1')).toBe(false);
    expect(isValidMeetingUrl('https://' + 'a'.repeat(600) + '.com')).toBe(false);
  });

  it('stores platform + trimmed URL and drops unknown keys', async () => {
    const { booking } = await createBookingAtomic(db, payload({
      extra_details: { online_meeting: { platform: 'zoom', url: '  https://zoom.us/j/123  ', evil: 'x' } as any },
    }));
    const stored = JSON.parse(booking.extra_details!);
    expect(stored.online_meeting).toEqual({ platform: 'zoom', url: 'https://zoom.us/j/123' });
    expect(formatOnlineMeeting(booking)).toBe('Zoom – https://zoom.us/j/123');
  });

  it('a chosen platform needs a link; "other" keeps the typed name', async () => {
    const noLink = (om: any) => createBookingAtomic(db, payload({ extra_details: { online_meeting: om } }));
    await expect(noLink({ platform: 'teams' })).rejects.toThrow(/กรอกลิงก์ประชุมออนไลน์/);
    await expect(noLink({ platform: 'zoom', url: '   ' })).rejects.toThrow(/กรอกลิงก์ประชุมออนไลน์/);
    await expect(noLink({ platform: 'other', platform_other: 'Webex' })).rejects.toThrow(/กรอกลิงก์ประชุมออนไลน์/);
    // Old rows stored before the link became required still read fine.
    expect(formatOnlineMeeting({ extra_details: JSON.stringify({ online_meeting: { platform: 'teams' } }) })).toBe('MS Teams');

    const other = await createBookingAtomic(db, payload({
      room_id: 'floor7',
      extra_details: { online_meeting: { platform: 'other', platform_other: ' Webex ', url: 'https://webex.com/m/1' } },
    }));
    expect(formatOnlineMeeting(other.booking)).toBe('Webex – https://webex.com/m/1');
  });

  it('rejects bad platform, missing "other" name and non-https links', async () => {
    const bad = (om: any) => createBookingAtomic(db, payload({ extra_details: { online_meeting: om } }));
    await expect(bad({ platform: 'skype' })).rejects.toThrow(ValidationError);
    await expect(bad({ platform: 'other' })).rejects.toThrow(/ระบุชื่อแพลตฟอร์ม/);
    await expect(bad({ platform: 'other', platform_other: '   ' })).rejects.toThrow(/ระบุชื่อแพลตฟอร์ม/);
    await expect(bad({ platform: 'zoom', url: 'javascript:alert(1)' })).rejects.toThrow(/https/);
    await expect(bad({ platform: 'zoom', url: 'http://zoom.us/j/1' })).rejects.toThrow(/https/);
    await expect(bad({ platform: 'zoom', url: 123 })).rejects.toThrow(ValidationError);
    await expect(bad('zoom')).rejects.toThrow(ValidationError);
  });

  it('shows in approved LINE and Telegram notifications (escaped for Telegram HTML), omitted in concise pending', async () => {
    const { booking } = await createBookingAtomic(db, payload({
      extra_details: { online_meeting: { platform: 'meet', url: 'https://meet.google.com/abc-defg-hij?a=1&b=2' } },
    }));
    const b: any = { ...booking, items: [] };
    expect(notificationExtras(b)).toContainEqual({ label: 'ประชุมออนไลน์', value: 'Google Meet – https://meet.google.com/abc-defg-hij?a=1&b=2' });
    expect(pendingText(b)).not.toContain('ประชุมออนไลน์');
    const tgApproved = approvedText(b);
    expect(tgApproved).toContain('ประชุมออนไลน์');
    expect(tgApproved).toContain('a=1&amp;b=2');

    expect(JSON.stringify(buildLinePendingFlexMessage(b))).not.toContain('ประชุมออนไลน์');
    const lineApproved = JSON.stringify(buildLineFlexMessage(b));
    expect(lineApproved).toContain('Google Meet – https://meet.google.com/abc-defg-hij');
    expect(lineApproved).toContain('"decoration":"underline"');
    expect(lineApproved).toContain('"action":{"type":"uri","uri":"https://meet.google.com/abc-defg-hij?a=1&b=2"}');
  });

  it('no online-meeting line in LINE/Telegram when there is no usable link', async () => {
    for (const row of [
      { extra_details: JSON.stringify({ online_meeting: { platform: 'zoom', url: 'javascript:alert(1)' } }) },
      { extra_details: null },
    ]) {
      expect(notificationExtras(row).map((r) => r.label)).not.toContain('ประชุมออนไลน์');
    }
    // An old row saved with a platform but no link (allowed before links became required).
    const { booking } = await createBookingAtomic(db, payload());
    const b: any = { ...booking, items: [], extra_details: JSON.stringify({ online_meeting: { platform: 'teams' } }) };
    for (const text of [pendingText(b), approvedText(b), JSON.stringify(buildLinePendingFlexMessage(b)), JSON.stringify(buildLineFlexMessage(b))]) {
      expect(text).not.toContain('ประชุมออนไลน์');
    }
  });

  it('a non-https link in an old/hand-edited row is never shown', () => {
    const row = { extra_details: JSON.stringify({ online_meeting: { platform: 'zoom', url: 'javascript:alert(1)' } }) };
    expect(onlineMeetingUrl(row)).toBeNull();
    expect(formatOnlineMeeting(row)).toBe('Zoom');
  });

  it('CSV has an aligned online-meeting column', () => {
    const base = {
      booking_code: 'BK-1', status: 'pending', room_name: 'ห้อง', starts_at: 0, ends_at: 3600, days_total: 1,
      activity_name: 'x', items: [], total_price_thb: 0, room_fee_thb: 0,
    };
    const lines = bookingsToCsv([
      { ...base, extra_details: JSON.stringify({ online_meeting: { platform: 'zoom', url: 'https://zoom.us/j/9' } }) },
    ]).trimEnd().split('\r\n');
    expect(lines[0]).toContain('ประชุมออนไลน์');
    expect(lines[1]).toContain('Zoom – https://zoom.us/j/9');
    expect(lines[0].split(',').length).toBe(lines[1].split(',').length);
  });
});
