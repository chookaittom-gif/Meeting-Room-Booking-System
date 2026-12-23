import {
  attachGroupMenus,
  bookingGrandTotal,
  BookingWithDetails,
  formatBookingSchedule,
  groupFoodTotal,
  MEETING_TYPE_NAMES,
  menusDiffer,
  ROOM_NAMES,
  SITE_URL,
  TABLE_LAYOUT_NAMES,
} from "./line-service";
import {
  formatDietSummary,
  formatLunchDietBreakdown,
  formatOnlineMeeting,
  formatSetupTime,
  formatSnackTimes,
  formatFoodAudience,
  onlineMeetingUrl,
  parseExtraDetails,
} from "./booking-extras";
import { isValidMeetingUrl, lunchHeadcountForItem, type BookingExtraDetails } from "./types";
import { TERMS_CONTACT } from "./terms";
import { getActiveEmailProvider, getEmailAndPaymentSettings, sendEmailViaGasBridge } from "./gas-bridge";

function escHtml(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PAYMENT_CONTACT = "คุณนาถลดา ศรียะพันธ์ (โทร 085-032-8101)";

interface EmailBookingItem {
  item_code: string;
  item_name: string;
  quantity: number;
  unit_price?: number;
  subtotal: number;
}

export interface EmailBookingRow extends Omit<BookingWithDetails, "items"> {
  coordinator_email?: string | null;
  invoice_requested?: number;
  invoice_name?: string | null;
  invoice_address?: string | null;
  invoice_tax_id?: string | null;
  invoice_branch?: string | null;
  payment_token?: string | null;
  payment_method?: string | null;
  items?: EmailBookingItem[];
}

async function fetchBookingForEmail(db: D1Database, leadBookingId: string): Promise<EmailBookingRow | null> {
  const booking = await db
    .prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<EmailBookingRow>();
  if (!booking) return null;

  const { results } = await db
    .prepare("SELECT item_code, item_name, quantity, unit_price, subtotal FROM booking_items WHERE booking_id = ?")
    .bind(leadBookingId)
    .all<EmailBookingItem>();
  booking.items = results || [];
  await attachGroupMenus(db, booking);
  return booking;
}

export function renderEmailShell(title: string, badge: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="th">
<body style="margin:0;padding:24px;background:#f5f3f9;font-family:'Sarabun','Noto Sans Thai',sans-serif;color:#18181b;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e2ea;">
    <div style="background:#582c83;padding:20px 24px;color:#ffffff;">
      <div style="font-size:12px;opacity:0.85;margin-bottom:4px;">ระบบจองห้องประชุม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</div>
      <h1 style="margin:0;font-size:20px;line-height:1.3;">${escHtml(title)}</h1>
      <span style="display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.18);font-size:12px;font-weight:bold;">${escHtml(badge)}</span>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#faf8fd;border-top:1px solid #e4e2ea;font-size:12px;color:#71717a;">
      อีเมลฉบับนี้ส่งจากระบบอัตโนมัติของระบบจองห้องประชุม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง
    </div>
  </div>
</body>
</html>`;
}

function parseEquipmentSummary(raw: string | null | undefined): { summary: string | null; notes: string | null } {
  if (!raw) return { summary: null, notes: null };
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const items = Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items.join(", ") : "";
    const other = parsed.other ? `อื่นๆ: ${parsed.other}` : "";
    const combined = [items, other].filter(Boolean).join(" | ");
    return {
      summary: combined || null,
      notes: parsed.notes ? String(parsed.notes) : null,
    };
  } catch {
    return { summary: String(raw), notes: null };
  }
}

function renderDetailRow(label: string, valueHtml: string, isFirst = false): string {
  const border = isFirst ? "" : "border-top:1px solid #f0eef5;";
  return `<tr><td style="padding:7px 8px 7px 0;color:#595963;width:150px;vertical-align:top;${border}">${escHtml(label)}</td><td style="padding:7px 0;vertical-align:top;${border}">${valueHtml}</td></tr>`;
}

function renderFoodTableBlock(
  items: EmailBookingItem[],
  opts: {
    heading?: string;
    totalLabel: string;
    totalValue: number;
    diet?: BookingExtraDetails["diet"] | null;
  }
): { html: string; text: string } {
  if (!items || items.length === 0) {
    return { html: "", text: "" };
  }
  const rowsHtml = items
    .map((it) => {
      const unit = it.unit_price ?? (it.quantity > 0 ? Math.round(it.subtotal / it.quantity) : 0);
      return `<tr>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;">${escHtml(it.item_name)}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;white-space:nowrap;">${it.quantity.toLocaleString()}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;white-space:nowrap;">${unit.toLocaleString()}</td>
        <td style="padding:8px 6px;border-top:1px solid #f0eef5;text-align:right;font-weight:bold;white-space:nowrap;">${it.subtotal.toLocaleString()}</td>
      </tr>`;
    })
    .join("");

  const lunchHeadcount = items.reduce((sum, it) => sum + lunchHeadcountForItem(it.item_code, it.quantity), 0);
  const breakdown = formatLunchDietBreakdown(lunchHeadcount, opts.diet);

  const html = `
    ${opts.heading ? `<div style="font-size:13px;font-weight:bold;color:#582c83;margin:10px 0 6px;">${escHtml(opts.heading)}</div>` : ""}
    <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #e4e2ea;border-radius:10px;">
      <thead>
        <tr style="background:#faf8fd;color:#595963;">
          <th style="padding:8px 6px;text-align:left;">รายการ</th>
          <th style="padding:8px 6px;text-align:right;">จำนวน</th>
          <th style="padding:8px 6px;text-align:right;">ราคา/หน่วย</th>
          <th style="padding:8px 6px;text-align:right;">รวม (บาท)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#faf8fd;">
          <td colspan="3" style="padding:8px 6px;border-top:1px solid #e4e2ea;font-weight:bold;color:#18181b;">${escHtml(opts.totalLabel)}</td>
          <td style="padding:8px 6px;border-top:1px solid #e4e2ea;text-align:right;font-weight:bold;color:#582c83;">${opts.totalValue.toLocaleString()} บาท</td>
        </tr>
      </tbody>
    </table>
    ${
      breakdown
        ? `<div style="margin-top:8px;padding:8px 12px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:12px;color:#065f46;">สรุปจัดเตรียมอาหารกลางวัน: ${escHtml(breakdown)}</div>`
        : ""
    }`;

  const textLines: string[] = [];
  if (opts.heading) textLines.push(opts.heading);
  for (const it of items) {
    const unit = it.unit_price ?? (it.quantity > 0 ? Math.round(it.subtotal / it.quantity) : 0);
    textLines.push(`- ${it.item_name} × ${it.quantity} (@${unit.toLocaleString()} = ${it.subtotal.toLocaleString()} บาท)`);
  }
  textLines.push(`${opts.totalLabel}: ${opts.totalValue.toLocaleString()} บาท`);
  if (breakdown) textLines.push(`สรุปจัดเตรียมอาหารกลางวัน: ${breakdown}`);

  return { html, text: textLines.join("\n") };
}

/** Email Round 1: Sent immediately after booking submission with full booking summary & status lookup link. */
/** The one email a booker gets: sent when the booking is made (approved at once). */
export async function sendBookingReceivedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string,
  /** Made-up booking for the admin sample button: sent even while auto email is off, nothing read or written. */
  sample?: EmailBookingRow
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    // Short-circuit before querying DB when GAS Bridge is unconfigured (keeps D1 query budget lean)
    const provider = await getActiveEmailProvider();
    if (!provider) return { ok: false, skipped: true };

    const settings = await getEmailAndPaymentSettings(db);
    if (!sample && !settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = sample ?? (await fetchBookingForEmail(db, leadBookingId));
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const roomName = ROOM_NAMES[b.room_id] || b.room_id;
    const sched = formatBookingSchedule(b);
    const schedule = `${sched.dateStr} (${sched.timeStr})`;
    const layoutName = TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout;
    const meetingName = MEETING_TYPE_NAMES[b.meeting_type] || b.meeting_type;
    const days = b.days_total && b.days_total > 1 ? b.days_total : 1;
    const roomTotal = (b.room_fee_thb ?? 0) * days;
    const foodTotal = groupFoodTotal(b);
    const totalDue = bookingGrandTotal(b);
    const deposit = b.deposit_thb ?? 0;
    const contactText = totalDue > 0 || deposit > 0 ? `กรุณาติดต่อชำระเงินกับ${PAYMENT_CONTACT}` : "";
    const totalPeople = (b.attendees_count ?? 0) + (b.staff_count ?? 0);

    const setupTime = formatSetupTime(b);
    const dietSummary = formatDietSummary(b);
    const snackTimes = formatSnackTimes(b);
    const audienceText = formatFoodAudience(b);
    const onlineMeetingText = formatOnlineMeeting(b);
    const onlineUrl = onlineMeetingUrl(b);
    const eq = parseEquipmentSummary(b.equipment_needed);
    const extraDiet = parseExtraDetails(b.extra_details)?.diet ?? null;
    const statusUrl = `${baseUrl}/status?code=${encodeURIComponent(b.booking_code)}`;

    // 1. Activity & Coordinator section
    const activityRows = [
      renderDetailRow("รหัสการจอง", `<strong style="color:#582c83;">${escHtml(b.booking_code)}</strong>`, true),
      renderDetailRow("กิจกรรม", `<strong>${escHtml(b.activity_name)}</strong>`),
      ...(b.project_name ? [renderDetailRow("โครงการ", escHtml(b.project_name))] : []),
      renderDetailRow("ลักษณะงาน", escHtml(meetingName)),
      ...(b.organization_name ? [renderDetailRow("หน่วยงาน", escHtml(b.organization_name))] : []),
      renderDetailRow(
        "ผู้ประสานงาน",
        `${escHtml(b.coordinator_name)}${b.coordinator_phone ? ` (โทร ${escHtml(b.coordinator_phone)})` : ""}`
      ),
      renderDetailRow("อีเมล", escHtml(to)),
    ].join("");

    // 2. Room & Schedule section
    const onlineValueHtml = onlineMeetingText
      ? onlineUrl
        ? `${escHtml(onlineMeetingText.split(" – ")[0])} – <a href="${escHtml(onlineUrl)}" target="_blank" rel="noopener noreferrer" style="color:#582c83;text-decoration:underline;word-break:break-all;">${escHtml(onlineUrl)}</a>`
        : escHtml(onlineMeetingText)
      : "";
    const equipValueHtml = eq.summary
      ? `${escHtml(eq.summary)}${eq.notes ? `<div style="margin-top:2px;font-size:12px;color:#595963;">หมายเหตุ: ${escHtml(eq.notes)}</div>` : ""}`
      : "";

    const roomRows = [
      renderDetailRow("ห้องประชุม", `<strong>${escHtml(roomName)}</strong>`, true),
      renderDetailRow("วันและเวลา", escHtml(schedule)),
      ...(setupTime ? [renderDetailRow("เข้าจัดเตรียม/ซ้อม", escHtml(setupTime))] : []),
      ...(onlineValueHtml ? [renderDetailRow("ประชุมออนไลน์", onlineValueHtml)] : []),
      ...(dietSummary ? [renderDetailRow("อาหารพิเศษ/แพ้อาหาร", escHtml(dietSummary))] : []),
      ...(snackTimes ? [renderDetailRow("เวลาเสิร์ฟอาหารว่าง", escHtml(snackTimes))] : []),
      ...(audienceText ? [renderDetailRow("จัดอาหารให้", escHtml(audienceText))] : []),
      renderDetailRow(
        "จำนวนผู้เข้าร่วม",
        `ผู้เข้าร่วม ${b.attendees_count} + เจ้าหน้าที่ ${b.staff_count} = รวม ${totalPeople} คน`
      ),
      renderDetailRow(
        "ผังโต๊ะ / ที่นั่งพิเศษ",
        `${escHtml(layoutName)} • VVIP: ${b.vvip_seats ?? 0} | VIP: ${b.vip_seats ?? 0}`
      ),
      ...(equipValueHtml ? [renderDetailRow("อุปกรณ์และสิ่งอำนวยความสะดวก", equipValueHtml)] : []),
    ].join("");

    // 3. Cost Breakdown section
    const depositBannerHtml =
      deposit > 0
        ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:13px;color:#92400e;">
            เงินมัดจำการจองห้อง: <strong>${deposit.toLocaleString()} บาท</strong>${days > 1 ? " (ครั้งเดียว)" : ""}
          </div>`
        : "";

    // 4. Food & Beverage table(s)
    let foodHtml = "";
    let foodText = "";
    if (b.day_menus && menusDiffer(b.day_menus)) {
      const blocks = b.day_menus
        .filter((m) => m.items.length > 0)
        .map((m) =>
          renderFoodTableBlock(m.items, {
            heading: `วันที่ ${m.day_index}`,
            totalLabel: `รวมค่าอาหารวันที่ ${m.day_index}`,
            totalValue: m.total_price_thb,
            diet: extraDiet,
          })
        );
      if (blocks.length > 0) {
        foodHtml = blocks.map((blk) => blk.html).join("");
        foodText = blocks.map((blk) => blk.text).join("\n\n");
      }
    } else if (b.items && b.items.length > 0) {
      const perDaySum = b.items.reduce((s, it) => s + it.subtotal, 0);
      const totalLabel =
        days > 1
          ? `รวมค่าอาหารและเครื่องดื่ม (${perDaySum.toLocaleString()} บาท/วัน × ${days} วัน)`
          : "รวมค่าอาหารและเครื่องดื่ม";
      const blk = renderFoodTableBlock(b.items, {
        totalLabel,
        totalValue: foodTotal,
        diet: extraDiet,
      });
      foodHtml = blk.html;
      foodText = blk.text;
    }

    // 5. Invoice section (only when requested)
    const invoiceHtml = b.invoice_requested
      ? `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;font-size:13px;">
          <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลออกใบเสร็จรับเงินที่ระบุไว้</div>
          <div>ชื่อ/หน่วยงาน: <strong>${escHtml(b.invoice_name)}</strong>${b.invoice_branch ? ` (${escHtml(b.invoice_branch)})` : ""}</div>
          <div>เลขประจำตัวผู้เสียภาษี: ${escHtml(b.invoice_tax_id)}</div>
          ${b.invoice_address ? `<div>ที่อยู่: ${escHtml(b.invoice_address)}</div>` : ""}
        </div>`
      : "";

    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p>การจองห้องประชุมของท่านได้รับการ <strong style="color:#047857;">อนุมัติ</strong> เรียบร้อยแล้ว</p>

      <div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลกิจกรรมและผู้ประสานงาน</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">${activityRows}</table>
      </div>

      <div style="margin-top:14px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ห้องและช่วงเวลา</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">${roomRows}</table>
      </div>

      <div style="margin-top:14px;padding:14px 16px;border-radius:12px;background:#ffffff;border:1px solid #e4e2ea;">
        <div style="font-weight:bold;color:#582c83;margin-bottom:8px;">สรุปประมาณการค่าใช้จ่าย</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:5px 0;color:#595963;">ค่าบำรุงสถานที่/ค่าห้อง (${days} วัน)</td>
            <td style="padding:5px 0;text-align:right;font-weight:bold;">${roomTotal.toLocaleString()} บาท</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#595963;border-top:1px solid #f0eef5;">ค่าอาหารและเครื่องดื่ม</td>
            <td style="padding:5px 0;text-align:right;font-weight:bold;border-top:1px solid #f0eef5;">${foodTotal.toLocaleString()} บาท</td>
          </tr>
          <tr>
            <td style="padding:8px 0 4px;font-weight:bold;color:#18181b;border-top:1px solid #e4e2ea;">ยอดรวมทั้งสิ้น (รวม VAT)</td>
            <td style="padding:8px 0 4px;text-align:right;font-weight:bold;font-size:15px;color:#582c83;border-top:1px solid #e4e2ea;">${totalDue.toLocaleString()} บาท</td>
          </tr>
        </table>
        ${depositBannerHtml}
        ${contactText ? `<div style="margin-top:10px;font-size:13px;font-weight:bold;color:#582c83;">${escHtml(contactText)}</div>` : ""}
      </div>

      ${
        foodHtml
          ? `<div style="margin-top:14px;">
              <div style="font-weight:bold;color:#18181b;margin-bottom:6px;">รายละเอียดอาหารและเครื่องดื่มที่เลือก</div>
              ${foodHtml}
            </div>`
          : ""
      }

      ${invoiceHtml}

      <div style="margin-top:20px;text-align:center;">
        <a href="${escHtml(statusUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">ตรวจสอบสถานะการจอง</a>
      </div>`;

    const subject = `${sample ? "[ทดสอบ] " : ""}[ระบบจองห้องประชุม] ยืนยันการจอง ${b.booking_code} - ${b.activity_name}`;
    const textLines = [
      `เรียน คุณ${b.coordinator_name}`,
      `การจองห้องประชุมรหัส ${b.booking_code} ได้รับการอนุมัติเรียบร้อยแล้ว`,
      ``,
      `[ข้อมูลกิจกรรมและผู้ประสานงาน]`,
      `รหัสการจอง: ${b.booking_code}`,
      `กิจกรรม: ${b.activity_name}`,
      ...(b.project_name ? [`โครงการ: ${b.project_name}`] : []),
      `ลักษณะงาน: ${meetingName}`,
      ...(b.organization_name ? [`หน่วยงาน: ${b.organization_name}`] : []),
      `ผู้ประสานงาน: ${b.coordinator_name}${b.coordinator_phone ? ` (โทร ${b.coordinator_phone})` : ""}`,
      `อีเมล: ${to}`,
      ``,
      `[ห้องและช่วงเวลา]`,
      `ห้องประชุม: ${roomName}`,
      `วันและเวลา: ${schedule}`,
      ...(setupTime ? [`เข้าจัดเตรียม/ซ้อม: ${setupTime}`] : []),
      ...(onlineMeetingText ? [`ประชุมออนไลน์: ${onlineMeetingText}`] : []),
      ...(dietSummary ? [`อาหารพิเศษ/แพ้อาหาร: ${dietSummary}`] : []),
      ...(snackTimes ? [`เวลาเสิร์ฟอาหารว่าง: ${snackTimes}`] : []),
      ...(audienceText ? [`จัดอาหารให้: ${audienceText}`] : []),
      `จำนวนผู้เข้าร่วม: ผู้เข้าร่วม ${b.attendees_count} + เจ้าหน้าที่ ${b.staff_count} = รวม ${totalPeople} คน`,
      `ผังโต๊ะ: ${layoutName} | VVIP: ${b.vvip_seats ?? 0} | VIP: ${b.vip_seats ?? 0}`,
      ...(eq.summary ? [`อุปกรณ์: ${eq.summary}${eq.notes ? ` (หมายเหตุ: ${eq.notes})` : ""}`] : []),
      ``,
      `[สรุปประมาณการค่าใช้จ่าย]`,
      `ค่าบำรุงสถานที่/ค่าห้อง: ${roomTotal.toLocaleString()} บาท`,
      `ค่าอาหารและเครื่องดื่ม: ${foodTotal.toLocaleString()} บาท`,
      `ยอดรวมทั้งสิ้น (รวม VAT): ${totalDue.toLocaleString()} บาท`,
      ...(deposit > 0
        ? [`เงินมัดจำการจองห้อง: ${deposit.toLocaleString()} บาท${days > 1 ? " (ครั้งเดียว)" : ""}`]
        : []),
      ...(contactText ? [contactText] : []),
      ...(foodText ? [``, `[รายละเอียดอาหารและเครื่องดื่มที่เลือก]`, foodText] : []),
      ...(b.invoice_requested
        ? [
            ``,
            `[ข้อมูลออกใบเสร็จรับเงิน]`,
            `${b.invoice_name || ""}${b.invoice_branch ? ` (${b.invoice_branch})` : ""}`,
            `เลขประจำตัวผู้เสียภาษี: ${b.invoice_tax_id || ""}`,
            ...(b.invoice_address ? [`ที่อยู่: ${b.invoice_address}`] : []),
          ]
        : []),
      ``,
      `เช็กสถานะ: ${statusUrl}`,
    ];

    return await sendEmailViaGasBridge({
      to,
      subject,
      htmlBody: renderEmailShell("ยืนยันการจองห้องประชุม", `รหัส ${b.booking_code} • อนุมัติแล้ว`, bodyHtml),
      textBody: textLines.join("\n"),
    });
  } catch (err) {
    console.error("Non-blocking booking email failed:", err);
    return { ok: false, error: "ส่งอีเมลยืนยันการจองไม่สำเร็จ" };
  }
}

