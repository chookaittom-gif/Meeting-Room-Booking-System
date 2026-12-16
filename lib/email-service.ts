import {
  attachGroupMenus,
  bookingGrandTotal,
  BookingWithDetails,
  formatBookingSchedule,
  formatCateringText,
  MEETING_TYPE_NAMES,
  ROOM_NAMES,
  SITE_URL,
  TABLE_LAYOUT_NAMES,
} from "./line-service";
import { getActiveEmailProvider, getEmailAndPaymentSettings, PaymentBankInfo, sendEmailViaGasBridge } from "./gas-bridge";

function escHtml(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function randomHexToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ensures the lead booking row has a unique payment_token and returns it. */
export async function ensurePaymentToken(db: D1Database, leadBookingId: string): Promise<string> {
  const existing = await db
    .prepare("SELECT payment_token FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<{ payment_token: string | null }>();
  if (existing?.payment_token) return existing.payment_token;

  const token = randomHexToken(32);
  await db
    .prepare("UPDATE bookings SET payment_token = ? WHERE id = ? AND payment_token IS NULL")
    .bind(token, leadBookingId)
    .run();

  const after = await db
    .prepare("SELECT payment_token FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<{ payment_token: string | null }>();
  return after?.payment_token || token;
}

interface EmailBookingRow extends BookingWithDetails {
  coordinator_email?: string | null;
  invoice_requested?: number;
  invoice_name?: string | null;
  invoice_address?: string | null;
  invoice_tax_id?: string | null;
  invoice_branch?: string | null;
  payment_token?: string | null;
}

async function fetchBookingForEmail(db: D1Database, leadBookingId: string): Promise<EmailBookingRow | null> {
  const booking = await db
    .prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(leadBookingId)
    .first<EmailBookingRow>();
  if (!booking) return null;

  const { results } = await db
    .prepare("SELECT item_code, item_name, quantity, subtotal FROM booking_items WHERE booking_id = ?")
    .bind(leadBookingId)
    .all<{ item_code: string; item_name: string; quantity: number; subtotal: number }>();
  booking.items = results || [];
  await attachGroupMenus(db, booking);
  return booking;
}

function renderEmailShell(title: string, badge: string, bodyHtml: string): string {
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

function formatBankHtml(bank: PaymentBankInfo): string {
  if (!bank.bank_name && !bank.account_number && !bank.account_name) return "";
  return `<div style="margin-top:16px;padding:14px 16px;border-radius:12px;background:#faf8fd;border:1px solid #d8c7eb;">
    <div style="font-weight:bold;color:#582c83;margin-bottom:6px;">ข้อมูลบัญชีสำหรับโอนชำระเงิน</div>
    ${bank.bank_name ? `<div>ธนาคาร: <strong>${escHtml(bank.bank_name)}</strong></div>` : ""}
    ${bank.account_name ? `<div>ชื่อบัญชี: <strong>${escHtml(bank.account_name)}</strong></div>` : ""}
    ${bank.account_number ? `<div>เลขที่บัญชี: <strong style="font-family:monospace;font-size:15px;">${escHtml(bank.account_number)}</strong></div>` : ""}
    ${bank.note ? `<div style="margin-top:4px;font-size:12px;color:#595963;">${escHtml(bank.note)}</div>` : ""}
  </div>`;
}

function formatBankText(bank: PaymentBankInfo): string {
  if (!bank.bank_name && !bank.account_number && !bank.account_name) return "";
  const lines = ["ข้อมูลบัญชีสำหรับโอนชำระเงิน:"];
  if (bank.bank_name) lines.push(`ธนาคาร: ${bank.bank_name}`);
  if (bank.account_name) lines.push(`ชื่อบัญชี: ${bank.account_name}`);
  if (bank.account_number) lines.push(`เลขที่บัญชี: ${bank.account_number}`);
  if (bank.note) lines.push(`หมายเหตุ: ${bank.note}`);
  return `\n${lines.join("\n")}`;
}

/** Email Round 1: Sent immediately after booking submission with full booking summary & status lookup link. */
export async function sendBookingReceivedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    // Short-circuit before querying DB when GAS Bridge is unconfigured (keeps D1 query budget lean)
    const provider = await getActiveEmailProvider();
    if (!provider) return { ok: false, skipped: true };

    const settings = await getEmailAndPaymentSettings(db);
    if (!settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = await fetchBookingForEmail(db, leadBookingId);
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const roomName = ROOM_NAMES[b.room_id] || b.room_id;
    const sched = formatBookingSchedule(b);
    const schedule = `${sched.dateStr} (${sched.timeStr})`;
    const layoutName = TABLE_LAYOUT_NAMES[b.table_layout] || b.table_layout;
    const meetingName = MEETING_TYPE_NAMES[b.meeting_type] || b.meeting_type;
    const catering = formatCateringText(b);
    const totalDue = bookingGrandTotal(b);
    const statusUrl = `${baseUrl}/status?code=${encodeURIComponent(b.booking_code)}`;

    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p>ระบบได้รับคำขอจองห้องประชุมของท่านเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างรอผู้ดูแลระบบตรวจสอบและอนุมัติ</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
        <tr><td style="padding:8px 0;color:#595963;width:140px;">รหัสการจอง</td><td style="padding:8px 0;font-weight:bold;color:#582c83;">${escHtml(b.booking_code)}</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">กิจกรรม</td><td style="padding:8px 0;font-weight:bold;border-top:1px solid #f0eef5;">${escHtml(b.activity_name)}</td></tr>
        ${b.organization_name ? `<tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">หน่วยงาน</td><td style="padding:8px 0;border-top:1px solid #f0eef5;">${escHtml(b.organization_name)}</td></tr>` : ""}
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">ห้องประชุม</td><td style="padding:8px 0;border-top:1px solid #f0eef5;">${escHtml(roomName)}</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">วันและเวลา</td><td style="padding:8px 0;border-top:1px solid #f0eef5;">${escHtml(schedule)}</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">ประเภท / ผังโต๊ะ</td><td style="padding:8px 0;border-top:1px solid #f0eef5;">${escHtml(meetingName)} • ${escHtml(layoutName)}</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">จำนวนผู้เข้าร่วม</td><td style="padding:8px 0;border-top:1px solid #f0eef5;">ผู้เข้าร่วม ${b.attendees_count} + เจ้าหน้าที่ ${b.staff_count} คน</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">อาหารและเครื่องดื่ม</td><td style="padding:8px 0;border-top:1px solid #f0eef5;white-space:pre-line;">${escHtml(catering)}</td></tr>
        <tr><td style="padding:8px 0;color:#595963;border-top:1px solid #f0eef5;">ประมาณการค่าใช้จ่าย</td><td style="padding:8px 0;font-weight:bold;color:#582c83;border-top:1px solid #f0eef5;">${totalDue.toLocaleString()} บาท</td></tr>
      </table>
      <div style="margin-top:20px;text-align:center;">
        <a href="${escHtml(statusUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">ตรวจสอบสถานะการจอง</a>
      </div>`;

    const subject = `[ระบบจองห้องประชุม] ยืนยันรับคำขอจอง ${b.booking_code} - ${b.activity_name}`;
    const textBody = [
      `เรียน คุณ${b.coordinator_name}`,
      `ระบบได้รับคำขอจองห้องประชุมรหัส ${b.booking_code} เรียบร้อยแล้ว`,
      `กิจกรรม: ${b.activity_name}`,
      `ห้อง: ${roomName}`,
      `วันเวลา: ${schedule}`,
      `ประมาณการค่าใช้จ่าย: ${totalDue.toLocaleString()} บาท`,
      `เช็กสถานะ: ${statusUrl}`,
    ].join("\n");

    return await sendEmailViaGasBridge({
      to,
      subject,
      htmlBody: renderEmailShell("ยืนยันรับคำขอจองห้องประชุม", `รหัส ${b.booking_code} • รออนุมัติ`, bodyHtml),
      textBody,
    });
  } catch (err) {
    console.error("Non-blocking Round 1 email failed:", err);
    return { ok: false, error: "ส่งอีเมลรอบที่ 1 ไม่สำเร็จ" };
  }
}

/**
 * Email Round 2: Sent when admin approves a booking.
 * - totalDue > 0: includes payment summary, bank details, invoice status, and `/pay?token=...` link to upload slip & request/confirm receipt.
 * - totalDue === 0 (e.g. free internal meeting with no catering): clean approval confirmation without slip upload CTA.
 */
export async function sendBookingApprovedEmail(
  db: D1Database,
  leadBookingId: string,
  origin?: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  try {
    const provider = await getActiveEmailProvider();
    if (!provider) return { ok: false, skipped: true };

    const settings = await getEmailAndPaymentSettings(db);
    if (!settings.email_notify_enabled) return { ok: false, skipped: true };

    const b = await fetchBookingForEmail(db, leadBookingId);
    const to = b?.coordinator_email?.trim();
    if (!b || !to) return { ok: false, skipped: true };

    const baseUrl = origin && origin.startsWith("https://") ? origin : SITE_URL;
    const roomName = ROOM_NAMES[b.room_id] || b.room_id;
    const sched = formatBookingSchedule(b);
    const schedule = `${sched.dateStr} (${sched.timeStr})`;
    const totalDue = bookingGrandTotal(b);
    const deposit = b.deposit_thb ?? 0;
    const hasPaymentDue = totalDue > 0 || deposit > 0;

    let payBlock = "";
    let payTextLine = "";
    if (hasPaymentDue) {
      const token = await ensurePaymentToken(db, leadBookingId);
      const payUrl = `${baseUrl}/pay?token=${encodeURIComponent(token)}`;
      const invoiceInfo = b.invoice_requested
        ? `<div style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:13px;">
             <strong>ข้อมูลออกใบเสร็จ/ใบแจ้งหนี้ที่ระบุไว้:</strong><br/>
             ${escHtml(b.invoice_name)}${b.invoice_branch ? ` (${escHtml(b.invoice_branch)})` : ""}<br/>
             เลขผู้เสียภาษี: ${escHtml(b.invoice_tax_id)}
           </div>`
        : `<div style="margin-top:12px;font-size:12px;color:#595963;">หากต้องการใบเสร็จ/ใบแจ้งหนี้ในนามหน่วยงาน สามารถกรอกรายละเอียดเพิ่มได้ในหน้าแนบสลิป</div>`;

      payBlock = `
        <div style="margin:16px 0;padding:16px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;">
          <div style="font-weight:bold;color:#92400e;margin-bottom:6px;">ขั้นตอนยืนยันการชำระเงิน</div>
          <div>ยอดค่าห้องและอาหารรวม: <strong>${totalDue.toLocaleString()} บาท</strong></div>
          ${deposit > 0 ? `<div>เงินมัดจำการจองห้อง (50% ของค่าห้อง 1 วัน): <strong>${deposit.toLocaleString()} บาท</strong></div>` : ""}
        </div>
        ${formatBankHtml(settings.bank_info)}
        ${invoiceInfo}
        <div style="margin-top:20px;text-align:center;">
          <a href="${escHtml(payUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#582c83;color:#ffffff;text-decoration:none;font-weight:bold;">แนบสลิปโอนเงิน / แจ้งข้อมูลใบเสร็จ</a>
        </div>`;
      const bankTextLine = formatBankText(settings.bank_info);
      payTextLine = `\nยอดรวม: ${totalDue.toLocaleString()} บาท${deposit > 0 ? ` (เงินมัดจำ ${deposit.toLocaleString()} บาท)` : ""}${bankTextLine}\nแนบสลิปและกรอกข้อมูลใบเสร็จได้ที่: ${payUrl}`;
    } else {
      payBlock = `
        <div style="margin:16px 0;padding:14px 16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;">
          <strong>สิทธิ์การใช้งานภายในองค์กร:</strong> ได้รับการอนุมัติเรียบร้อยแล้ว (ไม่มีค่าใช้จ่าย ไม่ต้องแนบสลิปโอนเงิน)
        </div>`;
    }

    const bodyHtml = `
      <p>เรียน คุณ${escHtml(b.coordinator_name)}</p>
      <p>คำขอจองห้องประชุมรหัส <strong>${escHtml(b.booking_code)}</strong> ของท่านได้รับการ <strong style="color:#047857;">อนุมัติ</strong> เรียบร้อยแล้ว</p>
      <table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:13px;">
        <tr><td style="padding:6px 0;color:#595963;width:130px;">กิจกรรม</td><td style="padding:6px 0;font-weight:bold;">${escHtml(b.activity_name)}</td></tr>
        <tr><td style="padding:6px 0;color:#595963;border-top:1px solid #f0eef5;">ห้องประชุม</td><td style="padding:6px 0;border-top:1px solid #f0eef5;">${escHtml(roomName)}</td></tr>
        <tr><td style="padding:6px 0;color:#595963;border-top:1px solid #f0eef5;">วันและเวลา</td><td style="padding:6px 0;border-top:1px solid #f0eef5;">${escHtml(schedule)}</td></tr>
      </table>
      ${payBlock}`;

    const subject = hasPaymentDue
      ? `[อนุมัติแล้ว] แจ้งชำระเงินและแนบสลิป ${b.booking_code} - ${b.activity_name}`
      : `[อนุมัติแล้ว] ยืนยันการจองห้องประชุม ${b.booking_code} - ${b.activity_name}`;

    const textBody = `เรียน คุณ${b.coordinator_name}\nคำขอจองห้องประชุม ${b.booking_code} (${b.activity_name}) ได้รับการอนุมัติแล้ว\nห้อง: ${roomName}\nวันเวลา: ${schedule}${payTextLine}`;

    return await sendEmailViaGasBridge({
      to,
      subject,
      htmlBody: renderEmailShell("คำขอจองห้องประชุมได้รับการอนุมัติ", `รหัส ${b.booking_code} • อนุมัติแล้ว`, bodyHtml),
      textBody,
    });
  } catch (err) {
    console.error("Non-blocking Round 2 email failed:", err);
    return { ok: false, error: "ส่งอีเมลรอบที่ 2 ไม่สำเร็จ" };
  }
}
