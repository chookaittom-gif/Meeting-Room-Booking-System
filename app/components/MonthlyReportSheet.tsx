import { thaiMonthYearFull } from "@/lib/monthly-report";
import type { MonthlyReport } from "@/lib/monthly-report";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";
import { baseBookingCode, resolveRoomRateTier } from "@/lib/types";
import { formatSetupTime } from "@/lib/booking-extras";

interface Props {
  report: MonthlyReport;
  monthKey: string;
  printedAt: string;
}

const THAI_ABBR_MONTHS = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function fmtMoney(n: number): string {
  return (n || 0).toLocaleString();
}

// ขนาดตัวอักษร: ค่าจริงอยู่ในตัวแปร CSS ด้านล่าง (งานพิมพ์ใช้ pt, หน้าจอใช้ px ที่เล็กกว่า)
const SZ = {
  body: "var(--rs-body)",
  title: "var(--rs-title)",
  subtitle: "var(--rs-heading)",
  h2: "var(--rs-heading)",
  table: "var(--rs-small)",
  annex: "var(--rs-small)",
  small: "var(--rs-small)",
  meta: "var(--rs-small)",
};

const SHEET_FONT = "'TH Sarabun New','TH SarabunPSK','TH Sarabun',sans-serif";

export default function MonthlyReportSheet({ report, monthKey, printedAt }: Props) {
  const approvedBookings = report.approved_bookings || [];
  const hasApprovedBookings = approvedBookings.length > 0;
  const internalCount = report.purposes?.find((p) => p.meeting_type === "internal")?.count ?? 0;
  const paidBookings = approvedBookings; // internal units are charged like external ones
  const fullDayPaidDays = paidBookings.filter((b) => resolveRoomRateTier(b.ends_at - b.starts_at) === "full_day").length;
  const halfDayPaidDays = paidBookings.filter((b) => resolveRoomRateTier(b.ends_at - b.starts_at) === "half_day").length;

  const sheetStyle: React.CSSProperties = {
    fontFamily: SHEET_FONT,
    fontSize: SZ.body,
    lineHeight: 1.38,
    color: "#000",
    maxWidth: "210mm",
    padding: "clamp(14px, 3.5vw, 12mm)",
  };
  const h2Style: React.CSSProperties = { fontSize: SZ.h2, marginBottom: "3px", lineHeight: 1.35 };
  const tableStyle: React.CSSProperties = {
    borderCollapse: "collapse",
    fontSize: SZ.table,
    lineHeight: 1.38,
    marginTop: "3px",
  };

  return (
    <div className="w-full">
      <style>{`
        @page {
          size: A4 portrait;
          margin: 12mm;
          @top-right {
            content: "หน้า " counter(page) " / " counter(pages);
            font-family: 'TH Sarabun New', 'TH SarabunPSK', 'TH Sarabun', sans-serif;
            font-size: 12pt;
            color: #333;
            vertical-align: bottom;
            padding-bottom: 2.5mm;
          }
        }
        .report-sheet { --rs-body: 14pt; --rs-title: 18pt; --rs-heading: 16pt; --rs-small: 12pt; }
        @media screen { .report-sheet { --rs-body: 14px; --rs-title: 18px; --rs-heading: 16px; --rs-small: 12px; } }
        .report-sheet th { overflow-wrap: normal; word-break: keep-all; text-align: center; vertical-align: middle; line-height: 1.4; }
        .report-sheet h2 { break-after: avoid; page-break-after: avoid; }
        .report-sheet section h2 { padding-top: 5px; }
        .report-page-break > header { padding-top: 4px; }
        @media screen and (max-width: 640px) {
          .report-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
          .report-scroll > table { min-width: 560px; }
          .report-scroll-annex > table { min-width: 680px; }
        }
        .report-sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          .no-print { display: none !important; }
          html, body { background: #fff !important; min-height: 0 !important; }
          body > header, body > footer, body > div[class*="h-[3px]"] { display: none !important; }
          .report-page { padding: 0 !important; min-height: 0 !important; }
          .report-sheet { box-shadow: none !important; border: none !important; margin: 0 !important; width: 100% !important; max-width: none !important; padding: 0 !important; }
          .report-scroll, .report-scroll-annex { overflow: visible !important; }
          .report-scroll > table, .report-scroll-annex > table { min-width: 0 !important; width: 100% !important; }
          .report-section { break-inside: avoid; page-break-inside: avoid; }
          .report-page-break { break-before: page !important; page-break-before: always !important; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>

      {/* แผ่นที่ 1: สรุปภาพรวมและสถิติ */}
      <div
        className="report-sheet bg-white mx-auto shadow-[0_2px_16px_rgba(88,44,131,0.10)] border border-[#e4e2ea]"
        style={sheetStyle}
      >
        {/* หัวรายงาน */}
        <header className="text-center mb-3 pb-2 border-b border-[#d4d4d8] report-section">
          <p>มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</p>
          <h1 className="font-bold" style={{ fontSize: SZ.title, margin: "1px 0" }}>
            รายงานสรุปการใช้บริการห้องประชุม
          </h1>
          <p className="font-bold" style={{ fontSize: SZ.subtitle }}>
            ประจำเดือน {thaiMonthYearFull(monthKey)}
          </p>
          <p style={{ fontSize: SZ.meta, marginTop: "3px", color: "#333" }}>
            ข้อมูล ณ วันที่ {printedAt} | หน่วยงานที่รับผิดชอบข้อมูล:{" "}
            <span style={{ whiteSpace: "nowrap" }}>งานอาคารสถานที่ ศูนย์การศึกษาลำปาง</span>
          </p>
        </header>

        {/* 1. สรุปภาพรวม */}
        <section className="report-section mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            1. สรุปภาพรวมการให้บริการ
          </h2>
          <ul className="space-y-0.5" style={{ paddingLeft: "1.4em", listStyle: "disc" }}>
            <li>จำนวนวันเปิดให้บริการในเดือนนี้ (วันทำการ): {report.operational_days} วัน</li>
            <li>
              จำนวนห้องประชุมทั้งหมดที่อยู่ในการดูแล: {report.total_rooms} ห้อง
              {report.rooms.length > 0 && (
                <ul className="mt-0.5" style={{ paddingLeft: "1.4em", listStyle: "circle" }}>
                  {report.rooms.map((r) => (
                    <li key={r.room_id}>{r.room_name}</li>
                  ))}
                </ul>
              )}
            </li>
            <li>จำนวนการจองและเข้าใช้งานรวม (อนุมัติ): {fmt(report.total_bookings)} ครั้ง</li>
            <li>จำนวนชั่วโมงการใช้งานรวมทั้งหมด: {fmt(report.total_hours)} ชั่วโมง</li>
            <li>
              อัตราการครองใช้ห้องประชุมเฉลี่ย: {fmt(report.overall_utilization_pct)}%
              <span style={{ fontSize: SZ.small, color: "#444" }}>
                {" "}
                (คิดจากชั่วโมงให้บริการ {report.operational_days} วัน × 8 ชม./วัน × {report.total_rooms} ห้อง)
              </span>
            </li>
          </ul>
        </section>

        {/* 2. ตารางรายห้อง */}
        <section className="mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            2. ตารางสถิติการใช้งานห้องประชุม
          </h2>
          <p className="sm:hidden print:hidden" style={{ fontSize: "13px", color: "#6b6b76" }}>ปัดตารางไปทางซ้ายเพื่อดูคอลัมน์ที่เหลือ</p>
          <div className="report-scroll"><table className="w-full table-fixed" style={tableStyle}>
            <thead>
              <tr style={{ backgroundColor: "#f0eaf6" }}>
                <th style={{ ...tdStyle, width: "34%" }}>ชื่อห้องประชุม</th>
                <th style={{ ...tdStyle, width: "14%" }}>จำนวนครั้ง<br />(ครั้ง)</th>
                <th style={{ ...tdStyle, width: "13%" }}>ชั่วโมงรวม<br />(ชม.)</th>
                <th style={{ ...tdStyle, width: "15%" }}>อัตรา<br />การใช้<br />(%)</th>
                <th style={{ ...tdStyle, width: "24%" }}>กิจกรรมที่<br />จองหลัก</th>
              </tr>
            </thead>
            <tbody>
              {report.rooms.map((r) => (
                <tr key={r.room_id}>
                  <td style={tdStyle}>{r.room_name}</td>
                  <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(r.count)}</td>
                  <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(r.hours)}</td>
                  <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(r.utilization_pct)}</td>
                  <td style={tdStyle}>{r.top_project || "–"}</td>
                </tr>
              ))}
              <tr style={{ backgroundColor: "#faf7fd", fontWeight: "bold" }}>
                <td style={tdStyle}>รวมทั้งสิ้น</td>
                <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(report.total_bookings)}</td>
                <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(report.total_hours)}</td>
                <td style={{ ...tdStyle, textAlign: "center" }}>{fmt(report.overall_utilization_pct)}</td>
                <td style={tdStyle}>–</td>
              </tr>
            </tbody>
          </table></div>
        </section>

        {/* 3. จำแนกตามประเภทการใช้งาน */}
        <section className="report-section mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            3. จำแนกสถิติตามประเภทการใช้งาน
          </h2>
          {report.purposes.length === 0 ? (
            <p>ไม่มีการใช้งานในเดือนนี้</p>
          ) : (
            <ul className="space-y-0.5" style={{ paddingLeft: "1.4em", listStyle: "disc" }}>
              {report.purposes.map((p) => (
                <li key={p.meeting_type}>
                  {p.label_th}: {fmt(p.count)} ครั้ง ({fmt(p.pct)}%)
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 4. สรุปประมาณการรายรับและค่าใช้จ่าย */}
        <section className="mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            4. สรุปประมาณการรายรับและค่าใช้จ่าย (คำขอที่อนุมัติ)
          </h2>
          <p className="sm:hidden print:hidden" style={{ fontSize: "13px", color: "#6b6b76" }}>ปัดตารางไปทางซ้ายเพื่อดูคอลัมน์ที่เหลือ</p>
          <div className="report-scroll"><table className="w-full table-fixed" style={tableStyle}>
            <thead>
              <tr style={{ backgroundColor: "#f0eaf6" }}>
                <th style={{ ...tdStyle, width: "34%" }}>รายการรายรับ/ค่าบริการ</th>
                <th style={{ ...tdStyle, width: "18%" }}>จำนวนเงิน<br />(บาท)</th>
                <th style={{ ...tdStyle, width: "48%" }}>หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={tdStyle}>ค่าบำรุงสถานที่/ค่าห้องประชุม</td>
                <td style={{ ...tdStyle, textAlign: "right" }}>{fmtMoney(report.financial.room_fee_thb)}</td>
                <td style={tdStyle}>
                  คำนวณตามประเภทห้อง ประเภทงาน และช่วงเวลา (เต็มวัน / ครึ่งวัน ≤ 4 ชม.)
                  {(fullDayPaidDays > 0 || halfDayPaidDays > 0 || internalCount > 0) && (
                    <>
                      {" ("}
                      {[
                        fullDayPaidDays > 0 ? `เต็มวัน ${fullDayPaidDays} วัน` : null,
                        halfDayPaidDays > 0 ? `ครึ่งวัน ${halfDayPaidDays} วัน` : null,
                        internalCount > 0 ? `ภายในองค์กร ${internalCount} ครั้ง` : null,
                      ].filter(Boolean).join(" · ")}
                      {")"}
                    </>
                  )}
                </td>
              </tr>
              <tr>
                <td style={tdStyle}>ค่าอาหารและเครื่องดื่ม</td>
                <td style={{ ...tdStyle, textAlign: "right" }}>{fmtMoney(report.financial.catering_fee_thb)}</td>
                <td style={tdStyle}>รวมอาหารว่างและอาหารกลางวันทุกรายการ</td>
              </tr>
              <tr style={{ backgroundColor: "#faf7fd", fontWeight: "bold" }}>
                <td style={tdStyle}>ยอดรวมทั้งสิ้น (รวม VAT)</td>
                <td style={{ ...tdStyle, textAlign: "right" }}>{fmtMoney(report.financial.grand_total_thb)}</td>
                <td style={tdStyle}>ยอดประมาณการรายรับรวมของงานที่อนุมัติ</td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, color: "#582c83" }}>เงินมัดจำการจองห้อง</td>
                <td style={{ ...tdStyle, textAlign: "right", color: "#582c83", fontWeight: "bold" }}>
                  {fmtMoney(report.financial.deposit_thb)}
                </td>
                <td style={{ ...tdStyle, color: "#582c83" }}>
                  เงินมัดจำล่วงหน้าเพื่อยืนยันสิทธิ์ตามอัตราห้อง/ประเภทงาน (ไม่นับรวมซ้ำในยอดรวมข้างต้น)
                </td>
              </tr>
            </tbody>
          </table></div>
        </section>

        {/* 5. สรุปรายการอาหารและเครื่องดื่มที่ให้บริการ */}
        <section className={report.catering.length === 0 ? "report-section mb-2.5" : "mb-2.5"}>
          <h2 className="font-bold" style={h2Style}>
            5. สรุปรายการอาหารและเครื่องดื่มที่ให้บริการ (คำขอที่อนุมัติ)
          </h2>
          {report.catering.length === 0 ? (
            <p style={{ marginTop: "2px" }}>ไม่มีรายการสั่งอาหารและเครื่องดื่มในเดือนนี้</p>
          ) : (
            <><p className="sm:hidden print:hidden" style={{ fontSize: "13px", color: "#6b6b76" }}>ปัดตารางไปทางซ้ายเพื่อดูคอลัมน์ที่เหลือ</p>
          <div className="report-scroll"><table className="w-full table-fixed" style={tableStyle}>
              <thead>
                <tr style={{ backgroundColor: "#f0eaf6" }}>
                  <th style={{ ...tdStyle, width: "9%" }}>ลำดับ</th>
                  <th style={tdStyle}>รายการอาหาร / เครื่องดื่ม</th>
                  <th style={{ ...tdStyle, width: "16%" }}>จำนวนรวม<br />(ชุด)</th>
                  <th style={{ ...tdStyle, width: "20%" }}>ยอดเงินรวม<br />(บาท)</th>
                </tr>
              </thead>
              <tbody>
                {report.catering.map((item, idx) => (
                  <tr key={item.item_code}>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{idx + 1}</td>
                    <td style={tdStyle}>{item.item_name}</td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>{fmtMoney(item.quantity)}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{fmtMoney(item.subtotal)}</td>
                  </tr>
                ))}
                <tr style={{ backgroundColor: "#faf7fd", fontWeight: "bold" }}>
                  <td style={{ ...tdStyle, textAlign: "center" }} colSpan={2}>
                    รวมค่าอาหารและเครื่องดื่มทั้งสิ้น
                  </td>
                  <td style={{ ...tdStyle, textAlign: "center" }}>
                    {fmtMoney(report.catering.reduce((sum, item) => sum + item.quantity, 0))}
                  </td>
                  <td style={{ ...tdStyle, textAlign: "right" }}>
                    {fmtMoney(report.financial.catering_fee_thb)}
                  </td>
                </tr>
              </tbody>
            </table></div></>
          )}
        </section>

        {/* 6. สรุปสถานะคำขอจองอื่น ๆ */}
        <section className="report-section mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            6. สรุปสถานะคำขอจองอื่น ๆ (ไม่นับรวมในสถิติการใช้งานและรายรับ)
          </h2>
          <ul className="space-y-0.5" style={{ paddingLeft: "1.4em", listStyle: "disc" }}>
            <li>
              ยกเลิกการจอง: {fmt(report.cancelled_count)} ครั้ง
            </li>
          </ul>
        </section>

        {/* 7-8 อยู่หน้าเดียวกัน ไม่ให้ข้อ 8 หลุดไปหน้าใหม่ลำพัง */}
        <div className="report-section">
        {/* 7. สรุปรายการคำขอที่ได้รับการอนุมัติ */}
        <section className="mb-2.5">
          <h2 className="font-bold" style={h2Style}>
            7. สรุปรายการคำขอที่ได้รับการอนุมัติ
          </h2>
          {hasApprovedBookings ? (
            <p>
              มีรายการคำขอที่ได้รับการอนุมัติทั้งสิ้น <strong>{fmt(report.total_bookings)}</strong> คำขอ (รวม <strong>{approvedBookings.length}</strong> วัน แสดงรายละเอียดรายวันในตารางแนบท้าย)
            </p>
          ) : (
            <p style={{ color: "#555" }}>ไม่มีรายการคำขอที่อนุมัติในเดือนนี้</p>
          )}
        </section>

        {/* 8. การยืนยันจากระบบ */}
        <section className="report-section">
          <h2 className="font-bold" style={h2Style}>
            8. ข้อมูลการยืนยันจากระบบ
          </h2>
          <p>
            จัดทำโดย: ระบบจองห้องประชุมอัตโนมัติ มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง
          </p>
        </section>
        </div>
      </div>

      {/* แผ่นที่ 2: รายละเอียดรายการจองที่อนุมัติ (ถ้ามีรายการ) */}
      {hasApprovedBookings && (
        <div
          className="report-sheet report-page-break bg-white mx-auto shadow-[0_2px_16px_rgba(88,44,131,0.10)] border border-[#e4e2ea] mt-8"
          style={sheetStyle}
        >
          {/* หัวตารางหน้า 2 */}
          <header className="text-center mb-1.5 pb-1 border-b border-[#d4d4d8] report-section">
            <p>มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</p>
            <h2 className="font-bold" style={{ fontSize: SZ.title, margin: "1px 0" }}>
              รายละเอียดรายการจองห้องประชุมที่ได้รับการอนุมัติ
            </h2>
            <p className="font-bold" style={{ fontSize: SZ.subtitle }}>
              ประจำเดือน {thaiMonthYearFull(monthKey)}
            </p>
          </header>

          {/* ตารางรายการจองที่อนุมัติ: ไม่ครอบด้วย report-section เพื่อให้แถวไหลต่อข้ามหน้าได้ */}
          <div className="report-scroll report-scroll-annex"><table
            className="w-full table-fixed"
            style={{ ...tableStyle, fontSize: SZ.annex, lineHeight: 1.2, marginTop: "2px" }}
          >
            <thead>
              <tr style={{ backgroundColor: "#f0eaf6" }}>
                <th style={{ ...annexTdStyle, width: "9%", whiteSpace: "nowrap" }}>ลำดับ</th>
                <th style={{ ...annexTdStyle, width: "19%" }}>วันที่-เวลา</th>
                <th style={{ ...annexTdStyle, width: "15%" }}>ห้องประชุม</th>
                <th style={annexTdStyle}>ชื่อกิจกรรม / โครงการ</th>
                <th style={{ ...annexTdStyle, width: "18%" }}>ผู้ขอจอง /<br />โทรศัพท์</th>
                <th style={{ ...annexTdStyle, width: "8%" }}>ผู้เข้า<br />ร่วม<br />(คน)</th>
                <th style={{ ...annexTdStyle, width: "14%" }}>ยอดรวม<br />(บาท)</th>
              </tr>
            </thead>
            <tbody>
              {approvedBookings.map((b, idx) => {
                const isHalfDay = resolveRoomRateTier(b.ends_at - b.starts_at) === "half_day";
                const tierLabel = (isHalfDay ? "ครึ่งวัน (≤ 4 ชม.)" : "เต็มวัน") + (b.meeting_type === "internal" ? " · ภายใน" : "");
                return (
                <tr key={b.id || idx}>
                  <td style={{ ...annexTdStyle, textAlign: "center" }}>{idx + 1}</td>
                  <td style={annexTdStyle}>
                    <div className="font-semibold">{formatThaiEpochDate(b.starts_at, false)}</div>
                    <div style={{ color: "#444" }}>
                      {formatThaiEpochTime(b.starts_at)} – {formatThaiEpochTime(b.ends_at)}
                    </div>
                    <div style={{ color: "#555" }}>{tierLabel}</div>
                    {formatSetupTime(b) && (
                      <div style={{ color: "#666" }}>เข้าจัดเตรียม {formatSetupTime(b)}</div>
                    )}
                  </td>
                  <td style={annexTdStyle}>{b.room_name}</td>
                  <td style={annexTdStyle}>
                    <div className="font-bold">{b.activity_name}</div>
                    {b.project_name && (
                      <div style={{ color: "#555" }}>
                        โครงการ: {b.project_name}
                      </div>
                    )}
                    <div style={{ color: "#666" }}>
                      รหัส: {baseBookingCode(b.booking_code)}{b.days_total > 1 ? ` (วันที่ ${b.day_index}/${b.days_total})` : ""}
                    </div>
                  </td>
                  <td style={annexTdStyle}>
                    <div>{b.coordinator_name}</div>
                    {b.coordinator_phone && (
                      <div style={{ color: "#555", whiteSpace: "nowrap" }}>{b.coordinator_phone}</div>
                    )}
                  </td>
                  <td style={{ ...annexTdStyle, textAlign: "center" }}>
                    {fmt(b.attendees_count)}
                  </td>
                  <td style={{ ...annexTdStyle, textAlign: "right", fontWeight: "600" }}>
                    <div>{fmtMoney(b.total_amount_thb)}</div>
                    {(b.deposit_thb || 0) > 0 && (
                      <div style={{ color: "#582c83", fontWeight: "normal" }}>
                        มัดจำ {fmtMoney(b.deposit_thb)}
                      </div>
                    )}
                  </td>
                </tr>
                );
              })}
              <tr style={{ backgroundColor: "#faf7fd", fontWeight: "bold" }}>
                <td style={{ ...annexTdStyle, textAlign: "center" }} colSpan={5}>
                  รวมทั้งสิ้น ({approvedBookings.length} รายการ)
                </td>
                <td style={{ ...annexTdStyle, textAlign: "center" }}>
                  {fmtMoney(approvedBookings.reduce((sum, b) => sum + (b.attendees_count || 0), 0))}<br />คน-วัน
                </td>
                <td style={{ ...annexTdStyle, textAlign: "right", color: "#582c83" }}>
                  <div>{fmtMoney(approvedBookings.reduce((sum, b) => sum + (b.total_amount_thb || 0), 0))}</div>
                  {report.financial.deposit_thb > 0 && (
                    <div style={{ fontWeight: "normal" }}>
                      มัดจำรวม {fmtMoney(report.financial.deposit_thb)}
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
          </table></div>

          {/* ท้ายแผ่นที่ 2 */}
          <footer className="report-section mt-1.5 pt-1" style={{ borderTop: "1px dashed #ccc", fontSize: SZ.annex, color: "#555" }}>
            <div className="flex justify-between items-center gap-2">
              <span>จัดทำโดย: ระบบจองห้องประชุมอัตโนมัติ มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</span>
              <span className="whitespace-nowrap shrink-0">ข้อมูล ณ {printedAt}</span>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}

export function buildPrintedAt(): string {
  const nowIct = new Date(Date.now() + 7 * 3600 * 1000);
  return `${String(nowIct.getUTCDate()).padStart(2, "0")} ${THAI_ABBR_MONTHS[nowIct.getUTCMonth()]} ${nowIct.getUTCFullYear() + 543} เวลา ${String(nowIct.getUTCHours()).padStart(2, "0")}:${String(nowIct.getUTCMinutes()).padStart(2, "0")} น.`;
}

const tdStyle: React.CSSProperties = {
  border: "1px solid #000",
  padding: "3px 6px",
  verticalAlign: "top",
};

const annexTdStyle: React.CSSProperties = {
  ...tdStyle,
  padding: "2px 4px",
  overflowWrap: "break-word",
};
