import { describe, it, expect } from 'vitest';
import { bookingsToCsv } from '../lib/booking-csv';

describe('booking CSV export', () => {
  const base = {
    booking_code: 'BK-202611-TEST',
    status: 'pending',
    room_name: 'ห้องประชุมชั้น 7',
    starts_at: 0,
    ends_at: 3600,
    days_total: 1,
    activity_name: 'สัมมนา',
    items: [{ item_name: 'ชุดกลางวัน', quantity: 2 }],
    total_price_thb: 100,
    room_fee_thb: 15000,
  };

  it('serving-time column aligns with its header; blank when the booking has none', () => {
    // no commas in fixture values, so a comma split checks column alignment
    const lines = bookingsToCsv([
      { ...base, extra_details: JSON.stringify({ snack_times: { morning: '10:00' } }) },
    ]).trimEnd().split('\r\n');
    expect(lines[0]).toContain('เวลาเสิร์ฟอาหารว่าง');
    expect(lines[1]).toContain('เช้า 10:00 น.');
    expect(lines[0].split(',').length).toBe(lines[1].split(',').length);

    const row = bookingsToCsv([base]).trimEnd().split('\r\n')[1];
    expect(row).not.toContain('เช้า 10:00');
  });

  it('tax-invoice columns are filled only when requested; 13-digit tax ID survives Excel', () => {
    const withInvoice = bookingsToCsv([
      { ...base, invoice_requested: 1, invoice_name: 'บริษัท ทดสอบ', invoice_branch: '00001', invoice_tax_id: '0105536000311', invoice_address: 'ที่อยู่ทดสอบ' },
    ]).trimEnd().split('\r\n');
    expect(withInvoice[1]).toContain('ใช่');
    expect(withInvoice[1]).toContain('บริษัท ทดสอบ (00001)');
    // ="..." wrapper keeps Excel from collapsing 13 digits into 1.05E+12
    expect(withInvoice[1]).toContain('="0105536000311"');
    expect(withInvoice[0].split(',').length).toBe(withInvoice[1].split(',').length);

    const row = bookingsToCsv([base]).trimEnd().split('\r\n')[1];
    expect(row).not.toContain('ใช่');
    expect(row).not.toContain('0105536000311');
  });
});
