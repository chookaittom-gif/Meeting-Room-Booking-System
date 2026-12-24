import { sendBookingReceivedEmail, type EmailBookingRow } from "./email-service";
import { buildSampleBooking } from "./sample-data";
import { getEffectiveFoodCatalog } from "./food-catalog";
import { FOOD_AUDIENCE_LABELS, type BookingExtraDetails, type FoodItemCatalog } from "./types";

type Audience = keyof typeof FOOD_AUDIENCE_LABELS;

const HEADCOUNT: Record<Audience, number> = { all: 55, participants: 50, organizers: 5, speakers: 0 };

function meals(catalog: Record<string, FoodItemCatalog>, lunch: Audience, snack: Audience, extra: BookingExtraDetails = {}) {
  const items = [
    { code: "boxed", quantity: HEADCOUNT[lunch] },
    { code: "tea1", quantity: HEADCOUNT[snack] },
  ].map(({ code, quantity }) => {
    const { name, unitPrice } = catalog[code];
    return { item_code: code, item_name: name, quantity, unit_price: unitPrice, subtotal: unitPrice * quantity };
  });
  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { items, total_price_thb: total, group_food_total_thb: total, extra_details: JSON.stringify({ ...extra, food_audience: { lunch, snack } }) };
}

/** The email a booker receives, rendered by the real template. */
export async function sendSampleEmails(db: D1Database, to: string, origin?: string) {
  const invoice = {
    invoice_requested: 1,
    invoice_name: "บริษัท ตัวอย่าง จำกัด",
    invoice_address: "123 ถนนตัวอย่าง จังหวัดลำปาง",
    invoice_tax_id: "0000000000000",
    invoice_branch: "สำนักงานใหญ่",
  };
  // Fills every optional field, so each row of the template can be checked
  const sample = (await buildSampleBooking(db, {
    coordinator_email: to,
    ...meals(await getEffectiveFoodCatalog(db), "all", "organizers", {
      diet: { halal: 3, vegetarian: 2, allergy: 1, allergy_note: "แพ้กุ้ง 1 คน" },
      snack_times: { morning: "10:30", afternoon: "14:30" },
      online_meeting: { platform: "zoom", url: "https://zoom.us/j/0000000000" },
    }),
    ...invoice,
    project_name: "โครงการตัวอย่าง",
    equipment_needed: JSON.stringify({ items: ["โปรเจกเตอร์", "ไมโครโฟน"], other: "ขาตั้งป้าย", notes: "ขอไมค์ไร้สาย 2 ตัว" }),
  })) as unknown as EmailBookingRow;
  sample.setup_starts_at = sample.starts_at - 3600;
  return [await sendBookingReceivedEmail(db, "sample", origin, sample)];
}
