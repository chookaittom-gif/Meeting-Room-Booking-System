import { sendBookingApprovedEmail, sendBookingReceivedEmail, type EmailBookingRow } from "./email-service";
import { FOOD_CATALOG, FOOD_AUDIENCE_LABELS, type BookingExtraDetails } from "./types";

type Audience = keyof typeof FOOD_AUDIENCE_LABELS;

const HEADCOUNT: Record<Audience, number> = { all: 55, participants: 50, organizers: 5 };

function meals(lunch: Audience, snack: Audience, extra: BookingExtraDetails = {}) {
  const items = [
    { code: "boxed", quantity: HEADCOUNT[lunch] },
    { code: "tea1", quantity: HEADCOUNT[snack] },
  ].map(({ code, quantity }) => {
    const { name, unitPrice } = FOOD_CATALOG[code];
    return { item_code: code, item_name: name, quantity, unit_price: unitPrice, subtotal: unitPrice * quantity };
  });
  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { items, total_price_thb: total, group_food_total_thb: total, extra_details: JSON.stringify({ ...extra, food_audience: { lunch, snack } }) };
}

/** Made-up booking for the admin "send sample emails" button. Never written to the database. */
function sampleBooking(to: string, code: string, activity: string, over: Partial<EmailBookingRow>): EmailBookingRow {
  const starts = Math.floor(Date.now() / 86400_000 + 14) * 86400 + 2 * 3600; // 09:00 Bangkok, two weeks out
  return {
    id: "sample",
    booking_code: code,
    room_id: "aviation4",
    activity_name: `ตัวอย่าง: ${activity}`,
    meeting_type: "seminar",
    table_layout: "boardroom",
    starts_at: starts,
    ends_at: starts + 3 * 3600,
    days_total: 1,
    attendees_count: 50,
    staff_count: 5,
    vvip_seats: 0,
    vip_seats: 0,
    room_fee_thb: 3000,
    deposit_thb: 1000,
    total_price_thb: 0,
    organization_name: "หน่วยงานตัวอย่าง",
    coordinator_name: "ผู้ทดสอบ ระบบ",
    coordinator_phone: "0800000000",
    coordinator_email: to,
    payment_method: "transfer",
    items: [],
    ...over,
  } as EmailBookingRow;
}

/** The four emails a booker can receive, rendered by the real templates. */
export async function sendSampleEmails(db: D1Database, to: string, origin?: string) {
  const invoice = {
    invoice_requested: 1,
    invoice_name: "บริษัท ตัวอย่าง จำกัด",
    invoice_address: "123 ถนนตัวอย่าง จังหวัดลำปาง",
    invoice_tax_id: "0000000000000",
  };
  const results = [];
  // The first one fills every optional field, so each row of the template can be checked
  const received = sampleBooking(to, "BK-SAMPLE-01", "ได้รับคำขอจอง", {
    ...meals("all", "organizers", {
      diet: { halal: 3, vegetarian: 2, allergy: 1, allergy_note: "แพ้กุ้ง 1 คน" },
      snack_times: { morning: "10:30", afternoon: "14:30" },
      online_meeting: { platform: "zoom", url: "https://zoom.us/j/0000000000" },
    }),
    ...invoice,
    invoice_branch: "สำนักงานใหญ่",
    project_name: "โครงการตัวอย่าง",
    equipment_needed: JSON.stringify({ items: ["โปรเจกเตอร์", "ไมโครโฟน"], other: "ขาตั้งป้าย", notes: "ขอไมค์ไร้สาย 2 ตัว" }),
  });
  received.setup_starts_at = received.starts_at - 3600;
  results.push(await sendBookingReceivedEmail(db, "sample", origin, received));
  results.push(await sendBookingApprovedEmail(db, "sample", origin,
    sampleBooking(to, "BK-SAMPLE-02", "อนุมัติ แบบโอนเงิน", { ...meals("participants", "all"), ...invoice })));
  results.push(await sendBookingApprovedEmail(db, "sample", origin,
    sampleBooking(to, "BK-SAMPLE-03", "อนุมัติ แบบเงินสด", { ...meals("organizers", "participants"), payment_method: "cash" })));
  results.push(await sendBookingApprovedEmail(db, "sample", origin,
    sampleBooking(to, "BK-SAMPLE-04", "อนุมัติ ไม่มีค่าใช้จ่าย", { meeting_type: "internal", room_fee_thb: 0, deposit_thb: 0 })));
  return results;
}
