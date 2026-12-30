# Handoff Documentation: ระบบจองห้องประชุม

มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง (Suan Dusit University, Lampang Center)

---

## 📌 ข้อมูลโปรเจกต์และลิงก์สำคัญ

- **GitHub Repository**: [https://github.com/chookaittom-gif/Meeting-Room-Booking-System](https://github.com/chookaittom-gif/Meeting-Room-Booking-System)
- **Live Production URL**: [https://meeting-room-booking-system.chookait-tom.workers.dev/](https://meeting-room-booking-system.chookait-tom.workers.dev/)
- **Latest Deployed Version**: `f621b7b9-1f19-4005-a7c3-9efb7b264012` (commit `c003727`)
- **Cloudflare D1 Database**:
  - Dashboard: [https://dash.cloudflare.com/17abb4914aa1cbfcf03edddedbaea672/workers/d1/databases/62750b8e-5aef-4c94-af6f-e5d9a71f7d28/metrics](https://dash.cloudflare.com/17abb4914aa1cbfcf03edddedbaea672/workers/d1/databases/62750b8e-5aef-4c94-af6f-e5d9a71f7d28/metrics)
  - Database Name: `meeting_db`
  - Database ID: `62750b8e-5aef-4c94-af6f-e5d9a71f7d28`
  - Binding: `DB`

---

## ✅ งานล่าสุด (30 ธันวาคม 2569) — ย่อสรุปรายเดือน Telegram เมื่อใช้เกิน 3 ห้อง (deploy แล้ว)

- `lib/telegram-service.ts`: ใช้เกิน 3 ห้อง แสดง 3 ห้องที่ใช้มากสุด + `…และอีก N ห้อง` + ปุ่มเปิด `/report?month=YYYY-MM`; ไม่เกิน 3 ห้องเหมือนเดิม; PDF เหมือนเดิม
- แก้ test `phase33` ให้ตรึงนาฬิกา (วันที่ตายตัว 2026-12-30 กลายเป็นอดีต)
- ผ่าน: typecheck, lint, test 376 ข้อ; production และการส่ง Telegram จริง: ไม่ได้รัน
- Latest Deployed Version: `f621b7b9-1f19-4005-a7c3-9efb7b264012`; commit `c003727` (test `b3894d6`); ไม่แตะ DB
- smoke check production: `/` 200, `/report?month=2026-12` 200, `/api/admin/telegram` ไม่มี cookie 401; ดูตัวอย่างข้อความได้จากปุ่มทดสอบในการตั้งค่า Telegram
- ย้อนกลับ: `git revert c003727` แล้ว `npm run deploy` (เวอร์ชันก่อนหน้า `5be76b13-ed0a-43bc-bdbe-43f478d7e61d`)

## ✅ งานล่าสุด (28 ธันวาคม 2569) — กันการ์ด LINE งานวันนี้ส่งซ้ำ (deploy แล้ว)

- `lib/line-service.ts`: จองแถว (claim) ก่อน push ในเส้นทางส่งทันที; เพิ่ม test ใน `tests/phase39-line-batch.test.ts`
- ผ่าน: test ทั้งชุด 375 ข้อ, `tsc --noEmit`, lint (ไม่มี error); production `/` และ `/admin` ตอบ 200; การส่ง LINE จริงยังไม่ได้ตรวจบน production
- Latest Deployed Version: `5be76b13-ed0a-43bc-bdbe-43f478d7e61d`; rollback `e4fde9f2-2132-468e-847a-8f23ff581feb`; commit `bc8f25f`; ไม่แตะ DB

## ✅ งานล่าสุด (28 ธันวาคม 2569) — quick audit ของการแจ้งเตือน LINE แบบรวมชุด (ตรวจอย่างเดียว)

- ตรวจ commit `83f6732`; test phase6/31/38/39 ผ่าน 38 ข้อ, `tsc --noEmit` ผ่าน; lint, test ทั้งชุด และ production: ไม่ได้รัน
- รายงานอยู่ในเครื่องเท่านั้นที่ `QUICK-AUDIT.md` (ห้าม commit); ไม่แก้โค้ด ไม่ deploy

## ✅ งานล่าสุด (28 ธันวาคม 2569) — แจ้งเตือน LINE แบบรวมชุด 15 นาที (deploy แล้ว)

- การจอง/อนุมัติเข้าคิว ส่งพร้อมกันเมื่อรายการแรกรอครบ 15 นาที (การ์ดเรียงลงมา สูงสุด 5 ต่อ push); ใช้ห้องวันนี้ส่งทันที; ยกเลิกก่อนส่งตัดออก; ลองรวม 3 ครั้ง; แถวเก่าเกิน 1 ชั่วโมงไม่ส่ง; Telegram/อีเมลเหมือนเดิม
- cron ใหม่ `* * * * *` (แยกจาก `0 22 * * *` ด้วย `controller.cron`); ไฟล์: `lib/line-service.ts`, `app/api/bookings/route.ts`, `app/api/bookings/[id]/status/route.ts`, `worker.ts`, `wrangler.jsonc`, test phase 6/31/38/39
- ตรวจ: typecheck ผ่าน, lint ผ่าน (warning เดิม), test 374/374, build ผ่าน, cron ในเครื่อง (token ปลอม) บันทึก failed attempts 1; production `/` `/calendar` `/admin` = 200, PATCH status ไม่ล็อกอิน = 401, cron รายนาทีรัน Ok
- **ยังไม่ได้ทดสอบ**: ข้อความรวมเข้ากลุ่ม LINE จริง (รอการจองจริง แล้วตรวจ `line_notifications`)
- ความเสี่ยง: ถ้าการ์ดหนึ่งใบผิดรูปแบบ LINE จะปฏิเสธทั้งชุด (สูงสุด 5 รายการ)
- Latest Deployed Version: `e4fde9f2-2132-468e-847a-8f23ff581feb`; commit `83f6732`; ไม่แตะโครงสร้าง DB
- **ย้อนกลับ: อย่าใช้ `wrangler rollback`** (cron trigger ไม่ย้อนตาม โค้ดเก่าจะส่งสรุป Telegram รายวันทุกนาที) ให้ `git revert 83f6732` แล้ว `npm run deploy` (เวอร์ชันก่อนหน้า `17d3be1a-0d5e-4766-a97d-3596d2c88823`); รายการที่ค้างคิวตอนย้อนจะไม่ถูกส่ง

## ✅ งานล่าสุด (27 ธันวาคม 2569) — ตัวอักษรมือถือให้ตรงกับคอม (deploy แล้ว)

- มือถือ/แท็บเล็ตใช้แบบเดียวกับคอม: รายการ 6 ห้อง + กล่อง 3 ขั้นตอน 13px, ความจุชิดขวา, ชื่อเจ้าหน้าที่ประสานงานหนา 600 (แทนข้อตกลงเดิมที่ให้มือถือคงแบบเก่า)
- ไฟล์: `app/page.tsx`, `app/components/CoordinatorContactCard.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 368/368, ดูจอ 375px และ 1904px บนเครื่อง; production `/`, `/status`, `/pay`, `/book`, `/book/success`
- Latest Deployed Version: `40ac7058-c62c-45c2-937f-e1f09b6e8957`; rollback `38d18b36-ea83-452b-adbe-f7e41cecba29`; commit `03bce5c`; ไม่แตะ DB

## ✅ งานล่าสุด (27 ธันวาคม 2569) — ตัวอักษรหน้าแรกบนคอม (deploy แล้ว)

- คอม (≥1024px): รายการ 6 ห้อง 13px แถวละห้อง ความจุชิดขวา, กล่อง 3 ขั้นตอน 13px, ชื่อเจ้าหน้าที่ประสานงานหนา 600 (การ์ดใช้ร่วมหลายหน้า); มือถือ/แท็บเล็ตคงเดิมตามที่ผู้ใช้ตกลง
- ไฟล์: `app/page.tsx`, `app/components/CoordinatorContactCard.tsx`
- ตรวจ: typecheck ผ่าน, lint exit 0, test 368/368, ดูจอ 1904px และ 375px บนเครื่อง; production `/`, `/status`, `/pay`, `/book`, `/book/success` = 200
- Latest Deployed Version: `38d18b36-ea83-452b-adbe-f7e41cecba29`; rollback `06a8efd1-196b-45da-bfd6-07ecbdd14c53`; commit `eae8f1b`; ไม่แตะ DB

## ✅ งานล่าสุด (26 ธันวาคม 2569) — ข้อความชำระเงินหน้าแรกและหน้าจองสำเร็จ (deploy แล้ว)

- ทุกการจองมีค่าใช้จ่าย จึงตัดคำว่า "กรณีมีค่าใช้จ่าย" ใน `app/page.tsx`, `app/book/success/page.tsx`: commit `a66ab97`
- ตรวจ: `npm run typecheck` PASS, `npm run lint` PASS, test 368/368 PASS
- production `/` `/book/success` = 200, แสดงข้อความใหม่, ไม่มี console error
- Latest Deployed Version: `06a8efd1-196b-45da-bfd6-07ecbdd14c53`; rollback `npx wrangler rollback 4f531deb-1e26-40ef-b97f-62ba0a58485e`

## ✅ งานล่าสุด (26 ธันวาคม 2569) — ตรวจ UI มือถือ+คอมหลัง deploy (ผ่าน, ไม่แก้โค้ด)

- production `/` `/calendar` `/book` `/status` `/stats` ที่ 375/768/1024/1440px: HTTP 200, ไม่มีเลื่อนแนวนอน, ไม่มี console error, ไม่มีตัวอักษรต่ำกว่า 11px
- จุดเล็กที่ไม่ได้แก้: ลิงก์ "กลับหน้าหลัก" ใน `/status` สูง 18px (ลิงก์ในประโยค)
- ยังไม่ได้ทดสอบบนมือถือจริง และไม่ได้ตรวจหน้า admin / ขั้นตอนฟอร์มถัดไป

## ✅ งานล่าสุด (26 ธันวาคม 2569) — audit UI เดสก์ท็อป และแก้ 5 ข้อ (deploy แล้ว)

- ตรวจ production: คะแนน 14/20, P2 หลัก = ตัวอักษร 12px, หัวเว็บ/การ์ดห้องที่ 1024px, ชื่อห้องการบินไม่ตรงกัน, +100% เมื่อเดือนก่อนเป็น 0
- รายงานเต็ม: `.impeccable/` (audit-storage)
- ผู้ใช้อนุมัติแก้ 5 ข้อ แล้วสั่ง commit + deploy: commit `9068015`
- ไฟล์: `app/page.tsx`, `app/layout.tsx`, `app/components/PublicCalendar.tsx`, `lib/types.ts`, `lib/stats.ts`, `tests/phase8-stats.test.ts` (ข้อความ 14px บนจอคอม, ชื่อระบบแสดงตั้งแต่ 1024px, การ์ดห้องไม่ยืดที่ 1024-1279px, ชื่อย่อห้อง, % เทียบเดือนก่อนเป็น — เมื่อเดือนก่อน 0)
- ตรวจ: typecheck PASS, lint PASS (warning เดิม), test 368/368 PASS; UI local 1024/1440/375px + `/calendar`; production `/` `/calendar` `/book` `/status` `/stats` `/api/stats` = 200, `/stats` แสดง —, `/` ที่ 1024px ไม่มี console error; ไม่มี migration
- Latest Deployed Version: `4f531deb-1e26-40ef-b97f-62ba0a58485e`; rollback `npx wrangler rollback 88a0bf63-55ce-47ea-9b20-97330be6dd72` (เวอร์ชันที่รันก่อนหน้า ซึ่งไฟล์นี้ไม่ได้บันทึกที่มา)

## ✅ งานล่าสุด (25 ธันวาคม 2569) — dropdown รายงานย้อนได้ถึงการจองแรกสุด (deploy แล้ว)

- **แก้**: ย้อนหลังถึงเดือนของการจองอนุมัติแรกสุด (อย่างน้อย 12 เดือน); ไม่เพิ่มปีล่วงหน้าแบบตายตัว เพราะจองล่วงหน้าได้ไม่เกิน 365 วัน
- **ไฟล์**: `lib/monthly-report.ts`, `tests/phase12-stats-report.test.ts`
- **Latest Deployed Version**: `3eb30e19-afb8-457d-ab3f-7fbcab1c4526` (commit `0c5fa41`); rollback `npx wrangler rollback 2b3b5d2c-4f46-46bb-8a3e-ee8185471a48`
- **ตรวจ**: typecheck, lint, test 367/367 ผ่าน; production `/report`, `/` ตอบ 200, ตัวเลือก ม.ค. 2569 – ม.ค. 2570

## ✅ งานล่าสุด (25 ธันวาคม 2569) — dropdown รายงานเลือกเดือนล่วงหน้าได้ (deploy แล้ว)

- **แก้**: `/report` แสดง 12 เดือนย้อนหลัง + ล่วงหน้าถึงเดือนของการจองอนุมัติล่าสุด, ติดป้าย "(ล่วงหน้า)"
- **ไฟล์**: `lib/monthly-report.ts` (`reportMonthOptions`), `app/report/page.tsx`, `app/components/ReportToolbar.tsx`, `tests/phase12-stats-report.test.ts`
- **Latest Deployed Version**: `2b3b5d2c-4f46-46bb-8a3e-ee8185471a48` (commit `b010293`); rollback `npx wrangler rollback 55683aaa-a362-4742-b60d-d137b7fff9b4`
- **ตรวจ**: typecheck ผ่าน, test 367/367, lint exit 0 (รอบแรกออก exit 1 ทำซ้ำไม่ได้); production `/report`, `/report?month=2027-01`, `/` ตอบ 200 และมีตัวเลือกมกราคม 2570

## ✅ งานล่าสุด (25 ธันวาคม 2569) — ยืนยันปิดงาน

- ไม่มีงานพัฒนาค้าง; production `55683aaa-a362-4742-b60d-d137b7fff9b4`
- ตรวจอ่านอย่างเดียว: การส่งอีเมลบน production ไม่ได้ปิด และมี secret ของ GAS bridge (ยังไม่ได้ลองส่งจริง)
- **ผู้ใช้จะทดสอบเอง** (ไม่ผ่านค่อยเปิดงานแก้): อีเมลยืนยันจากใบจองจริง, ข้อความ Telegram ตอนเปลี่ยนห้อง (แจ้งกลุ่มก่อน แล้วยกเลิกใบทดสอบ), เว็บบนมือถือจริง, รายงาน PDF เข้ากลุ่มเช้า 30 ธ.ค.
- ปล่อยไว้ตามเดิม: `.gitignore` ที่แก้ค้าง, `.ignore`, โฟลเดอร์สรุปวาระ

## ✅ งานล่าสุด (25 ธันวาคม 2569) — แก้ข้อความอีเมลหน้าจองสำเร็จ (deploy แล้ว, ปิดงาน)

- **แก้**: `app/book/success/page.tsx` ไม่บอกว่าส่งอีเมลแล้ว เปลี่ยนเป็นให้เก็บรหัสอ้างอิงไว้ตรวจสอบสถานะ (ปิดข้อสังเกตจากรอบทดสอบ)
- **Latest Deployed Version**: `55683aaa-a362-4742-b60d-d137b7fff9b4` (commit `996cfed`); rollback `npx wrangler rollback 385d4175-7d7e-4d21-96f4-a8c0b52b33b2`
- **ตรวจ**: typecheck, lint, unit 365/365, e2e 15/15, หน้าจอ 320px ไม่ล้น; production 7 หน้า 200, `/api/admin/me` 401, ข้อความใหม่แสดงแล้ว

## ✅ งานล่าสุด (25 ธันวาคม 2569) — ทดสอบรอบปิดงาน (ไม่แก้โค้ด ไม่ deploy)

- **ผล local**: typecheck, lint (มีแต่ warning), unit 365/365, e2e 15/15 (Chrome ในเครื่อง); playwright-cli ตรวจ 10 หน้า × 4 ความกว้าง (320/375/768/1280) ไม่พบ console error, request ล้ม หรือล้นแนวนอน
- **flow ที่กดจริง (local)**: จองครบ 5 หน้า (กดยืนยันสองครั้งส่งครั้งเดียว), ยกเลิกเอง, ผู้ดูแลแก้ห้อง/เวลา (ชนห้อง 409 และขั้นต่ำ 2 ชม. แจ้งถูกต้อง), ผู้ดูแลยกเลิก, เปิดหน้าตั้งค่า, Audit, export CSV, ปฏิทิน, logout แล้ว API ผู้ดูแล 401; ลบแถว E2E แล้ว
- **รอบเพิ่ม (local)**: เมนูตั้งค่า 5 หน้าเปิดได้ที่จอ 375px ไม่ล้น; จองภายนอก 3 วันพร้อมอาหารกลางวันและอาหารว่าง ยอด 82,500 ตรงกันทั้งหน้าสรุป หน้าสำเร็จ และหน้าผู้ดูแล; อนุมัติใบ pending และยกเลิกใบ pending ได้; ย้ายห้องแล้วคิดค่าห้องใหม่ถูก; บันทึกราคาอาหารและราคาห้องแล้ว API สาธารณะเปลี่ยนตาม และคืนค่าเดิมแล้ว
- **ไม่ได้ทดสอบ**: บันทึกฟอร์มอีเมล/บัญชีธนาคารและภาพผังโต๊ะ, เพิ่ม/แก้บัญชีผู้ดูแลผ่านหน้าจอ, เมนูอาหารแยกรายวัน, ส่ง Telegram/LINE/อีเมลจริง, มือถือจริง
- **ข้อสังเกตยังไม่แก้**: `app/book/success/page.tsx` ข้อความว่าส่งอีเมลแล้วเสมอ แม้ปิดการส่งอีเมลหรือส่งไม่สำเร็จ
- production อ่านอย่างเดียว: `/`, `/book`, `/status`, `/stats`, `/calendar`, `/admin/login` 200, `/api/admin/me` 401

## ✅ งานล่าสุด (25 ธันวาคม 2569) — ลดความแน่นของเมนูบนมือถือ (deploy แล้ว)

- จอเล็กกว่า 640px เอากรอบ/พื้นหลังรายปุ่มออก; ปุ่ม "จอง" ซ่อนลูกศรเมื่อแคบกว่า 400px; "เข้าระบบ" เปลี่ยนเป็น "ผู้ดูแล"
- ไฟล์: `app/layout.tsx`, `app/components/BookingTypeDropdown.tsx`
- ตรวจ: typecheck, lint, 365 unit ผ่าน; วัด local ที่ 320/360px ไม่ล้น พื้นที่แตะ 44px
- Deploy: Version `385d4175-7d7e-4d21-96f4-a8c0b52b33b2` (commit `dd6f760`), rollback `db3394e9-9886-41de-901f-4ce2980174b1`
- Production smoke: `/`, `/book`, `/status`, `/stats`, `/calendar`, `/admin/login` 200, `/api/admin/me` 401
- ยืนยันกติกาแจ้งเตือนเดิม (ผู้ใช้เลือกคงไว้): แก้ห้อง/วันเวลาแจ้งทันที, ชื่อกิจกรรม/หน่วยงาน/ผู้ประสานงานไม่แจ้ง

## ✅ งานล่าสุด (25 ธันวาคม 2569) — แก้ UI มือถือ 6 จุด (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `db3394e9-9886-41de-901f-4ce2980174b1` (commit `1391518`), rollback `ca0a3c66-287a-402c-b62a-f501cf6e73df`
- **Production smoke**: `/`, `/book`, `/stats`, `/pay`, `/status`, `/admin/login` 200, `/api/admin/me` 401

- ไฟล์: `app/page.tsx`, `app/book/page.tsx`, `BookingDetailModal.tsx`, `AdminEditBookingModal.tsx`, `CoordinatorContactCard.tsx`, `StatsCharts.tsx`
- ตรวจ: typecheck, lint, 365 unit ผ่าน; 15 e2e ผ่าน (รันด้วย Chrome ในเครื่อง เพราะ chromium ของ Playwright ยังไม่ได้ติดตั้ง); ดูภาพจอ 375px และกราฟจอคอมแล้ว

## ✅ งานล่าสุด (25 ธันวาคม 2569) — ตรวจ UI มือถือ 320/375px (ตรวจอย่างเดียว ไม่แก้โค้ด)

- หน้าหลัก ๆ ฟอร์มจอง 5 หน้า และ popup รายละเอียด/แก้ไขใบจอง: ไม่พบหน้าล้นแนวนอน ช่องกรอก < 16px หรือ console error
- ควรปรับ: popup รายละเอียด "ยอดรวมทั้งสิ้น (รวม VAT)" ไม่บอกว่าไม่รวมเงินมัดจำ (`BookingDetailModal.tsx:361`); หน้า 5 ของฟอร์มจอง ปุ่มย้อนกลับและยอดรวมตกสองบรรทัด (`app/book/page.tsx:2776`, `2607`)
- เล็กน้อย: เบอร์ในการ์ดผู้ประสานงานซ้ำและตัดกลางเบอร์ (`CoordinatorContactCard.tsx:50`), ป้าย "ชั้น 7" ตกสองบรรทัด (`app/page.tsx:234`), หัวย่อย popup แก้ไขถูกตัด (`AdminEditBookingModal.tsx:341`), ตัวอักษรกราฟสถิติ 10px (`StatsCharts.tsx:92,205`)
- ยังไม่ได้ตรวจ: popup ตั้งค่าแอดมิน, กระดิ่ง, แท็บ Audit, ปฏิทินที่มีรายการ, ผลค้นหาสถานะ/ยกเลิก, การส่งฟอร์มจริง, iPhone จริง/Safari (ตรวจบน local ด้วย Chrome จำลองจอ บล็อก write ยกเว้น login)

## ✅ งานล่าสุด (24 ธันวาคม 2569) — ลดภาพเคลื่อนไหว และลบภาพที่ไม่ได้ใช้ (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `ca0a3c66-287a-402c-b62a-f501cf6e73df` (commit `c18efa0`), rollback `7a57b79e-4295-485e-a6aa-be6579a8f943`
- โหมดลดการเคลื่อนไหว: การเลื่อน/ขยายเปลี่ยนทันที แต่ยังจางสีได้และไอคอนโหลดยังหมุน (`app/globals.css`)
- ลบ `public/images/meeting-room.png` และ `.jpg`; `pay-*.webp` ยังใช้อยู่ (อ้างผ่าน `pay-${value}.webp`)
- สวิตช์ตั้งค่าไม่ต้องแก้: พื้นที่กด 44px อยู่แล้ว
- **ตรวจ**: typecheck, lint, 365 unit, 15 e2e ผ่าน; เทียบ computed style แบบเปิด/ปิด reduced motion แล้ว; production หน้าหลัก 5 หน้า 200
- **ค้าง**: ย้ายสีเป็นค่าสีกลาง (ผู้ใช้ให้เลื่อนไว้ ทำเมื่อจะปรับสี/ธีม: ย้ายเฉพาะสีหลักค่าเท่าเดิม เทียบภาพก่อน/หลัง commit เดียว), เลื่อนหน้าแบบ smooth ที่สั่งจาก JavaScript ยังไม่ปิด, ผลทดสอบ iPhone จริงรายข้อยังไม่ได้บันทึก

## ✅ งานล่าสุด (24 ธันวาคม 2569) — แก้ UI ตามผล audit และ logout (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `7a57b79e-4295-485e-a6aa-be6579a8f943` (commit `ecd5d34`, `fda3be1`, `b29563d`), rollback `4775f012-8b9c-4c78-afbf-2d11a7655dcc` (ไม่มี migration)
- popup กักโฟกัสและล็อกสกรอลล์, ช่องกรอกผูก label, มือถือฟอนต์ 16px และเมนูมีข้อความกำกับ, สีตัวอักษรเข้มขึ้น, ชื่อแท็บแยกตามหน้า
- หลังออกจากระบบ (และปุ่มเข้าสู่ระบบใหม่ตอนเซสชันหมดอายุ) โหลดหน้าใหม่ทั้งหน้า หัวเว็บจึงไม่ค้างสถานะ login
- **ตรวจ**: typecheck, `npm run lint`, 365 unit, 15 e2e ผ่าน; local: session 28800 วินาที, logout แล้ว `/api/admin/me` 401
- **Production smoke** (ไม่ login): `/`, `/book`, `/status`, `/stats`, `/admin/login` 200, `me` 401, logout ส่งคำสั่งลบ cookie
- **ข้อจำกัดที่ทราบ**: token เป็น stateless ถ้าถูกคัดลอกไว้ก่อน logout ยังใช้ได้จนครบ 8 ชั่วโมง (เปลี่ยนรหัสผ่านจึงจะตัดได้)
- **ยังไม่ได้ทำ**: ย้ายสีเป็น token, P3 บางข้อ, ทดสอบ iPhone จริง

## ✅ งานล่าสุด (24 ธันวาคม 2569) — Audit UI คอม/มือถือ (ตรวจอย่างเดียว ไม่แก้โค้ด)

- รายงาน: `.impeccable/audit/2026-12-24T15-16-28Z__project.md` คะแนน 13/20
- P1: popup ไม่กักโฟกัส/ไม่ล็อกสกรอลล์, ช่องกรอกไม่ผูก label, ฟอนต์ช่องกรอกมือถือ < 16px, ตัวอักษรสีจาง contrast ต่ำ
- ตรวจบน local เท่านั้น (บล็อก write, รัน `d1:seed:e2e` กับ local D1) ยังไม่ deploy

## ✅ งานล่าสุด (24 ธันวาคม 2569) — แอดมินแก้เวลาเสิร์ฟอาหารว่างได้ (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `4775f012-8b9c-4c78-afbf-2d11a7655dcc` (commit `6074c08`), rollback `fa075bdd-e988-4fcb-8145-713594f448f3`
- หน้าแก้ไขใบจองมีช่องรอบเช้า/บ่าย (ใช้ทุกวันของใบจอง); แก้ของวันนี้หลัง 05:00 แจ้งกลุ่ม; คำเตือนตอนเลื่อนเวลาขึ้นเฉพาะเมื่อไม่ได้แก้เวลาเสิร์ฟ
- **ไฟล์**: `AdminEditBookingModal.tsx`, `lib/booking-service.ts`, `lib/telegram-service.ts`, `tests/phase38-auto-approve-notices.test.ts`
- **ตรวจ**: typecheck, lint, 365 unit, 15 e2e ผ่าน; แก้เวลาใน local ที่จอ 375px ได้; production `/`, `/calendar`, `/admin/login` 200, `PATCH` ไม่ login 401

## ก่อนหน้า (24 ธันวาคม 2569) — แจ้งการแก้ไขของวันนี้ เวลาอาหารว่าง และเวลาจัดเตรียม (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `fa075bdd-e988-4fcb-8145-713594f448f3` (commit `eb35b85`), rollback `3b9437a6-5e5c-4458-ae89-9338c9baf056`
- หลัง 05:00 ถ้าแก้จำนวนคน ผังห้อง อุปกรณ์ หรืออาหารของรายการอนุมัติ**วันนี้** จะแจ้งกลุ่มหัว "UPDATED" (ข้อยกเว้นของกติกาเดิม "แจ้งเฉพาะห้อง/วันเวลา")
- ลบอาหารว่างแล้วล้างเวลาเสิร์ฟ; เลื่อนเวลาแล้วเตือนแอดมินให้ตรวจเวลาเสิร์ฟ; ข้อความเลื่อนวันบอกว่าเวลาจัดเตรียมเดิมถูกยกเลิก
- **ไฟล์**: route `admin/bookings/[id]`, `AdminEditBookingModal.tsx`, `BookingDetailModal.tsx`, `lib/booking-service.ts`, `lib/telegram-service.ts`, `tests/phase38-auto-approve-notices.test.ts`
- **ตรวจ**: typecheck, lint, 364 unit ผ่าน; 15 e2e ผ่าน (รันก่อนแก้ `equipmentKey` รอบสุดท้าย); ดู dialog เตือนใน local แล้ว
- **Production smoke**: `/`, `/calendar`, `/admin/login` 200, `PATCH /api/admin/bookings/[id]` ไม่ login 401 (ไม่ได้ส่งข้อความจริงเข้ากลุ่ม)

---

## ✅ งานล่าสุด (24 ธันวาคม 2569) — ตัดแจ้งกลุ่มตอนเปลี่ยนประเภทงาน จากผลรีวิว (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `3b9437a6-5e5c-4458-ae89-9338c9baf056` (commit `b700665`), rollback `328d7873-f887-4f3a-a98b-38814fa25076`
- รีวิวพบว่าเปลี่ยนประเภทงานของใบจองที่ยังรออนุมัติยังแจ้งกลุ่ม ขัดกับ 4 แบบที่ตกลง จึงตัดออก (การเปลี่ยนประเภทและคิดค่าห้องใหม่ยังทำงานเหมือนเดิม)
- **ไฟล์**: route `bookings/[id]/meeting-type`, `lib/telegram-service.ts`, `tests/phase10-telegram.test.ts`, `tests/phase38-auto-approve-notices.test.ts` (เพิ่มเทสต์ route: แก้เบอร์โทรไม่แจ้งกลุ่ม)
- **ตรวจ**: typecheck, lint, 362 unit, 15 e2e ผ่าน; production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` และ `PATCH .../meeting-type` ไม่ login 401
- **ไม่แก้** (ไม่มีข้อมูลจริง): แถว `rejected` เก่าในตัวกรองปฏิทินและกราฟสถิติ; ข้อความเลื่อนวันของใบจองหลายวันแสดง "เดิม → ใหม่" เฉพาะวันแรก

## ก่อนหน้า (24 ธันวาคม 2569) — กลุ่ม Telegram แจ้งแค่ อนุมัติ / เปลี่ยนห้อง / ยกเลิก / เลื่อนวันเวลา (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `328d7873-f887-4f3a-a98b-38814fa25076` (commit `51619a2`), rollback `b452cb09-03b1-4e16-a05e-58416ed20fd9`
- การแก้ใบจองที่ไม่เปลี่ยนห้องหรือวันเวลาไม่แจ้งกลุ่มแล้ว; ข้อความเลื่อนวันใช้หัว "RESCHEDULED" พร้อมวันเวลาเดิม → ใหม่; ตัดข้อความ "ไม่อนุมัติ" (เรียกไม่ได้อยู่แล้ว)
- เว็บไม่ได้แก้: "รออนุมัติ" ซ่อนอยู่แล้วเมื่อจำนวนเป็น 0; ค่า `pending`/`rejected` ใน DB คงเดิม (production ตอนตรวจ: อนุมัติ 6 รายการ สถานะอื่น 0)
- **ไฟล์**: route `admin/bookings/[id]`, `lib/booking-service.ts` (`timeChange`), `lib/telegram-service.ts`, `tests/phase38-auto-approve-notices.test.ts`
- **ตรวจ**: typecheck, lint, 364 unit, 15 e2e ผ่าน; production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` ไม่ login 401
- **รอผล**: รอบ cron 30 ธ.ค. 05:00; ยังไม่ได้ดูข้อความเปลี่ยนห้อง/เลื่อนวันจริงบน Telegram

## ก่อนหน้า (24 ธันวาคม 2569) — แก้บั๊กข้อความเปลี่ยนห้องจากผลรีวิว (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `b452cb09-03b1-4e16-a05e-58416ed20fd9` (commit `e93c058`), rollback `0e8333d5-33f6-4dc5-b720-4f274e06f4b6`
- ค่าห้องเดิม → ใหม่แสดงทุกครั้ง (เดิมหายเมื่อราคาเท่ากันหรือเหตุผลเกิน 500 ตัวอักษร); ข้อความเปลี่ยนห้องไม่แสดงเบอร์ผู้ประสานงาน ผังห้อง อาหาร (รายการแก้ไขเหลือเฉพาะวันเวลาเดิม → ใหม่)
- **ไฟล์**: `lib/booking-service.ts` (`RoomChange`), `lib/telegram-service.ts`, `tests/phase38-auto-approve-notices.test.ts`
- **ตรวจ**: typecheck, lint, 363 unit, 15 e2e ผ่าน; production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` ไม่ login 401
- **คงค้าง (ไม่แก้)**: ข้อความ EDITED ที่ไม่เปลี่ยนห้องยังแสดงรายการแก้ไขเต็ม รวมเบอร์ที่เปลี่ยน (พฤติกรรมเดิม) และตัดที่ 500 ตัวอักษร; รอดูรอบ cron 30 ธ.ค. 05:00

## ก่อนหน้า (24 ธันวาคม 2569) — ข้อความตัวอย่าง Telegram มีปุ่มเหมือนข้อความจริง (deploy แล้ว)
- **Deploy**: Version `0e8333d5-33f6-4dc5-b720-4f274e06f4b6` (commit `2df1935`), rollback `d54ae88f-41f9-42e4-9888-a10c920f5520`
- ตัวอย่างจองใหม่/เปลี่ยนห้องมีปุ่มปฏิทินและรายละเอียด, สรุปรายวันมีปุ่มปฏิทินวันนี้, สรุปรายเดือนไม่มีปุ่ม (ของจริงก็ไม่มี); ใบจองตัวอย่างไม่มีในระบบ ปุ่มรายละเอียดจึงเปิดไม่พบรายการ
- **ไฟล์**: `lib/telegram-service.ts`, `tests/phase10-telegram.test.ts`
- **ตรวจ**: typecheck, lint, 363 unit ผ่าน; e2e NOT RUN (แก้ฝั่ง server เท่านั้น); production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` ไม่ login 401; ยังไม่ได้กดส่งตัวอย่างจริงเข้ากลุ่ม

## ก่อนหน้า (24 ธันวาคม 2569) — คืนข้อความสรุปรายเดือนคู่กับ PDF (deploy แล้ว, ปิดงาน)
- **Deploy**: Version `d54ae88f-41f9-42e4-9888-a10c920f5520` (commit `01090b9`), rollback `c1562362-ec2a-4159-b5b0-79efee73eb8a`
- วันที่ 30 เวลา 05:00 (ก.พ. วันสิ้นเดือน) ส่งข้อความ "สรุปการใช้ห้องประชุม" แล้วตามด้วย PDF (แทนที่ข้อ "ตัดข้อความสรุปรายเดือน" ในรายการก่อนหน้า)
- **ไฟล์**: `worker.ts`, `lib/telegram-service.ts`, route `admin/telegram`, `TelegramSettingsCard.tsx`, test สองไฟล์
- **ตรวจ**: typecheck, lint, 363 unit, 15 e2e ผ่าน; production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` ไม่ login 401
- **รอผล**: รอบ cron จริง 30 ธ.ค. 05:00 (PDF ผ่าน cron ยังไม่เคยพิสูจน์; ถ้าไม่มีไฟล์ ให้กดปุ่ม "ทดสอบส่งรายงานจริง")

## ก่อนหน้า (24 ธันวาคม 2569) — ส่ง PDF รายเดือนวันที่ 30 และเพิ่มรายละเอียดข้อความแก้ไขใบจอง (deploy แล้ว)
- **Deploy**: Version `c1562362-ec2a-4159-b5b0-79efee73eb8a` (commit `087950a`), rollback `2b8c9aa6-5771-453e-9c9e-ba96b1ce6e54`
- PDF รายงานส่งวันที่ 30 เวลา 05:00 (ก.พ. ใช้วันสิ้นเดือน); ตัดข้อความสรุปรายเดือนออก ส่งแค่ PDF จึงถ้าสร้าง PDF ไม่สำเร็จ กลุ่มจะไม่ได้รับอะไรในรอบรายเดือน
- ข้อความ ROOM CHANGED / EDITED เพิ่มกิจกรรม หน่วยงาน ห้อง วันเวลา ยอดรวม และปุ่มดูปฏิทิน/รายละเอียด; สรุปประจำวันและการแจ้งผู้จองคงเดิม
- **ไฟล์**: `worker.ts`, `lib/report-pdf.ts`, `lib/telegram-service.ts`, route `admin/bookings/[id]` และ `admin/telegram`, `TelegramSettingsCard.tsx`, test สองไฟล์
- **ตรวจ**: typecheck, lint (มีแต่ warning), 362 test ผ่าน; e2e NOT RUN; production `/`, `/calendar`, `/report`, `/admin/login` 200, `/api/admin/telegram` ไม่ login 401
- **รอผล**: ไฟล์ PDF เข้ากลุ่ม 30 ธ.ค. 05:00; ยังไม่ได้ดูข้อความเปลี่ยนห้องแบบใหม่บน Telegram จริง

## ก่อนหน้า (24 ธันวาคม 2569) — รายการคำขอแอดมินเรียงตามวันใช้ห้อง (deploy แล้ว)

- **Deploy**: Version `2b8c9aa6-5771-453e-9c9e-ba96b1ce6e54` (commit `afdb7ec`), rollback `629bc0d0-f4d4-421f-9b06-7288d7c36e3b` ไม่มี migration
- **เปลี่ยน**: งานที่ยังไม่จบอยู่บนสุด (ใกล้ถึงก่อน) แล้วตามด้วยงานที่จบแล้ว (เพิ่งจบก่อน); งานหลายวันนับจบเมื่อวันสุดท้ายจบ; รายการยกเลิกเรียงปนตามวัน; CSV และปฏิทินคงเดิม
- **ไฟล์**: `lib/admin-bookings.ts`, `tests/phase18-admin-list-export.test.ts`
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 363/363, production `/` และ `/admin` 200, `/api/admin/bookings` ไม่มี cookie 401, query ลำดับใหม่บน D1 จริง (อ่านอย่างเดียว) ถูกต้อง; หน้าแอดมินที่ล็อกอินแล้ว NOT RUN

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ข้อความขั้นตอนหน้าแรกตรงกับการอนุมัติทันที (deploy แล้ว)

- **Deploy**: Version `629bc0d0-f4d4-421f-9b06-7288d7c36e3b` (commit `312187c`), rollback `3aec1aa5-e6b7-4915-852f-1aeb3a48e319` ไม่มี migration
- **เปลี่ยน**: ขั้นที่ 3 หน้าแรก จาก "รอผู้ดูแลตรวจสอบและอนุมัติ" เป็น "ห้องว่าง อนุมัติทันที และส่งรายละเอียดทางอีเมล (กรณีมีค่าใช้จ่าย ติดต่อชำระกับเจ้าหน้าที่)"
- **ไฟล์**: `app/page.tsx`
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 362/362, หน้าแรกบนเครื่อง PASS, production `/` 200 มีข้อความใหม่, `/api/admin/users` ไม่มี cookie 401

## ✅ คำเตือนจำนวนชุดอาหารเกินจำนวนคน (24 ธันวาคม 2569, deploy แล้ว)

- **Deploy**: Version `3aec1aa5-e6b7-4915-852f-1aeb3a48e319` (commit `e8ac1fc`), rollback `eccd0cf6-bb06-4cdf-8632-229c3c7a617f` ไม่มี migration
- **เปลี่ยน**: หน้าจองและหน้าแก้ไขของผู้ดูแลเตือน (ไม่บล็อก) เมื่อจำนวนชุดมากกว่าคนของกลุ่มที่เลือก; นับเฉพาะรายการต่อคน (`lunch_set`, `buffet150`, `buffet200`, `boxed`, `tea1`, `tea2`) ไม่นับโต๊ะ/ซุ้ม/น้ำดื่ม
- **ไฟล์**: `lib/booking-extras.ts` (`isOverOrdered`), `app/book/page.tsx`, `app/components/AdminEditBookingModal.tsx`, phase44 test
- **ตรวจ**: typecheck PASS, lint PASS, test 362/362, ทั้งสองหน้าบนเครื่อง PASS, production `/book` และ script 200
- **ยังไม่ได้ตรวจ**: ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ป้ายช่องติ๊กอาหารและเพดานจำนวนคน (deploy แล้ว)

- **Deploy**: Version `eccd0cf6-bb06-4cdf-8632-229c3c7a617f` (commit `08846c5`), rollback `31ce3f54-59ff-42bf-af85-665487ebb928` ไม่มี migration
- **เปลี่ยน**: ช่องติ๊กกลุ่มอาหารไม่มีคำว่า "เฉพาะ" (ข้อความแจ้งเตือนคงเดิม); `(สูงสุด N)` ย้ายไปอยู่ในแถบยอดรวม
- **ไฟล์**: `lib/types.ts`, `app/book/page.tsx`, `app/components/AdminEditBookingModal.tsx`
- **ตรวจ**: typecheck PASS, lint PASS, test 361/361; บนเครื่อง 501/500 ถูกบล็อก, จำนวนชุดปรับตามกลุ่มที่เลือก; production หน้า 1 แสดง 60 (สูงสุด 500)
- **ปิดแล้ว**: เรื่องจำนวนชุดเกินจำนวนคน (เพิ่มคำเตือนใน commit `e8ac1fc`)
- **ยังไม่ได้ตรวจ**: ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ช่องผู้จัดงานกับวิทยากรกรอกแยกกัน (deploy แล้ว)

- **Deploy**: Version `31ce3f54-59ff-42bf-af85-665487ebb928` (commit `cd8a94a`), rollback `d56a2d1f-84b2-472d-946d-2c2446f14581` ไม่มี migration
- **เปลี่ยน**: หน้าจองและหน้าแก้ไขของผู้ดูแลกรอก ผู้เข้าร่วม / ผู้จัดงาน (ไม่รวมวิทยากร) / วิทยากร ซึ่งบวกกันตรง ๆ; การเก็บข้อมูลคงเดิม (`staff_count` รวมวิทยากร, `speaker_count` อยู่ใน `extra_details`) ใบจองเดิมไม่ต้องแปลง
- **ไฟล์**: `app/book/page.tsx`, `app/components/AdminEditBookingModal.tsx`
- **ตรวจ**: typecheck PASS, lint PASS, test 361/361; บนเครื่อง 50+5+5 = 60, ช่องติ๊กหน้า 3 ผู้จัดงาน 5 กดได้, แก้ไขโดยผู้ดูแล 6+5 เก็บเป็น 11; production หน้า 1 = 60
- **ยังไม่ได้ตรวจ**: ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — บรรทัดจัดอาหารระบุ "ผู้จัดงาน (ไม่รวมวิทยากร)" (deploy แล้ว)

- **Deploy**: Version `d56a2d1f-84b2-472d-946d-2c2446f14581` (commit `c82a1eb`), rollback `300d5c02-8cda-4134-ae24-33b7c083676f` ไม่มี migration
- **เปลี่ยน**: เมื่อมีวิทยากรและเลือกจัดอาหารให้ผู้จัดงานโดยไม่รวมวิทยากร บรรทัด "จัดอาหารให้" (LINE/Telegram/อีเมล, รายละเอียดใบจอง, สรุปหน้า 5) เติม `(ไม่รวมวิทยากร)`; ประวัติการแก้ไขคงคำเดิม
- **ไฟล์**: `lib/booking-extras.ts`, `app/book/page.tsx`, `tests/phase44-speakers-cancel-reason.test.ts`
- **ตรวจ**: typecheck PASS, lint PASS, test 361/361, production `/book` 200 และ script ทุกไฟล์ 200
- **ยังไม่ได้ตรวจ**: สรุปหน้า 5 บนจอ, ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — บรรทัดสรุประบุ "ผู้จัดงาน (ไม่รวมวิทยากร)" (deploy แล้ว)

- **Deploy**: Version `300d5c02-8cda-4134-ae24-33b7c083676f` (commit `b10cec1`), rollback `429262cc-bd91-4c76-8583-e48dff88c873` ไม่มี migration
- **เปลี่ยน**: เมื่อมีวิทยากร บรรทัดสรุปและข้อความจำนวนคน (หน้าจอง หน้าแอดมิน อีเมล/LINE/Telegram) เขียน `ผู้จัดงาน (ไม่รวมวิทยากร) 3`; หน้า 1 ใช้ `peopleBreakdown` ร่วมกับที่อื่นแล้ว
- **ไฟล์**: `lib/booking-extras.ts`, `app/book/page.tsx`, tests phase38, phase44
- **ตรวจ**: typecheck PASS, lint PASS, test 361/361, production หน้า 1 แสดง 50 + 3 + 2 = 55 (ไม่ได้ส่งคำขอจอง); E2E 15/15 รันก่อนแก้ครั้งนี้ด้วย Edge (`channel: msedge` เพราะไม่มีเบราว์เซอร์ของ Playwright)
- **สังเกต**: หลัง deploy ครั้งแรกที่เปิด chunk 2 ไฟล์ตอบ 404 ชั่วคราว โหลดใหม่หลังจากนั้นปกติ
- **ตรวจเพิ่ม (บนเครื่อง)**: หน้าแก้ไขของผู้ดูแล ป้าย/ค่า, ตัวเลือกอาหาร 55/50/3/2, บล็อกวิทยากรเกินผู้จัดงาน, 375px ไม่ล้น — PASS
- **ยังไม่ได้ตรวจ**: ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — วิทยากรเป็นส่วนของผู้จัดงาน + ความจุห้องนับทุกคน (deploy แล้ว)

- **Deploy**: Version `429262cc-bd91-4c76-8583-e48dff88c873` (commit `23957fe`), rollback `f29a92bb-dc47-4374-85bf-ea77d91a8079` ไม่มี migration (**rollback จะกลับไปนับวิทยากรอยู่ในผู้เข้าร่วม**)
- **กติกาใหม่ (ผู้ใช้ยืนยัน แทนกติกาเดิมด้านล่าง)**: ผู้เข้าร่วม = คนทั่วไป; ผู้จัดงาน/เจ้าหน้าที่รวมวิทยากรแล้ว; รวม = ผู้เข้าร่วม + ผู้จัดงาน และต้องไม่เกินความจุห้อง (ผังโต๊ะเทียบยอดรวม เตือนอย่างเดียว); วิทยากรต้องไม่เกินผู้จัดงาน; ช่องจำนวนทั้ง 3 เริ่มต้นว่าง
- **ไฟล์**: `app/book/page.tsx`, `app/components/AdminEditBookingModal.tsx`, `lib/booking-extras.ts`, `lib/booking-service.ts`, `lib/booking-store.ts`, tests 7 ไฟล์
- **ตรวจ**: typecheck PASS, lint มีเฉพาะ warning, test 361/361, UI local หน้า 1 (ข้อความ error 3 กรณี, 375px) และหน้า 3 (ตัวเลือก 55/50/4/1), production หน้า 1 ช่องว่างและยอด 50 + 4 + 1 = 55
- **ยังไม่ได้ตรวจ**: หน้าแก้ไขของผู้ดูแลบนจอ, E2E, ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ช่องวิทยากรอยู่คู่กับช่องผู้จัดงาน (deploy แล้ว)

- **Deploy**: Version `f29a92bb-dc47-4374-85bf-ea77d91a8079` (commit `8e29590`), rollback `ac33214d-af6c-4407-a73a-5c3df150949f` ไม่มี migration
- **แก้**: หน้า 1 ช่องจำนวนผู้เข้าร่วมเต็มแถว ทำให้ "วิทยากร" กับ "เจ้าหน้าที่/ผู้จัดงาน" อยู่แถวเดียวกัน; ยังเป็นคนละกลุ่ม วิธีนับและราคาคงเดิม (ผู้ใช้ยืนยัน)
- **ตัดสินใจ**: สรุปประจำวันใน Telegram บรรทัด "จัดอาหารให้" ไม่ใส่จำนวนคนตามเดิม
- **ไฟล์**: `app/book/page.tsx`, `tests/phase38-auto-approve-notices.test.ts` (ตรวจอีเมล/LINE/Telegram อนุมัติ, ข้อความรออนุมัติ LINE/Telegram, สรุปประจำวัน, จองหลายวันแยกเมนู)
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 361/361, UI local หน้า 1 ที่ 1024px และ 375px, production `/` และ `/book` ตอบ 200
- **NOT RUN**: ส่งอีเมล/LINE/Telegram จริง (ผู้ใช้ตกลงให้ตรวจด้วย test)

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — สรุปยอดคนหน้า 1 + ข้อความยอดคนตรงกันทุกช่องทาง (deploy แล้ว)

- **Deploy**: Version `ac33214d-af6c-4407-a73a-5c3df150949f` (commits `131b894`, `d583305`), rollback `fce1d169-4792-4a7c-9940-7b1bcc6b6994` ไม่มี migration
- **แก้**: ช่องวิทยากรอยู่ต่อจากผู้เข้าร่วม + บรรทัดสรุปยอดหน้า 1; ชื่อกลุ่มเป็น "ผู้เข้าร่วมทั่วไป"; อีเมล/LINE/Telegram ใช้ `headcountText` (`จำนวนคน: รวม N คน (ผู้เข้าร่วมทั่วไป … + วิทยากร … + ผู้จัดงาน …)`); หน้าเว็บใช้คำ "ผู้จัดงาน" แทน "เจ้าหน้าที่" ในยอดแยกกลุ่ม; วิธีนับและราคาคงเดิม
- **ไฟล์**: `app/book/page.tsx`, `lib/booking-extras.ts`, `lib/types.ts`, `lib/email-service.ts`, `lib/line-service.ts`, `lib/telegram-service.ts`, `tests/phase44-speakers-cancel-reason.test.ts`
- **ตรวจ**: typecheck PASS, lint มีเฉพาะ warning, test 360/360, E2E 15/15 (หลังแก้หน้าฟอร์ม ก่อนแก้ข้อความแจ้งเตือน), UI local หน้า 1/3 ที่ 375px, production 200 และ bundle หน้า /book มีข้อความใหม่
- **ยังไม่ได้ตรวจ**: ส่งอีเมล/LINE/Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — วิทยากรอยู่ในจำนวนผู้เข้าร่วม + แก้รหัสจองถูกตัดท้าย (deploy แล้ว)

- **Deploy**: Version `fce1d169-4792-4a7c-9940-7b1bcc6b6994` (commits `d1bb253`, `a7d8bda`), rollback `419b5e0d-21e0-46ab-9220-9b95f7636277` ไม่มี migration (**rollback จะกลับไปนับวิทยากรแบบบวกเพิ่ม**)
- **กติกาใหม่ (ผู้ใช้ยืนยัน)**: รวม = ผู้เข้าร่วม + เจ้าหน้าที่; ผู้เข้าร่วมในรายการกลุ่ม = จำนวนที่กรอก − วิทยากร; ความจุห้อง/ผังเทียบกับจำนวนที่กรอก; วิทยากรต้องไม่เกินผู้เข้าร่วม; กรอกที่หน้า 1 ที่เดียว (หน้า 3/4 มีลิงก์เมื่อเป็น 0) แทนช่องที่เพิ่มในรอบก่อน
- production ก่อน deploy มีใบจองที่ระบุวิทยากร 0 ใบ (อ่านอย่างเดียว) จึงไม่ต้องแก้ข้อมูล
- **บั๊กที่เจอจากการทดสอบ**: `baseBookingCode` ตัด `BK-202612-D234` เหลือ `BK-202612` ทำให้ค้นสถานะ/ยกเลิกเองไม่ได้ (เป็นสาเหตุที่น่าจะทำให้ phase17 ล้มแบบสุ่ม ยังไม่ได้ยืนยันจาก log)
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 359/359, E2E 15/15 (ใช้ Chrome ในเครื่องผ่าน config ชั่วคราว), สคริปต์ flow local 61 ข้อ PASS (จอง/หลายวัน/ซ้อน/แก้ไข/ยกเลิก/สิทธิ์ staff-admin-superadmin), UI local หน้า 1/3/5 + หลายวันแยกเมนู + 375px + หน้าแอดมิน
- **ยังไม่ได้ตรวจ**: ส่ง Telegram/LINE/อีเมลจริง, ยกเลิก/แก้ใบจองจริงบน production

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ติ๊กวิทยากรและกรอกจำนวนได้ในหน้าอาหาร (deploy แล้ว)

- **Deploy**: Version `419b5e0d-21e0-46ab-9220-9b95f7636277` (commit `413df53`), rollback `ff4d5241-9d15-418b-b143-f66e099ab43e` ไม่มี migration
- สาเหตุ: ช่อง "เฉพาะวิทยากร" ถูกปิดเมื่อจำนวนเป็น 0 และมีช่องกรอกเฉพาะหน้า 1; ตอนนี้หน้า 3/4 ติ๊กได้ (ใส่ 1 คนก่อน) และมีช่องจำนวน
- แก้จำนวนแล้วชุดอาหารของมื้อที่รวมวิทยากรปรับตาม (แทนค่าที่พิมพ์เอง); เกินความจุห้องจะเตือนและไปหน้าถัดไปไม่ได้
- **ไฟล์**: `app/book/page.tsx`
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 358/358 PASS, คลิกจริง local หน้าอาหารกลางวัน + 375px PASS; production 6 หน้า = 200 และข้อความใหม่อยู่ใน bundle
- **ยังไม่ได้ตรวจ**: จองหลายวันแยกเมนู, หน้าสรุป
- **ค้างจากการทดสอบทั้งระบบ**: E2E ล้ม 10/15 (เครื่องไม่มีเบราว์เซอร์ Playwright เท่าที่เห็นใน log), test 17.11 ล้มแบบสุ่ม 1 ครั้ง, สคริปต์ flow ยังไม่ได้รัน

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — เหตุผลยกเลิกใน Telegram, คำเตือนผังนับวิทยากร, ยกเลิกเองไม่ติดสลิป (deploy แล้ว)

- **Deploy**: Version `ff4d5241-9d15-418b-b143-f66e099ab43e` (commit `201ac6f`), rollback `71f417dd-d6d6-4bc2-93e7-a376517ca353` ไม่มี migration
- Telegram แสดงเหตุผลยกเลิก (ตัดที่ 500 ตัวอักษร) ทั้งแอดมินและผู้จองยกเลิก; LINE ไม่แจ้งตอนยกเลิกเหมือนเดิม (ผู้ใช้ยืนยัน)
- คำเตือนความจุตามผังโต๊ะนับผู้เข้าร่วม+วิทยากร ทั้งหน้าจองและหน้า "แก้ไขข้อมูล" (เตือนอย่างเดียว)
- ผู้จองยกเลิกเองได้แม้มีสลิป/ยืนยันรับเงินเดิม คงกติกาล่วงหน้า 1 วันและต้องใส่เหตุผล; การคืนเงินจัดการนอกระบบ (การไม่อนุมัติใบที่อนุมัติแล้วยังบล็อกเมื่อรับเงินแล้วเหมือนเดิม)
- **ไฟล์**: `lib/telegram-service.ts`, `lib/status-lookup.ts`, `lib/booking-service.ts`, `app/api/bookings/self-cancel/route.ts`, `app/book/page.tsx`, `app/components/AdminEditBookingModal.tsx`, tests (phase10, phase35)
- **ตรวจ**: typecheck PASS, lint PASS, test 358/358 PASS, UI local คำเตือนผังทั้งสองหน้า PASS, หน้าจอง 375px ไม่ล้นแนวนอน; production smoke 5 หน้า = 200, self-cancel ไม่ใส่เหตุผล = 400
- **ยังไม่ได้ตรวจบน production**: ยกเลิกจริงและข้อความ Telegram จริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — แอดมินแก้จำนวนวิทยากรและกลุ่มรับอาหารได้ (deploy แล้ว)

- **Deploy**: Version `71f417dd-d6d6-4bc2-93e7-a376517ca353` (commit `6cee566`), rollback `bfde7649-ff20-4376-8d2f-b777211fd7b1` ไม่มี migration
- หน้า "แก้ไขข้อมูล": เพิ่มช่องวิทยากร (นับรวมความจุห้อง) และตัวเลือกกลุ่มรับอาหารต่อมื้อ บันทึกใน `extra_details` พร้อมประวัติก่อน → หลัง; จำนวนชุดอาหารและราคาไม่ปรับอัตโนมัติ
- **ไฟล์**: `app/components/AdminEditBookingModal.tsx`, `lib/booking-service.ts`, `lib/booking-extras.ts`, `app/book/page.tsx` (ย้าย helper), `tests/phase44-speakers-cancel-reason.test.ts`
- **ตรวจ**: typecheck PASS, lint PASS (warning เดิม), test 358/358 PASS, UI local desktop + 375px บันทึกและเปิดซ้ำค่าคงอยู่ (ลบใบทดสอบแล้ว); production smoke 5 หน้า = 200, PATCH แอดมินไม่ล็อกอิน = 401
- **ยังไม่ได้ตรวจบน production**: การบันทึกแก้ไขใบจองจริง

---

## ✅ ก่อนหน้า (24 ธันวาคม 2569) — ผู้รับอาหารหลายกลุ่ม + วิทยากร, บังคับเหตุผลยกเลิก, ถ้อยคำเรทห้อง (deploy แล้ว)

- **Deploy**: Version `bfde7649-ff20-4376-8d2f-b777211fd7b1` (commit `d638aa0`, `b05b403`; test clock `56aad56`), rollback `bd4a5f88-6d4a-4f59-b3dd-f836d463cfb0` — ย้อนได้โดยไม่กระทบข้อมูล (โค้ดเก่าจะไม่แสดงบรรทัดผู้รับของใบที่เลือกหลายกลุ่ม) ไม่มี migration
- หน้า 3/4: "จัดให้ใคร" เลือกหลายกลุ่มได้ เพิ่ม "เฉพาะวิทยากร"; ช่อง "จำนวนวิทยากร" เก็บใน `extra_details.speaker_count` นับรวมยอดคนและความจุห้อง แสดงในหน้าสรุป/รายละเอียด, LINE, Telegram, อีเมล
- ยกเลิกการจองต้องใส่เหตุผล (แอดมิน, ซูเปอร์แอดมิน, ผู้จอง) ตรวจทั้ง UI และ server
- ตัดข้อความเรื่องอัตราค่าบริการภายใน/ภายนอก (ไม่เปลี่ยนการคำนวณเงินตามเรท)
- **ไฟล์**: `app/book/page.tsx`, `app/components/` (`AlertDialog`, `BookerCancel`, `BookingDetailModal`, `BookingTypeDropdown`), `app/status/page.tsx`, `app/admin/page.tsx`, `app/api/bookings/self-cancel/route.ts`, `lib/` (`types`, `booking-extras`, `booking-service`, `booking-store`, `email-*`, `line-service`, `telegram-service`), tests
- **ตรวจ**: typecheck PASS, lint PASS (เหลือ warning เดิม), test 357/357 PASS, UI local desktop + 375px PASS; production smoke: `/`, `/book`, `/status`, `/calendar`, `/admin` = 200, `self-cancel` ไม่ใส่เหตุผล = 400, `/book` หน้า 1-4 เลือกหลายกลุ่มได้ (ไม่ได้ส่งฟอร์ม)
- **ยังไม่ได้ตรวจบน production**: การยกเลิกจริง และการส่ง LINE/Telegram/อีเมลจริง
- **ข้อจำกัดที่เหลือ**: Telegram ไม่แสดงเหตุผลยกเลิก; คำเตือนความจุตามผังโต๊ะเทียบเฉพาะผู้เข้าร่วม

---

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — แก้ค่าห้อง 0 บาทของใบจองที่อนุมัติแล้ว (แก้ข้อมูลอย่างเดียว, ไม่แก้โค้ด)

- แก้ผ่านหน้า Admin "แก้ไขข้อมูล" (คงประเภทหน่วยงานภายใน): `BK-202612-HAE3` ค่าห้อง 0 → 5,000 มัดจำ 5,000, `BK-202612-8W77` ค่าห้อง 0 → 8,000 มัดจำ 10,000
- ตรวจ production D1 แบบอ่านอย่างเดียว: ยอดตรง, มีประวัติใน `booking_audit` ใบละ 1 แถว, `BK-202612-8K76` (ยกเลิก) ไม่เปลี่ยน
- สำรองก่อนแก้: `D:\Webapp\db-backups\meeting_db-2026-12-23-before-fee-fix.sql` (มีข้อมูลส่วนบุคคล ห้าม commit), Time Travel bookmark `000004f0-00000000-0000514a-d021db0f0cb1ab4da3a0ed27c7dc9a5d`
- โค้ดปัจจุบันคิดหน่วยงานภายในเท่าอัตราอบรมสัมมนาอยู่แล้ว (`lib/room-fees.ts` → `mergeRoomFeeCatalog`)
- ผู้จองไม่ได้รับแจ้งยอดใหม่จากการแก้นี้
- ปิดงานแล้ว: สรุปรายวัน Telegram คงรูปแบบเดิม (ไม่แสดงยอดเงิน, คงลิงก์ "ดูในปฏิทิน"), ไม่แก้โค้ดและไม่ deploy
- ติดตามนอกระบบ: แจ้งผู้ประสานงาน `BK-202612-HAE3` เรื่องยอดใหม่ และเช็กว่าสรุปรอบ 05:00 วันที่ 24 ธ.ค. เข้ากลุ่ม

## ก่อนหน้า (23 ธันวาคม 2569) — ส่ง PDF รายงานรายเดือนเข้า Telegram (deploy แล้ว, ยังไม่ได้ส่งจริง)
- **Deploy**: Version `bd4a5f88-6d4a-4f59-b3dd-f836d463cfb0` (commit `5c469ac`), rollback `38bc292c-5bc1-4a2f-bd95-963b78b0f98c`
- วันที่ 25 ตี 5: ข้อความสรุปเดิม ตามด้วย PDF ของ `/report` (`lib/report-pdf.ts`, binding `BROWSER`, `@cloudflare/puppeteer`); ปุ่ม superadmin "ทดสอบส่งรายงานจริง" (`action: monthly_pdf`)
- PDF มีชื่อและเบอร์ผู้ประสานงานตามหน้า `/report` (ผู้ใช้เลือก); ถ้าซ่อนเบอร์บนหน้านั้น ใน PDF จะหายด้วย; `/report` ยังเปิดได้โดยไม่ login
- **ตรวจ**: typecheck, lint, 353 unit, 15 e2e ผ่าน; สร้าง PDF จาก production ด้วย Browser Run ผ่าน wrangler dev ได้ 3 หน้า ฟอนต์ไทยถูก; ปุ่ม 375/1366 สูง 44px ไม่ล้น (mock API); production `/`, `/report`, `/admin/login`, `/calendar` 200, API ไม่ login 401
- **รอผล**: กดปุ่มทดสอบบน production ดูไฟล์ในกลุ่ม; cron 25 ธ.ค. ตี 5 (เสี่ยง CPU limit แผนฟรีใน cron ยังไม่ได้พิสูจน์; cron เดิมใช้ CPU 2–6ms จากเพดาน 10ms; Workers Logs ปิดอยู่ จึงไม่มี log `[cron:monthly-pdf]` ย้อนหลัง ให้ดูจากไฟล์ในกลุ่ม) และถ้าย้าย `/report` ไปหลัง login การสร้าง PDF จะพัง

## ก่อนหน้า (23 ธันวาคม 2569) — ปุ่มสลับมุมมองปฏิทินไม่ตัดบรรทัดบนแท็บเล็ต (deploy แล้ว)
- **Deploy**: Version `38bc292c-5bc1-4a2f-bd95-963b78b0f98c` (commit `99866d7`), rollback `fc492978-5a9f-4ea1-9632-ca98c517cfa8`
- `PublicCalendar.tsx`: กลุ่มปุ่ม "ปฏิทินรายเดือน / รายการจอง" เป็น `shrink-0 whitespace-nowrap`
- **ตรวจ**: typecheck, lint, 351 unit, 15 e2e ผ่าน; local 320/375/640/768/1366/1920 ปุ่มสูง 44px บรรทัดเดียว ไม่ล้น; production `/`, `/calendar` 200, API admin 401, จอ 768 ปุ่มบรรทัดเดียว

## ก่อนหน้า (23 ธันวาคม 2569) — แยกปุ่มกรองห้อง/สถานะในปฏิทินหน้าแรกเป็นสองแถว (deploy แล้ว)
- **Deploy**: Version `fc492978-5a9f-4ea1-9632-ca98c517cfa8` (commit `2cdff59`), rollback `5dcc839e-d169-449d-bd5e-c075a81cda35`
- `PublicCalendar.tsx`: จอ 640px ขึ้นไปใช้ grid สองแถว (ป้ายคอลัมน์ซ้าย ปุ่มคอลัมน์ขวา); มือถือคงเป็น dropdown
- **ตรวจ**: typecheck, lint, 351 unit, 15 e2e ผ่าน; local ดูจอ 1920/768/375 (1366 วัดล้นแนวนอนอย่างเดียว); production `/`, `/calendar` 200, API admin 401, หน้าแรกมี grid ใหม่ ไม่มี page error

## ก่อนหน้า (23 ธันวาคม 2569) — กวาดตรวจบั๊กทั้งระบบหลัง release `5dcc839e` (ไม่พบบั๊ก, ไม่มีการแก้โค้ด)
- typecheck, lint, 351 unit, 15 e2e ผ่าน
- local: 10 หน้าที่จอ 1366/375/320, รายงาน 12 เดือน, ยอดบนการ์ดเทียบกับหน้าต่างรายละเอียด 60 ครั้ง ตรงกันหมด; ไม่พบ console error, HTTP 4xx/5xx, ล้นแนวนอน หรือข้อความ undefined/NaN
- production (อ่านอย่างเดียว): 8 หน้าสาธารณะที่จอ 1366/375 ไม่พบปัญหา
- ยังไม่ได้ตรวจ: หน้าหลัง login บน production; การส่งแจ้งเตือนจริง (LINE/Telegram/อีเมล)

## ก่อนหน้า (23 ธันวาคม 2569) — ลดขนาดรายงานบนจอ และสรุปการ์ดคำขอหน้าผู้ดูแล (deploy แล้ว)
- **Deploy**: Version `5dcc839e-d169-449d-bd5e-c075a81cda35` (commit `2a1e74e`), rollback `4d02925f-dd8a-4aca-aa03-6a1a8e6f4ba3`
- `MonthlyReportSheet.tsx`: บนจอใช้ 14/16/18px และตาราง 12px; PDF คงเดิม 14/16/18/12pt (ตัวแปร CSS `--rs-*`)
- `admin/page.tsx`: การ์ดเหลือข้อมูลสรุปและยอดรวม รายละเอียดอื่นดูในหน้าต่าง "จัดการ"; ลบปุ่ม "ดูรายการอาหาร/ของว่าง และประวัติ" ที่เปิดหน้าต่างเดียวกัน
- **ตรวจ**: typecheck, lint, 351 unit, 15 e2e ผ่าน; local ดูรายงาน/การ์ดที่จอกว้างและ 375px; production smoke `/`, `/admin`, `/admin/login`, `/report` 200, API admin 401 (ไม่ได้ login production, ไม่ได้เทียบ PDF หน้าต่อหน้า)

## ก่อนหน้า (23 ธันวาคม 2569) — ลดขนาดตัวอักษรรายงาน และเพิ่มผังโต๊ะ/ที่นั่งในหน้ารายละเอียดคำขอ (deploy แล้ว)
- **Deploy**: Version `4d02925f-dd8a-4aca-aa03-6a1a8e6f4ba3` (commit `6ed8376`), rollback `56fe9c26-a0fa-4689-9c44-b7d8ab12be87`
- `MonthlyReportSheet.tsx`: เนื้อความ 14pt, ชื่อรายงาน 18pt, หัวข้อ 16pt, ตาราง/หมายเหตุ 12pt (บนจอและ PDF; ผู้ใช้เลือกให้เล็กกว่า 16pt ของหนังสือราชการ)
- `BookingDetailModal.tsx`: แสดงผังโต๊ะ (ชื่อไทย) และ VVIP/VIP; กล่องสรุปยอดแสดงแม้ค่าห้องเป็น 0. `admin/page.tsx` ใช้ชื่อผังโต๊ะแทนรหัส (`tableLayoutName` ใน `lib/types.ts`)
- **ตรวจ**: typecheck, `npm run lint`, 351 unit, 15 e2e ผ่าน; local ตรวจ modal/การ์ด/PDF จริง; production smoke `/`, `/report`, `/admin` 200, API admin 401, ขนาดฟอนต์ใน `/report` ตรง (ไม่ได้ login production)
- ผู้ใช้ยืนยันว่า `BK-202612-HAE3` ยอด 0 บาทเป็นข้อมูลเก่า ไม่ต้องแก้

## ก่อนหน้า (23 ธันวาคม 2569) — แก้ 3 ข้อ Lighthouse บน `/calendar` (deploy แล้ว)
- **Deploy**: Version `56fe9c26-a0fa-4689-9c44-b7d8ab12be87` (commit `a8693b8`), rollback `124e0aac-0434-47d3-b92f-2ed0ce1a41f3`
- `CalendarWorkspace.tsx`: "อา" ใช้ `text-rose-700`; ปุ่ม "กรอง" ตั้งชื่อจากเนื้อหา (`sr-only`); render แถบ 7 วันไว้ก่อนรู้ขนาดจอ เพื่อไม่ให้หน้าขยับตอนสลับเป็นมุมมองวันบนมือถือ
- **ตรวจ**: typecheck/lint/351 unit/15 e2e ผ่าน; Lighthouse mobile `/calendar` local และ production 100 ทุกหมวด 0 ข้อตก
- หมายเหตุเครื่องมือ: รัน `wrangler dev` ซ้อนด้วย `&` ทำให้ port 8900 ค้างและ e2e แขวน ให้เปิดผ่าน background task ตัวเดียว

## ก่อนหน้า (23 ธันวาคม 2569) — a11y ปุ่มวันในปฏิทินมือถือ (deploy แล้ว)
- **Deploy**: Version `124e0aac-0434-47d3-b92f-2ed0ce1a41f3` (commit `3d9e2ca`), rollback `4010554c-e41c-4849-9fc3-a742b6dde300`
- `PublicCalendar.tsx`: เลิกใช้ `aria-label` บนปุ่มวัน ให้ชื่อมาจากเนื้อหา (`sr-only`) ชื่อยังอ่านว่า "วันที่ N มี M รายการ" (ลองใช้ `aria-hidden` ก่อนใน `8b31a80` แต่ audit ยังไม่ผ่าน)
- **ตรวจ**: typecheck/lint/351 unit/15 e2e ผ่าน; Lighthouse mobile `/` local และ production 0 ข้อตก ขณะมีปุ่มวันให้ตรวจ
- **ยังเหลือ (`/calendar`, ยังไม่แก้)**: contrast "อา" (`text-rose-500`, 3.75), ปุ่ม "กรอง" ชื่อไม่ตรงข้อความ, CLS 0.091 (วัดบน local)

## ก่อนหน้า (23 ธันวาคม 2569) — แก้ 4 ข้อจาก Lighthouse และ deploy
- **Deploy**: Version `4010554c-e41c-4849-9fc3-a742b6dde300` (commit `d2b14d1`), rollback `02bac8ee-fb14-494e-bd3c-2e84cd35f087` (`npx wrangler rollback 02bac8ee-fb14-494e-bd3c-2e84cd35f087`)
- meta description: มีอยู่แล้วแต่ Next ส่งไว้ใน `<body>` (บันทึกเดิมที่ว่า "ไม่มี" คลาดเคลื่อน); ตั้ง `htmlLimitedBots: /.*/` ใน `next.config.ts`
- หัวคอลัมน์ "อา" ใช้ `text-rose-700` (3 ปฏิทิน); `RoomSelect.tsx` ชื่อ accessible รวมข้อความที่เห็น
- ย่อ `meeting.png` เหลือ 192px และบีบอัดรูปห้อง JPG 5 ไฟล์ (quality 72)
- **ตรวจ**: typecheck/lint/351 unit/15 e2e ผ่าน; Lighthouse local `/`, `/book`, `/status` 100 ทุกหมวด; production `/` 100 ทุกหมวด; trace `/` รูปเกินจำเป็น ~380kB เหลือ ~74kB
- **ยังเหลือ**: audit `label-content-name-mismatch` ที่ปุ่มวันในปฏิทินมือถือ (คะแนนยัง 100); `public/images/meeting-room.*` ไม่พบที่ใช้ ยังไม่ได้ลบ

## ก่อนหน้า (23 ธันวาคม 2569) — Lighthouse/trace บน localhost ด้วย chrome-devtools-mcp (รายงานอย่างเดียว)
- **Lighthouse mobile** (A11y / Best Practices / SEO): `/` 96/100/91, `/book` 100/100/90, `/status` 100/100/90
- **Performance trace** (ไม่ throttle, localhost): LCP `/` 238ms, `/book` 134ms, `/status` 159ms; CLS 0.00 / 0.03 / 0.00
- **ข้อปรับปรุง (ยังไม่แก้)**: ไม่มี meta description (ทั้ง 3 หน้า); หัวคอลัมน์ "อา" บน `/` contrast 4.27 (ต้อง 4.5); `#room-select` บน `/` ชื่อ accessible ไม่ตรงข้อความที่เห็น; trace ประเมินรูปเกินจำเป็น ~380kB (`/`), ~123kB (`/book`, `/status`)
- **NOT RUN**: `/book/success`, หน้า admin, throttling, production

## ก่อนหน้า (23 ธันวาคม 2569) — ทดสอบทั้งระบบบน localhost (ไม่แก้โค้ดแอป ไม่ deploy)
- **ผล**: ไม่พบบั๊กในแอป; typecheck ผ่าน, lint มีเฉพาะ warning เดิม, test 351/351, e2e 15/15
- แก้เฉพาะ `tests/e2e/smoke.spec.ts` ที่ล้าสมัย: จองใหม่เป็น `approved` และลบเคสที่คาดหวังคำเตือนบัญชีธนาคารซึ่งไม่มีแล้ว (กล่องยืนยันอนุมัติของรายการ pending ยังเปิด/ยกเลิกได้)
- **PASS (playwright-cli บน local worker)**: หน้าสาธารณะ 1280/375px; ฟอร์มภายใน/ภายนอก, จอง 3 วัน (ยกเลิกเองยกเลิกครบทุกวัน, มัดจำคิดครั้งเดียว), อาหาร/อุปกรณ์/ประชุมออนไลน์, กดซ้ำส่งครั้งเดียว, ช่วงซ้ำ 409; เช็กสถานะรวมเบอร์ผิด; บันทึกราคาห้อง/อาหารแล้วการจองใหม่ใช้ค่าใหม่; สิทธิ์อ่าน/เขียน anon/staff/admin/superadmin; admin ค้นหา/แก้ไข/ยกเลิก/ลบ/export/logout
- **NOT RUN**: ส่ง LINE/Telegram/อีเมลจริง และปุ่มทดสอบ, อัปโหลดภาพผังโต๊ะ, บันทึกตั้งค่าแจ้งเตือน/บัญชีรับโอน, สร้างผู้ใช้ผ่านหน้าจอ (ทดสอบผ่าน API), เกณฑ์ปุ่ม 44px (กวาดเฉพาะต่ำกว่า 32px; ลิงก์ข้อความบน `/status` และ `/book/success` สูง 18px), production
- หมายเหตุ: e2e รอบแรก (spec เก่า) ล้างเลขบัญชีรับโอนใน D1 **local** เท่านั้น ไม่กระทบ production

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — เอายืนยันการชำระเงินออก รับชำระนอกระบบ (deploy แล้ว)
- ลบกล่องยืนยันรับชำระ, ป้ายสถานะชำระเงิน (หน้าผู้ดูแล, `/status`, สรุป Telegram รายวัน), API `/api/admin/bookings/[id]/payment` และแจ้งเตือน LINE/Telegram ได้รับมัดจำ; คงค่าห้อง มัดจำ ชื่อผู้ติดต่อชำระเงิน และคอลัมน์/ข้อมูลเดิมในฐานข้อมูล
- ผู้ใช้ยอมรับ: ผู้ที่จ่ายนอกระบบยังยกเลิกเองออนไลน์ได้ถึงก่อนวันใช้ห้อง 1 วัน คืนเงินจัดการนอกระบบ
- **ตรวจ**: typecheck/lint ผ่าน, เทสต์ 351/351, เปิดกล่องรายละเอียดบน localhost, smoke production ผ่าน (route ที่ลบตอบ 404); ลบ `tests/phase37-payment-verified-notify.test.ts`
- **Commits**: `df0c2e4`, `7b339fc`

## 📝 ข้อตกลงกติกาการล็อกห้อง (23 ธันวาคม 2569) — ไม่แก้โค้ด
- ห้องไม่ว่างจองไม่ได้ (อัตโนมัติตอนส่งการจอง); ไม่ปล่อยห้องอัตโนมัติเมื่อยังไม่ชำระ ผู้ดูแลยกเลิกเอง; ไม่มีเวลาพักบังคับระหว่างรายการ

## 📝 ก่อนหน้า (23 ธันวาคม 2569) — ตรวจความพร้อมใช้งาน (อ่านอย่างเดียว ไม่แก้โค้ด)
- **ผลตรวจ**: ไม่พบบั๊กที่ขวางการใช้งาน แต่ยังไม่เคยพิสูจน์การส่งจริง LINE/Telegram/อีเมล หลังเปิดอนุมัติทันที (รายการจองจริงทั้งหมดสร้างก่อนหน้านั้น); `/book` ตรวจเฉพาะหน้าจอแรก
- **ตกลงแล้ว**: (1) `BK-202612-HAE3`, `BK-202612-8W77` คงค่าห้อง 0 บาท — เลี่ยงการแก้ไขโดยผู้ดูแล เพราะจะคิดค่าห้องใหม่ตามอัตราปัจจุบัน (2) ผู้ใช้จะกดปุ่มทดสอบ 3 ปุ่ม + จองจริงแล้วยกเลิก ก่อนสรุปรายวันตี 5 วันที่ 24 ธ.ค. (3) ป้ายสถานะเก่าในโค้ดปล่อยไว้ก่อน
- **ผลทดสอบ (ภาพจากผู้ใช้)**: ปุ่มทดสอบอีเมล **PASS**, LINE **PASS**; Telegram ยังไม่มีหลักฐาน; การจองจริงหลังอนุมัติทันที **NOT RUN** (D1 ไม่มีรายการใหม่)
- **ผลทดสอบเพิ่ม**: ปุ่มทดสอบ Telegram **PASS** ครบ 4 ข้อความ; ตัวอย่างอาหาร/อุปกรณ์ต่างกันระหว่างช่องทาง ตกลงปล่อยไว้
- **Deploy `fcfb7541`**: typecheck/lint/test (47 files) ผ่าน; smoke หน้าสาธารณะ 200, API admin 401
- **รอผล**: จองจริงแล้วยกเลิก 1 รายการ (ผู้ใช้); สรุปอัตโนมัติรายวัน 24 ธ.ค. และรายเดือน 25 ธ.ค. ตี 5

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — ปุ่มทดสอบส่งตัวอย่างรูปแบบจริง (deploy แล้ว)

- commit `178aa6d`: ปุ่มทดสอบ LINE ส่งการ์ดตัวอย่าง, Telegram ส่งตัวอย่าง 4 แบบ (จองใหม่/เปลี่ยนห้อง/รายวัน/รายเดือน) ขึ้นต้น [ทดสอบ] ราคาจากตารางปัจจุบัน (`lib/sample-data.ts`); หน้าตั้งค่าตัดช่องบัญชี/QR ออกจากจอ (ข้อมูลและ API ยังอยู่)
- ตรวจแล้ว: typecheck PASS, lint PASS (มี warnings), test 358/358 PASS, UI local PASS (ไม่กดปุ่มส่ง)
- Deploy: `8829ad10-6d34-4211-96f6-59bcd6b99412`; smoke อ่านอย่างเดียว PASS (หน้าสาธารณะ = 200, API admin ไม่ล็อกอิน = 401)
- ต่อเนื่อง: commit `ce5fc09` อีเมลตัวอย่างใช้ราคาอาหารปัจจุบัน, test 359/359 PASS, Worker `6df82f74-0bed-42e4-8880-87071b3082e5`, smoke PASS
- ยังไม่ได้ทดสอบ: การส่งจริงเข้า LINE/Telegram/อีเมล (ให้ผู้ดูแลกดปุ่มทดสอบบน production)

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — จองแล้วอนุมัติทันที + อีเมลเดียว (deploy แล้ว)

- commit `71386ab`: จองห้องว่าง = อนุมัติทันที; ตัดไม่อนุมัติ/แนบสลิป/ลิงก์จ่ายเงิน; อีเมลยืนยันฉบับเดียว (ติดต่อคุณนาถลดา); หน่วยงานภายในคิดอัตราเดียวกับภายนอก; admin แก้รายการอนุมัติแล้วได้ + Telegram แจ้งย้ายห้อง; สรุปรายเดือนวันที่ 25; สถานะเหลืออนุมัติ/ยกเลิก
- ตรวจแล้ว: typecheck PASS, lint PASS (มี warnings), test 357/357 PASS, UI local PASS
- Deploy: `0a93ee20-e486-4f1f-b184-70900724b1c6`; smoke อ่านอย่างเดียว PASS (หน้าหลัก/book/status/calendar/pay/admin login = 200, `/api/payments/x` = 404, ค่าห้องภายใน = สัมมนาทุกห้อง); ยังไม่ได้ลองจองจริง/ส่งแจ้งเตือนจริง/cron รายเดือนบน production; rollback target `0be05890-f140-42c9-81a0-be8cb6342d47`
- ข้อควรทราบ: แก้ไขใบจองภายในเก่าที่เคยฟรีจะคิดเงินใหม่; ผู้จองไม่ได้อีเมลเมื่อย้ายห้อง; รายการ pending เก่าให้ admin เคลียร์

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — สรุป Telegram รายวัน: ตัวเลขคนอ่านชัดขึ้น (deploy แล้ว)

- commit `050cc25`; Worker `0be05890-f140-42c9-81a0-be8cb6342d47`: บรรทัดอาหารแสดงครบทุกเมนู ไม่ตัดที่ 100 ตัวอักษร (บรรทัดโสตยังตัดตามเดิม); test 375/375, smoke ผ่าน

- commit `af95a7b`; Worker `66d3d63f-f5b0-4085-890d-0680a9f2532d` · ถอยกลับ: `npx wrangler rollback 9ad26f68-f33a-42b4-b608-78f420828984`; smoke `/`, `/book`, `/admin` 200; ยังไม่ได้ดูข้อความจริงใน Telegram

- บรรทัดจำนวนคนแสดง `(ผู้เข้าร่วม N + ผู้จัดงาน N)`; บรรทัด "จัดอาหารให้" ไม่มีตัวเลขคนแล้ว (เหลือตัวเลข "ชุด" ที่บรรทัดอาหาร); อีเมล/LINE/Telegram แจ้งจองไม่เปลี่ยน
- ไฟล์: `lib/booking-extras.ts`, `lib/telegram-service.ts`, `tests/phase35-notify-payment-method.test.ts`; typecheck ผ่าน, test 375/375

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — กำหนดชำระเงินใหม่ (deploy แล้ว)

- commit `ee0199a`; Worker `22b97e98-b0e0-44f1-acff-f2836cb7a0bb` · ถอยกลับ: `npx wrangler rollback bffd30c8-2a7e-42a9-bce5-5bf0f8619514`; smoke `/`, `/book`, `/status`, `/pay` 200, token ปลอม 404
- commit `cef7194`; Worker `9ad26f68-f33a-42b4-b608-78f420828984`: อีเมลหน่วยงานภายในแบบโอนตัดวลี "เพื่อยืนยันสิทธิ์การใช้ห้อง"; เงินสดที่ไม่มีเวลาเคาน์เตอร์เปิดก่อนงานเริ่ม แสดง "กรุณาติดต่อเจ้าหน้าที่…เพื่อนัดชำระ"; test 374/374, smoke ผ่าน

- ภายใน: 3 วันนับจากวันเริ่มใช้อาคาร (หรือจากวันอนุมัติถ้าอนุมัติทีหลัง); ภายนอก: 3 วันทำการ จ.–ศ. หลังอนุมัติ และไม่เกินวันก่อนใช้งาน (ไม่ข้ามวันหยุดนักขัตฤกษ์)
- เวลาครบกำหนด: เงินสด 16:30 น. (ข้อความเงินสดเพิ่ม "เปิดทุกวัน 08:30–16:30 น."), โอน 23:59 น.; ใช้กับรายการที่อนุมัติแล้วด้วย (หน้าชำระเงินคำนวณสด)
- ไฟล์: `lib/email-service.ts`, `lib/types.ts`, `app/api/payments/[token]/route.ts`, tests phase28/phase35; ไม่มี migration
- ตรวจแล้ว: typecheck ผ่าน, lint มีเฉพาะ warning, test 373/373
- ยังไม่ได้ตรวจ: อีเมล/หน้าชำระเงินของรายการจองจริง

## ✅ ก่อนหน้า (23 ธันวาคม 2569) — ไอคอนช่องทางชำระเงินในหน้าสรุปการจอง (deploy แล้ว)

- ขยายไอคอนเป็น 48px: commit `a238ddf`; Worker `bffd30c8-2a7e-42a9-bce5-5bf0f8619514` · ถอยกลับ: `npx wrangler rollback aaafcc0c-5c5b-4b8b-8720-cb14cf115904`; typecheck/lint ผ่าน, test 372/372, localhost 375px ไม่ล้น, production หน้า 5 ปุ่มสูง 57px รูปโหลดครบ
- commit `e793dc4`; Worker `aaafcc0c-5c5b-4b8b-8720-cb14cf115904` · ถอยกลับ: `npx wrangler rollback 15d7dc15-0bf0-4d88-a4ea-ab4878fa86d0`
- ใส่ไอคอนหน้าตัวเลือก "โอนเงิน" และ "เงินสด" (ข้อความเดิมอยู่ครบ, ไม่แตะ logic)
- ไฟล์: `app/book/page.tsx`, `public/images/pay-transfer.webp`, `public/images/pay-cash.webp`
- ตรวจ: typecheck/lint ผ่าน, test 372/372, localhost desktop และ 375px, production หน้า 5 รูปโหลดครบ กดไอคอนเงินสดแล้วเลือกได้ (ไม่ได้กดส่งคำขอ)

---

## ✅ (22 ธันวาคม 2569) — สรุปประจำวัน Telegram แบบย่อ + สถานะชำระเงิน (deploy แล้ว)

- commit `9f25471`, `6a06ce8`; Worker `15d7dc15-0bf0-4d88-a4ea-ab4878fa86d0` · ถอยกลับ: `npx wrangler rollback 7a5beaab-5400-4211-a839-eb7218502783`
- สรุปตี 5: หัวรายการรวมเวลากับห้อง, เพิ่มสถานะชำระเงิน (อ่านจากแถววันแรกของรายการหลายวัน), โสต/อาหารตัดที่ 100 ตัวอักษร ("… ดูต่อในปฏิทิน"), อาหารพิเศษแสดงครบ, รหัสจองลิงก์ไปปฏิทิน ("ดูในปฏิทิน")
- ลิงก์ปฏิทินที่มีรหัสจองใน LINE/Telegram เปิดรายละเอียดทันที (`open=1`); บัญชี staff เห็นหน้าต่างรายละเอียดแบบอ่านอย่างเดียวจากปฏิทิน (คนไม่ล็อกอินเห็นข้อมูลพื้นฐานเท่าเดิม)
- ไฟล์: `lib/telegram-service.ts`, `lib/line-service.ts`, `app/components/EventDetailModal.tsx`, เทส phase6/10/12/31
- ตรวจ: typecheck/lint ผ่าน, test 372/372, ลอง staff เปิดจากปฏิทินบน localhost (บัญชีทดสอบชั่วคราว ลบแล้ว), production smoke `/`, `/calendar`, `/admin`, `/status` = 200, `/api/admin/bookings` ไม่มี session = 401
- ยังไม่ยืนยัน: ข้อความจริงใน Telegram (รอรอบตี 5 หรือกดส่งทดสอบในหน้าแอดมิน); ลิงก์ในเบราว์เซอร์ของ Telegram อาจต้องล็อกอินใหม่หนึ่งครั้ง

---

## ✅ (22 ธันวาคม 2569) — ข้อความตัวอย่างหน้าแนบสลิปเมื่อไม่มีมัดจำ (deploy แล้ว)

- commit `21a9e6a`; Worker `7a5beaab-5400-4211-a839-eb7218502783` · ถอยกลับ: `npx wrangler rollback a0dd43fb-14e3-4202-a8f8-639db3679c3b`
- ช่องหมายเหตุใน `/pay` แสดง "(เงินมัดจำ)" เฉพาะรายการที่มีมัดจำ
- ผู้ใช้ยืนยัน: หน่วยงานภายในจ่ายค่าอาหารก่อนใช้ห้องด้วยเงินโอนหรือเงินสด ใช้ขั้นตอนเดิม
- ไฟล์: `app/pay/page.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 371/371, ลองรายการไม่มีมัดจำบน localhost, production smoke `/`, `/pay`, `/status`, `/admin` = 200

---

## ✅ (22 ธันวาคม 2569) — ข้อความสถานะของรายการมัดจำ (deploy แล้ว)

- commit `87ce1c0`; Worker `a0dd43fb-14e3-4202-a8f8-639db3679c3b` · ถอยกลับ: `npx wrangler rollback 6162c8b7-8466-4a2c-b89f-107b1f18dbdc`
- หน้าเช็กสถานะ: รายการมัดจำที่ยืนยันแล้วขึ้น "ได้รับเงินมัดจำแล้ว การจองสมบูรณ์" (ปิดข้อค้างเรื่องข้อความใต้ป้ายจากรอบ code review)
- ไฟล์: `app/status/page.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 371/371, ลองหน้าจริงบน localhost, production smoke `/`, `/status`, `/pay`, `/admin` = 200
- ค้างไว้: แจ้งเตือนที่ส่งไม่สำเร็จไม่มีการส่งซ้ำ; ยังไม่ได้ยืนยันการส่งอีเมล/LINE/Telegram จริงบน production

---

## ✅ (22 ธันวาคม 2569) — ผล code review: หมายเหตุหน้าแนบสลิปและการยืนยันซ้ำ (deploy แล้ว)

- commit `010f1d7`; Worker `6162c8b7-8466-4a2c-b89f-107b1f18dbdc` · ถอยกลับ: `npx wrangler rollback b3e03aa2-f63c-40a5-a9d5-b2dd5af8f4b6`
- หน้า `/pay` ไม่เติมเหตุผลของแอดมินลงช่องหมายเหตุผู้จองเมื่อสถานะขอสลิปใหม่ และแสดงเหตุผลเป็นข้อความแยก
- ยืนยันซ้ำรายการที่ verified แล้ว API ตอบหมายเหตุและเวลาที่บันทึกไว้จริง (รูปแบบ response เดิม)
- ไฟล์: `app/pay/page.tsx`, `app/api/admin/bookings/[id]/payment/route.ts`, `tests/phase37-payment-verified-notify.test.ts`
- ตรวจ: typecheck/lint ผ่าน, test 371/371, ลองหน้า `/pay` บน localhost, production smoke `/`, `/pay`, `/status`, `/admin` = 200, PATCH ไม่มี session = 401; ไม่ได้ทดสอบครบสาย ขอสลิปใหม่ → ส่งสลิป → ยืนยัน
- ยังไม่แก้: ข้อความใต้ป้ายมัดจำใน `/status` ยังบอก "ยืนยันรับชำระเงินเรียบร้อยแล้ว"; แจ้งเตือนที่ส่งไม่สำเร็จไม่มีการส่งซ้ำ; ข้อมูลเดิมที่เหตุผลถูกคัดลอกเป็นหมายเหตุผู้จองไม่ได้แก้ย้อนหลัง

---

## ✅ (22 ธันวาคม 2569) — ล้างเหตุผลขอสลิปใหม่เมื่อยืนยันรับเงิน (deploy แล้ว)

- commit `a82e283`; Worker `b3e03aa2-f63c-40a5-a9d5-b2dd5af8f4b6` · ถอยกลับ: `npx wrangler rollback e1501e20-8ddf-4093-afe3-1e633f3a118c`
- ยืนยันรับเงินจากสถานะขอสลิปใหม่โดยไม่กรอกหมายเหตุ จะล้างเหตุผลเดิม; หมายเหตุใหม่ของแอดมินและหมายเหตุของผู้จองยังอยู่
- รายการที่ยืนยันไปก่อนหน้านี้ไม่ได้แก้ข้อมูลย้อนหลัง
- ไฟล์: `app/api/admin/bookings/[id]/payment/route.ts`, `app/components/BookingDetailModal.tsx`, `tests/phase37-payment-verified-notify.test.ts`
- ตรวจ: typecheck/lint ผ่าน, test 371/371, production smoke `/status`, `/admin` = 200, PATCH ไม่มี session = 401; ไม่ได้ลองการแก้นี้ในเบราว์เซอร์

---

## ✅ (22 ธันวาคม 2569) — แจ้งเตือนเมื่อแอดมินยืนยันรับเงิน (deploy แล้ว)

- commit `83310bb`; Worker `a13fb215-dcfe-4a47-bb9c-b306875ad2d5` (deploy มือ) แล้ว CI deploy ซ้ำเป็น `e1501e20-8ddf-4093-afe3-1e633f3a118c` · ถอยกลับ: `npx wrangler rollback 409359f6-a92e-4b95-b3e8-970c7dd81ec9`
- ยืนยันรับเงิน (โอน/เงินสด) ส่งอีเมลผู้จอง + LINE + Telegram ครั้งเดียวต่อการเปลี่ยนเป็น verified และเฉพาะการจองที่ approved
- รายการมีมัดจำแสดง "ได้รับมัดจำแล้ว"; มัดจำเป็นส่วนหนึ่งของยอดรวม (ยอดคงเหลือ = ยอดรวม − มัดจำ); ยอดคงเหลือติดตามนอกระบบ
- ขอสลิปใหม่: ไม่ส่งอีเมล (ประหยัดโควตา) แอดมินคัดลอกลิงก์ส่งเอง มีกล่องแจ้งบนจอ
- production ส่งอีเมลผ่าน GAS `MailApp` (ไม่มี `RESEND_API_KEY`) จึงมีโควตารายวันของบัญชี Google
- ไฟล์: `lib/{booking-extras,email-service,line-service,telegram-service}.ts`, `app/api/admin/bookings/[id]/payment/route.ts`, `app/{admin,pay,status}/page.tsx`, `app/components/BookingDetailModal.tsx`, `tests/phase37-payment-verified-notify.test.ts`
- ตรวจ: typecheck ผ่าน, lint มีเฉพาะ warning เดิม, test 368/368 (หลังเพิ่มเคส Telegram: ไฟล์ phase37 ผ่าน 6/6), localhost หน้าเช็กสถานะแสดงป้ายมัดจำถูกต้อง (คืนข้อมูล demo แล้ว); production smoke `/`, `/status`, `/admin`, `/pay` = 200, PATCH payment ไม่มี session = 401
- localhost หน้าแอดมิน: กล่องแจ้งตอนขอสลิปใหม่และป้าย "ได้รับมัดจำแล้ว" แสดงถูกต้อง (คืนข้อมูล demo แล้ว)
- ยังไม่ได้ตรวจ: การส่งอีเมล/LINE/Telegram จริงบน production
- พบของเดิม: หมายเหตุขอสลิปใหม่ยังค้างหลังยืนยันรับเงิน (หน้าเช็กสถานะแสดงหมายเหตุนี้)

---

## ✅ (22 ธันวาคม 2569) — พับประวัติใน popup ใบจอง และแสดงสถานะเป็นคำไทย (deploy แล้ว)

- commit `e8dd213`; Worker `409359f6-a92e-4b95-b3e8-970c7dd81ec9` · ถอยกลับ: `npx wrangler rollback 18ac7060-8932-40df-8d39-7c24c9b6d2a6`
- ประวัติใน popup พับไว้ก่อน กด "ดูประวัติการเปลี่ยนสถานะ (จำนวน)" เพื่อกาง; ใช้คำไทยชุดเดียวกับแท็บ Audit; สิทธิ์การเห็นคงเดิม
- ไฟล์: `app/components/{AuditPanel,BookingDetailModal}.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 363/363, localhost จอ 375px พับ/กางได้ ไม่มี horizontal overflow และ console error; production smoke `/`, `/admin`, `/admin/login` 200, `/api/admin/audit` 401 (ยังไม่ได้เปิด popup บน production)

---

## ✅ (22 ธันวาคม 2569) — Esc ที่กล่องยืนยันปิดหน้ารายละเอียดใบจองไปด้วย (แก้และ deploy แล้ว)

- commit `9e0dc2c`; Worker `18ac7060-8932-40df-8d39-7c24c9b6d2a6` (CI หลัง push; deploy ในเครื่องก่อนหน้า `67d975d4-47ab-4789-bf35-0ee2f9961d4e` โค้ดเดียวกัน) · ถอยกลับ: `npx wrangler rollback dae9805b-8dc6-4f17-bef0-08ee8e31be5f` (รุ่นก่อนงาน popup)
- สาเหตุ: release `014dc63` ย้าย listener ของ `AlertDialog` ไป capture phase ทำให้บางครั้งทำงานก่อน listener ของ popup รายละเอียด; แก้โดยให้ popup ข้าม Esc ที่ `defaultPrevented`
- ไฟล์: `app/components/{BookingDetailModal,EventDetailModal,LayoutImagesManagementModal}.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 363/363, e2e 16/16 + ทดสอบชั่วคราว 1/1 (ล้มก่อนแก้ ผ่านหลังแก้), production smoke อ่านอย่างเดียวผ่าน

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — popup ฟอร์มไม่ปิดเมื่อคลิกข้างนอก (แก้และ deploy แล้ว)

- commit `014dc63`; Worker `0d0ed6dc-9041-4ede-ac19-91646e42a6ed` (CI หลัง push; deploy ในเครื่องก่อนหน้า `ad240cc2-74da-4763-9f86-3a9c190b95c7` โค้ดเดียวกัน) · ถอยกลับ: `npx wrangler rollback dae9805b-8dc6-4f17-bef0-08ee8e31be5f`
- พฤติกรรม: popup แก้ไขใบจอง / ราคาอาหาร / ค่าห้อง ปิดด้วยกากบาท, ยกเลิก หรือ Esc เท่านั้น; Esc ปิด dropdown, ปฏิทิน หรือกล่องยืนยันก่อน ไม่ปิด popup ข้างใต้
- ไฟล์: `app/components/{AdminEditBookingModal,FoodPriceManagementModal,RoomFeeManagementModal,ThaiDatePicker,AlertDialog}.tsx`
- ตรวจ: typecheck ผ่าน, lint ไม่มี error ใหม่ (มีแต่ warning), test 363/363, e2e 16/16 + ทดสอบ popup ชั่วคราว 6/6 (จอ 1280/375); ลบแถวทดสอบในเครื่องแล้ว, production smoke อ่านอย่างเดียวผ่าน (หน้าเว็บ/แคตตาล็อก 200, API ผู้ดูแล 401); ยังไม่ได้กดทดสอบ popup บน production หรือมือถือจริง

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — หัวเรื่อง popup จัดการผู้ดูแลบนจอแคบ และปิดงาน

- commit `42bde44`; Worker `dae9805b-8dc6-4f17-bef0-08ee8e31be5f` · ถอยกลับ: `npx wrangler rollback 56f1047f-be9d-4bfc-afb4-2daa43c3495e`
- ไฟล์: `app/components/AdminUserManagementModal.tsx` (ป้าย Superadmin Only ลงบรรทัดใหม่เมื่อที่ไม่พอ)
- ตรวจ: typecheck/lint ผ่าน, test 363/363, e2e 16/16, ภาพในเครื่องจอ 320/1280 ผ่าน, production smoke อ่านอย่างเดียวผ่าน
- ตรวจ production (อ่านอย่างเดียว): ใบจองหลายวันที่อนุมัติ มีค่าใช้จ่าย และยังไม่ชำระ = 0 รายการ จึงไม่ต้องตามผู้จองจากบั๊กลิงก์ชำระเงิน
- ค้าง (เจ้าของระบบ): จองทดสอบจริง 1 ใบแบบ 2 วัน (อีเมล, LINE/Telegram, แนบสลิป, มือถือจริง); ตรวจเลขบัญชี/QR รับโอนกับการเงิน

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — ลิงก์ชำระเงินของการจองหลายวันเปิดไม่ได้ (แก้และ deploy แล้ว)

- commit `dff4088`; Worker `56f1047f-be9d-4bfc-afb4-2daa43c3495e` · ถอยกลับ: `npx wrangler rollback edd78676-d0f1-4621-b3e8-27828eca4d62`
- อาการ: การจองหลายวันที่อนุมัติแล้ว เปิด `/pay` ได้ 404 แนบสลิป/กรอกข้อมูลใบเสร็จไม่ได้ (แถววันแรกมี `booking_group_id` = id ตัวเอง แต่การค้นด้วย token กรอง `IS NULL`)
- ไฟล์: `app/api/payments/[token]/route.ts`, `tests/phase28-gas-bridge-email-payments.test.ts`
- ตรวจ: typecheck ผ่าน, lint ผ่าน (warning 16), test 363/363, e2e 16/16, probe API/สิทธิ์/flow ในเครื่อง 205/205 ไม่มี 5xx (แก้ไขใบที่รออนุมัติตรวจแค่การปฏิเสธข้อมูลไม่ครบ; การแก้สำเร็จครอบคลุมด้วย unit test เท่านั้น), UI 320/375/1280 ไม่พบ console error หรือ overflow แนวนอน
- production smoke อ่านอย่างเดียวผ่าน (หน้าเว็บ 200, API ผู้ดูแล 401, token ปลอม 404); smoke พิสูจน์ตัวแก้บนระบบจริงไม่ได้ เพราะไม่ได้ใช้ token ของลูกค้า
- ตรวจแล้ว: ไม่มีใบจองหลายวันที่อนุมัติแล้วค้างชำระ
- ข้อสังเกต: `next build` ในเครื่องพังเป็นบางครั้ง (`fetch failed` / `bad port` จาก miniflare) รันซ้ำแล้วผ่าน; modal จัดการผู้ดูแลที่จอ 320px หัวเรื่องตัดเป็น 3 บรรทัด (ไม่ได้แก้)
- ยังไม่ได้ทดสอบ: กดส่งฟอร์ม `/book` ในเบราว์เซอร์ (สร้างการจองผ่าน API), ส่งอีเมล/LINE/Telegram จริง, อัปโหลดสลิปจริงผ่าน Drive, มือถือเครื่องจริง

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — ใบเสร็จในอีเมลอนุมัติ และปุ่มส่งอีเมลตัวอย่างปุ่มเดียว

- commit `b666142`; Worker `edd78676-d0f1-4621-b3e8-27828eca4d62` · ถอยกลับ: `npx wrangler rollback 30fede0b-5881-4087-8216-482de0d00e7b`
- อีเมลอนุมัติ (HTML และข้อความล้วน) แสดงชื่อ สาขา เลขผู้เสียภาษี และที่อยู่ออกใบเสร็จครบ (เดิมไม่มีที่อยู่ และฉบับข้อความล้วนไม่มีข้อมูลใบเสร็จ)
- เหลือปุ่มเดียว "ส่งอีเมลตัวอย่าง 4 ฉบับ"; ลบอีเมลทดสอบแบบฉบับเดียว — `POST /api/admin/email-settings` ส่ง 4 ฉบับเสมอ
- ตรวจ: typecheck/lint ผ่าน, test 362/362, e2e 16/16, ปุ่มจำลองจอ 375 ในเครื่อง, production smoke อ่านอย่างเดียวผ่าน
- ค้าง: ยังไม่ได้กดส่งอีเมลหลังแก้บนระบบจริง

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — ปุ่ม popup บนจอเตี้ย, แก้ตามผลรีวิว และปุ่มส่งอีเมลตัวอย่าง

- commits `11737b4`, `8eabb5f`, `99ac73a`, `6b77a7c` (อีเมลตัวอย่างฉบับแรกกรอกครบทุกช่องเสริม); Worker `30fede0b-5881-4087-8216-482de0d00e7b` · ถอยกลับ: `npx wrangler rollback 235d824f-efdc-4dbe-a521-cc3135680eea`
- จอสูง ≤600px popup รายการจองเลื่อนทั้งกล่อง ปุ่มไม่ถูกตัด (เดิมมือถือแนวนอน + กล่องเหตุผลไม่อนุมัติ กดปุ่มท้ายไม่ได้)
- แจ้งใบเสร็จเงินสดเฉพาะเมื่อติ๊กต้องการใบเสร็จ; ใบเงินสดไม่พูดถึงสลิปและไม่เตือนเรื่องบัญชีตอนอนุมัติ; การ์ดผลค้นหาหน้ายกเลิกเป็นโทนแดง
- ผู้ดูแลระบบสูงสุด: ตั้งค่าบัญชี & ทดสอบ → "ส่งอีเมลตัวอย่าง 4 ฉบับ" ใช้แม่แบบจริง หัวเรื่อง `[ทดสอบ]` ไม่เขียนฐานข้อมูล (`lib/email-samples.ts`)
- ตรวจ: typecheck/lint ผ่าน, test 362/362, e2e 16/16, popup จำลองจอ 320/375/768/812x375/1920, production smoke อ่านอย่างเดียวผ่าน
- ค้าง: ยังไม่ได้กดส่งอีเมลตัวอย่างบนระบบจริง; ยังไม่ได้ลองบนมือถือเครื่องจริง; แจ้งเตือนเงินสดที่ส่งล้มเหลวไม่ส่งซ้ำ

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — ผู้รับอาหารและช่องทางชำระเงินในการแจ้งเตือน

- commit `42706a4`; Worker `c8e79175-d58a-44f1-8648-1249ed077b5b` · ถอยกลับ: `npx wrangler rollback 8ab9306b-f20d-45a3-9ee7-2cf3df549920`
- "จัดอาหารให้" แสดงทุกมื้อที่สั่ง รวม "ทั้งหมด" พร้อมจำนวนคน (คำขอใหม่/อนุมัติ ทุกช่องทาง และสรุปประจำวัน)
- อีเมลอนุมัติและ LINE/Telegram ตอนแนบสลิประบุ โอนเงิน/เงินสด
- ผู้จองเงินสดส่งข้อมูลใบเสร็จ: แจ้ง LINE/Telegram ครั้งเดียว (marker `cash_receipt_notified:<bookingId>` ใน `system_settings`; บันทึกก่อนส่ง จึงไม่ส่งซ้ำแม้ส่งล้มเหลว)
- popup ใบเงินสดไม่พูดถึงสลิป; หน้า `/status?mode=cancel` เป็นโทนแดงกุหลาบ
- ไฟล์: `lib/booking-extras.ts`, `line-service.ts`, `telegram-service.ts`, `email-service.ts`, `app/api/payments/[token]/route.ts`, `app/status/page.tsx`, `app/components/BookingDetailModal.tsx`, tests phase28/phase35
- ตรวจ: typecheck/lint ผ่าน, test 361/361, e2e 16/16 (รันก่อนแก้เงื่อนไขมื้ออาหารใน `formatFoodAudience`); localhost หน้ายกเลิก 375px และ popup เงินสดผ่าน; production smoke อ่านอย่างเดียวผ่าน
- ค้าง: การส่งอีเมล/LINE/Telegram จริง **NOT RUN**

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — จัดการจากแท็บรายการคำขอได้ในหน้าเดิม

- commit `18be5ee`; Worker `8ab9306b-f20d-45a3-9ee7-2cf3df549920` · ถอยกลับ: `npx wrangler rollback 851ded30-cbe9-4f7b-8bf2-8bad29ba57f7`
- การ์ดคำขอมีปุ่ม "จัดการ" (staff: "ดูรายละเอียด") เปิด popup ทับหน้าเดิม; "จัดการในปฏิทิน" เปลี่ยนเป็นลิงก์รอง "ดูในปฏิทิน"; ปุ่มใน popup ปฏิทินเปลี่ยนชื่อเป็น "ไปรายการคำขอ"
- ลบ prop `readOnly` ของ `BookingDetailModal`; สิทธิ์ใช้กติกาเดิม ไม่แก้ API/ฐานข้อมูล
- ไฟล์: `app/admin/page.tsx`, `app/components/AdminCalendarPanel.tsx`, `BookingDetailModal.tsx`, `EventDetailModal.tsx`, `tests/e2e/smoke.spec.ts`
- ตรวจ: typecheck/lint ผ่าน, test 358/358, e2e 16/16; localhost superadmin/admin/staff ที่ 1280px และ 375px ผ่าน; production smoke ผ่าน (ไม่ได้ล็อกอินบน production)
- ค้าง: ทดสอบอีเมลจริง **NOT RUN** (ผู้ใช้ขอข้ามไว้ก่อน)

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — คืนปุ่มทางลัด "ไปหน้าผู้ดูแล" ใน popup ปฏิทิน

- commit `5a9b794`; Worker `851ded30-cbe9-4f7b-8bf2-8bad29ba57f7` · ถอยกลับ: `npx wrangler rollback 6ea99ed1-2d6e-449d-8cdf-fea9240944ff`
- `f283784` ลบลิงก์เดิมใน popup ของ `/calendar` ออก; คืนใน popup หน้าแรกและ `/calendar` สำหรับ superadmin/admin/staff (`/admin?code=...`) ไม่แสดงแก่ผู้ที่ไม่ล็อกอินและใน popup ของ `/admin`
- ไฟล์: `app/components/BookingDetailModal.tsx`, `app/components/EventDetailModal.tsx`
- ตรวจ: typecheck/lint ผ่าน, test 358/358, e2e 16/16; localhost superadmin/staff/ไม่ล็อกอิน ผ่าน; production smoke ผ่าน (หน้าเว็บ 200, API ผู้ดูแล 401, พบข้อความปุ่มในไฟล์ที่เสิร์ฟ; ไม่ได้ล็อกอินบน production)
- ค้าง: ทดสอบอีเมลจริง (รออนุมัติ/อนุมัติ) บนเวอร์ชันปัจจุบัน **NOT RUN** — ผู้ใช้ขอข้ามไว้ก่อน

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — จัดการการจองจากทุกปฏิทิน

- commit `f283784`, `4165371`; Worker `6ea99ed1-2d6e-449d-8cdf-fea9240944ff`
- popup เดียวกันใช้ที่หน้าแรก, `/calendar`, ปฏิทินใน `/admin` (`EventDetailModal`, `BookingDetailModal`, `BookerCancel`; ลบ `CalendarEventActions`)
- การ์ดใน `/admin` ไม่มีปุ่มจัดการแล้ว ใช้ลิงก์ "จัดการในปฏิทิน" (`/calendar?...&open=1`)
- กติกาใหม่: superadmin เปลี่ยน `approved` → `rejected` ได้ (ต้องมีเหตุผล; ห้ามถ้ามีสลิปหรือชำระแล้ว; ไม่ส่งอีเมลหาผู้จอง)
- เมนู "ยกเลิกการจอง" → `/status?mode=cancel`; จอเล็กกว่า 360px ซ่อนไอคอนสถิติ
- ตรวจ: typecheck/lint ผ่าน, test 358/358, e2e smoke 16/16 (รันก่อนแก้ Escape/ป้ายสถานะ), ทดสอบ superadmin/admin/staff/ผู้จองบน localhost, production smoke ผ่าน (ไม่ได้ล็อกอินบน production)
- ค้าง: ทดสอบอีเมลจริงรอบ 1 และ 2 (รอผู้ใช้จองใบทดสอบโอนเงิน/เงินสด)

## ✅ งานก่อนหน้า (22 ธันวาคม 2569) — จัดการ/ยกเลิกการจองจากหน้าปฏิทิน และช่องทางชำระเงินในอีเมลฉบับแรก

- `/calendar` popup: ผู้จองยกเลิกเองด้วยเบอร์ 4 ตัวท้าย; admin/superadmin อนุมัติ ไม่อนุมัติ ยกเลิก แก้ไข (admin แก้ใบที่อนุมัติแล้วไม่ได้); staff ดูอย่างเดียว
- ปฏิทินผู้ดูแลเพิ่มปุ่มยกเลิก; อีเมลรับคำขอแสดงช่องทางชำระเงินเมื่อมีค่าใช้จ่าย
- ไฟล์: `app/components/CalendarEventActions.tsx` (ใหม่), `CalendarWorkspace.tsx`, `AdminCalendarPanel.tsx`, `app/calendar/page.tsx`, `app/admin/page.tsx`, `lib/email-service.ts`, `tests/phase35-notify-payment-method.test.ts`
- ตรวจ: typecheck PASS, lint PASS, test 353/353; localhost ทดสอบ superadmin/admin/staff/ผู้จอง รวมใบหลายวัน PASS; production smoke PASS (audit ไม่ล็อกอิน 401)
- Commit `cd03db4` · Worker `cd6997cb-a7bc-4ca7-a53b-8285e2265048` · ถอยกลับ: `npx wrangler rollback 43e502a0-aeb8-4106-bffd-8c4e125fa712`
- ค้าง: ทดสอบอีเมล 2 รอบบนระบบจริง
- หน้าแรกใช้ `PublicCalendar` แยกต่างหาก ไม่ได้เพิ่มปุ่ม

---

## 🧪 ตรวจซ้ำบน localhost และปิดงาน (22 ธันวาคม 2569)

- ไม่มีการแก้โค้ดระบบ ไม่ deploy; แก้เฉพาะ `tests/e2e/smoke.spec.ts` ให้ตรงหน้าจอปัจจุบัน (ปฏิทินเป็นแท็บแรกของผู้ดูแล, หัวข้อหน้าแรกเปลี่ยน — ล้าสมัยตั้งแต่ 21 ธ.ค.)
- PASS: typecheck, lint (0 errors), test 353/353, E2E 18/18 (ใช้ Chrome ในเครื่อง เพราะไม่ได้ติดตั้ง headless shell ของ Playwright)
- E2E รวม flow ชั่วคราว: จองแบบเงินสด, อนุมัติ, superadmin แก้ชื่อใบที่อนุมัติแล้ว, หน้า `/pay` ไม่แสดงบัญชีโอน, รับเงินสด, ยกเลิกเองหลังจ่ายถูกปฏิเสธ (409), เบอร์ผิด (404), ยกเลิกเองสำเร็จ, audit, ฟอร์มจอง (Wi-Fi, อาหารจัดให้ใคร, เงินสด)
- ส่งฟอร์มจองผ่านหน้าจอจริง PASS: บันทึก `payment_method=cash`, อาหารกลางวันเฉพาะผู้เข้าร่วม, Wi-Fi 12 บัญชี ลง DB ครบ
- NOT RUN: ส่งอีเมล/LINE/Telegram จริง (localhost ไม่มี credential), หน้าผู้ดูแลบนระบบจริง, ปุ่มในป๊อปอัปปฏิทินในรอบนี้
- ตรวจ production (อ่านอย่างเดียว): ยังไม่มีการจองใหม่หลัง deploy; `line_notifications` ค้าง `pending` 3 แถวเป็นการจองภายในไม่มีค่าใช้จ่ายซึ่งระบบตั้งใจไม่ส่ง
- ควรแจ้งคุณนาถลดาและผู้ดูแลเรื่องขั้นตอนรับเงินสดก่อนประกาศใช้

---

## ✅ ปล่อยขึ้นระบบแล้ว (22 ธันวาคม 2569) — แท็บ Audit, ยกเลิกเอง, ชำระเงินสด และอื่น ๆ

- งาน: แท็บ Audit, ผู้จองยกเลิกเอง (`/status`), superadmin แก้ใบที่อนุมัติแล้ว, ปุ่มแก้ไขในปฏิทินผู้ดูแล, อาหารจัดให้ใคร, Wi-Fi กรอกเอง, เลือกโอน/เงินสด พร้อมกำหนดชำระใหม่, Font รายงานตามมาตรฐานราชการ
- Commits: `a4e6033`, `4092fd3`, `803530b` · Worker Version `43e502a0-aeb8-4106-bffd-8c4e125fa712`
- ฐานข้อมูลจริง: สำรองก่อนปล่อยที่ `C:\Users\ADMIN\Documents\meeting-db-backups\meeting_db-2026-12-22.sql` (นอก repo มีข้อมูลส่วนบุคคล); migration `0025` สำเร็จ ตรวจพบ `booking_audit`, trigger 2 ตัว, `bookings.payment_method` ครบ; ย้อนเก็บประวัติเดิมเข้า Audit 9 รายการ; การจอง 4 แถวเท่าเดิม
- Verification: typecheck PASS, lint 0 errors, test 46 ไฟล์ / 353 เทสต์ PASS; production smoke `/`, `/status`, `/book`, `/admin/login` แสดงผลปกติ 0 console errors, `/api/admin/audit` ไม่ล็อกอินได้ 401, `/report` 200
- ถอยกลับ: `npx wrangler rollback 7b7483d4-cfb0-4cda-8ae7-31ba5c2d9b05` (schema ใหม่เป็นการเพิ่มเท่านั้น โค้ดเก่าใช้ต่อได้); ถ้าต้องถอย schema ใช้ `migrations/rollback/0025_rollback_audit_and_payment_method.sql` (export `booking_audit` ก่อน)
- ยังไม่ได้ทดสอบ: กดส่งฟอร์ม `/book` ในเบราว์เซอร์ (สร้างการจองผ่าน API), ส่งอีเมล/LINE/Telegram จริง; หน้าผู้ดูแลหลังล็อกอินบนระบบจริง
- ข้อจำกัด: "1 วันทำการ" ไม่หักวันหยุดนักขัตฤกษ์; กด "รับเงินสดแล้ว" ผิดย้อนจากหน้าจอไม่ได้
- ข้อสังเกต: เทสต์ phase35 "self-cancel is refused on the day of use" ล้ม 1 ครั้ง รันซ้ำผ่าน 4 รอบ ยังไม่ทราบสาเหตุ

---

## 🆕 งานล่าสุด (วันที่ 21 ธันวาคม 2569)

### ตรวจ `extra_details.diet` เมื่อแก้เมนู + เทสต์ใบจอง 20 วัน (D1 limits) + E2E ขั้นอนุมัติครบวงจร (`10a8730`; deploy `7b7483d4-cfb0-4cda-8ae7-31ba5c2d9b05`; ไม่มี migration)

- **`lib/booking-service.ts`**: ใน `updatePendingBooking` เมื่อแก้ `items` ให้เช็ก `dietTotal <= lunchHeadcount` (เกินคืน `ValidationError` 400); ถ้าลบอาหารกลางวันออกหมดให้เคลียร์ `diet` ออกจาก `extra_details` (คง key อื่น เช่น `snack_times`) และบันทึกประวัติ `ล้างข้อมูลอาหารพิเศษ (ไม่มีอาหารกลางวัน)`
- **`tests/phase34-admin-edit-pending-booking.test.ts`**: เพิ่มเทสต์ `34.8` (`diet` validation & cleanup) และ `34.9` (แก้ใบจอง 20 วันผ่าน spy DB ยืนยัน `<= 100` bound params/stmt และ `<= 25` queries, มัดจำเฉพาะวันแรก)
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS (44 ไฟล์ / 346 เทสต์ รวม `phase34` 9/9), **Local Playwright E2E (`wrangler dev --port 3100`) PASS 27/27** (รวมขั้นกด `อนุมัติ` → `ยืนยันอนุมัติ` → สถานะ `อนุมัติแล้ว` คงข้อมูล `สสส.ลำปาง` / `การบิน` / `08:00` / `1,250 บาท` และซ่อนปุ่ม `แก้ไขข้อมูล` ทั้งบนการ์ดและโมดอลรายละเอียด + กรองปฏิทิน `อนุมัติแล้ว`, 0 console/page errors), ล้างข้อมูล E2E และ `.playwright-cli/` เรียบร้อย, Live Smoke PASS (`/` HTTP 200 ไม่มี `เช็กตารางห้องว่างเต็มจอ` คง `href="/calendar"`, `/calendar` HTTP 200, `/admin/login` HTTP 200, `PATCH /api/admin/bookings/nonexistent` unauth HTTP 401)

### แก้บั๊กจาก Code Review (Standards + Spec) และ Playwright E2E — `RoomSelect` z-index + O(1) D1 query (`43dbc9b`; deploy `99c85151-aed5-4b2f-8d85-80b88b82fe0d`; ไม่มี migration)

- **`lib/booking-service.ts`**:
  - ยุบ conflict check, guard (10 params คงที่), `UPDATE bookings` และ `INSERT INTO booking_items` (`UNION ALL`) ของ `updatePendingBooking` เป็น O(1) ต่อ `days_total` กันชนเพดาน D1 (100 params/stmt, 50 queries/req) สำหรับใบจองยาว 16–30 วัน
  - คงเมนูรายวันเดิม (`day_menus`) เมื่อไม่ได้ส่ง `payload.items` (`undefined`)
  - เพิ่มตรวจกฎอาหารกลางวัน ≤ 1 ประเภท/วัน, ชุดอาหารว่าง ≤ 1 แบบ/วัน, และกัน `item_code` ซ้ำ
  - ตรวจ `typeof === 'string'` ก่อน `.trim()`/`.replace()` (คืน 400 แทน 500), จำกัด `meeting_type` ด้วย `SWITCHABLE_MEETING_TYPES`, และบันทึกประวัติ `ล้างเวลาเข้าจัดเตรียมเดิม` เมื่อเปลี่ยน `starts_at`
- **`app/components/AdminEditBookingModal.tsx`**:
  - แก้ live preview `ยอดรวมทั้งสิ้น (ไม่รวมเงินมัดจำ)` ให้ตรงกับส่วนอื่นของระบบ (มัดจำแยกออกเป็นเงินคืนหลังจบงาน)
  - ติดตาม `itemsDirty` (ส่ง `items` เฉพาะตอนแก้รายการอาหาร), เก็บจำนวนเป็น `string` ให้ลบพิมพ์ใหม่ได้ไม่เด้งเป็น `0`, เพิ่ม timeout `AbortController` 20 วินาที, ลบ `isJson` ที่ไม่ใช้, และอัปเดตข้อความเตือน multi-day
- **`app/components/RoomSelect.tsx` (พบบั๊กจริงจาก Playwright)**: ปรับ z-index ของ portal dropdown/bottom-sheet จาก `z-50` เป็น `z-[65]` เพื่อให้แสดงเหนือ `AdminEditBookingModal` (`z-[60]`) และยังอยู่ใต้ `z-70` (ก่อนแก้กดเลือกห้องในโมดอลแก้ไขไม่ได้)
- **`tests/phase34-admin-edit-pending-booking.test.ts`**: เพิ่มเทสต์ non-string 400, duplicate/lunch/snack validation, คงเมนูรายวันเมื่อไม่ส่ง `items` และ log ล้าง `setup_starts_at`
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS (44 ไฟล์ / 344 เทสต์), **Local Playwright E2E (`wrangler dev --port 3100`) PASS 22/22** (`/` desktop & mobile ไม่มีปุ่มซ้ำ/0 overflow, `/admin` default calendar + 6 การ์ดเหนือปฏิทิน + กรองได้, เปิดโมดอลแก้ไข 390px 0 overflow, เลือกห้อง `การบิน` + `08:00–12:00` + `25` คน + `สสส.ลำปาง` + `tea1×25`, ลบจำนวนพิมพ์ใหม่ได้, live preview ไม่รวมมัดจำ, บันทึกแล้วอัปเดตในรายการ/โมดอลรายละเอียด/ประวัติ `1,250 บาท` และคงค่าหลัง reload, 0 console/page errors), ล้างข้อมูล E2E และ `.playwright-cli/` เรียบร้อย, Live Smoke PASS (`/` HTTP 200 ไม่มี `เช็กตารางห้องว่างเต็มจอ` คง `href="/calendar"`, `/calendar` HTTP 200, `/admin/login` HTTP 200, `PATCH /api/admin/bookings/nonexistent` unauth HTTP 401)

### ลบปุ่มปฏิทินซ้ำหน้า `/` + ยกการ์ดสรุปสถานะเหนือปฏิทิน `/admin` + สิทธิ์แก้ไขใบจอง `pending` สำหรับ admin/superadmin (`b2c5908`; deploy `71e93200-c431-4839-8f89-5e8b0f37266e`; ไม่มี migration)

- **`/` (`app/page.tsx`)**: ลบปุ่ม `เช็กตารางห้องว่างเต็มจอ` ทั้งมือถือและเดสก์ท็อปที่ซ้ำกับเมนู `ปฏิทิน` บน Navbar เหลือ CTA หลัก `เริ่มจองห้องประชุมนี้` และลบ import `Link` ที่ไม่ใช้
- **`/admin` (`app/admin/page.tsx`)**: ย้ายแถบการ์ดสรุปสถานะ 6 ใบ (`ทั้งหมด / รอการอนุมัติ / รอตรวจสลิป / อนุมัติแล้ว / ไม่อนุมัติ / ยกเลิก`) ออกมาแสดงเหนือทั้งโหมด `ปฏิทินห้องประชุม` และ `รายการคำขอ` คลิกการ์ดเพื่อกรองได้ทันที และลบ dropdown `กรองสถานะในปฏิทิน` ที่ซ้ำซ้อน
- **Backend แก้ไขใบจอง `pending` (`lib/booking-service.ts`, `lib/admin-bookings.ts`, `app/api/admin/bookings/[id]/route.ts`)**: เพิ่ม `updatePendingBooking` และ `PATCH /api/admin/bookings/[id]` (อนุญาตเฉพาะ `admin`/`superadmin`, `staff` ได้ 403, ล็อกแก้ไขเฉพาะ `status='pending'`, ตรวจความจุ/ประเภทงาน/ผังห้อง, ตรวจเวลาชนไม่ชนกลุ่มตัวเอง, คำนวณ `room_fee_thb`/`deposit_thb`/`total_price_thb` ใหม่จาก catalog, รองรับ multi-day คง `days_total` เดิม, บันทึก audit ลง `booking_status_history` โดยไม่ส่งแจ้งเตือนจนกว่าจะอนุมัติ) และเพิ่ม `getAdminBookingById` เพื่อคืนข้อมูลครบชุดหลังบันทึก
- **UI แก้ไขใบจอง (`app/components/AdminEditBookingModal.tsx`, `app/admin/page.tsx`)**: เพิ่ม modal แก้ไขครบทุกส่วน (ห้อง, ประเภทงาน, วันเวลา, กิจกรรม, หน่วยงาน, ผู้ประสานงาน, จำนวนคน, ผังห้อง, อุปกรณ์, อาหาร/เบรก) พร้อมคำนวณราคาสด ปุ่ม `แก้ไขข้อมูล` เฉพาะ `admin`/`superadmin` และ `status === 'pending'` และจัดการ `Escape` กันปิดโมดอลซ้อน
- **Tests (`tests/phase34-admin-edit-pending-booking.test.ts`)**: ทดสอบแก้ห้อง/เวลา/จำนวนคน/หน่วยงาน/เบรก, self-overlap vs conflict, ล็อก non-pending, multi-day deposit day 1, history audit & no LINE queue on edit, preserve updated values on approve, และ role guard 401/403/200
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, `npm run deploy` PASS (`71e93200-c431-4839-8f89-5e8b0f37266e`), Live Smoke PASS (`/` HTTP 200 ไม่มี `เช็กตารางห้องว่างเต็มจอ` คง `href="/calendar"`, `/calendar` HTTP 200, `/admin/login` HTTP 200, `PATCH /api/admin/bookings/nonexistent` unauth HTTP 401); *หมายเหตุ: ไม่ได้ทดสอบล็อกอินแอดมิน/กดแก้ไข UI บน live/local browser ในรอบนี้*

### ปุ่มลัดปฏิทินบนมือถือหน้า `/` + ลิงก์แจ้งเตือน LINE/Telegram เด้งเข้าปฏิทิน + จำ `?code=` ข้ามหน้าล็อกอิน (`7e9b5ba`; deploy `53a57504-aa40-403a-8937-051a29388df9`; ไม่มี migration)

- **`/` & Navbar (`app/page.tsx`, `app/layout.tsx`)**: เพิ่มแถบปุ่มลัด `เช็กตารางห้องว่างเต็มจอ` + `เริ่มจองห้องประชุมนี้` เฉพาะมือถือ (`lg:hidden`) ใต้ตัวเลือกห้องประชุม (ซ่อนชุดซ้ำด้านล่างด้วย `hidden lg:block` คงหน้าคอมเหมือนเดิม), และแสดงคำว่า `ปฏิทิน` บน Navbar ที่ `min-[360px]:inline` (320px ยังซ่อนข้อความกันล้น)
- **`/calendar` (`app/components/CalendarWorkspace.tsx`)**: รองรับ deep-link `?date=YYYY-MM-DD&code=...` (เปิดวันงานนั้น, ไฮไลต์การ์ดด้วย `ring-2 ring-[#582c83]` + เลื่อนเข้ามุมมองโดยไม่เปิดโมดอลบังตาราง, เปิดแสดงสถานะ `rejected`/`cancelled` อัตโนมัติเฉพาะตอนรายการที่ลิงก์มาถูกปิด)
- **LINE & Telegram (`lib/line-service.ts`, `lib/telegram-service.ts`)**: เพิ่ม `calendarBookingUrl` (ต่อ `&openExternalBrowser=1` ฝั่ง LINE); **อนุมัติแล้ว** ปุ่มหลัก `ดูปฏิทินวันงาน` + ปุ่มรอง `ดูรายละเอียด (ผู้ดูแล)`; **คำขอใหม่/สลิป/เปลี่ยนประเภท** ปุ่มหลัก `ตรวจสอบและอนุมัติ` + ปุ่มรอง `ดูปฏิทินวันงาน`; **สรุปรายวัน Telegram** ปุ่มท้าย `ดูปฏิทินวันนี้` (`/calendar?date=วันนี้`) คงลิงก์รหัสจองชี้ `/admin?code=...`; **ปิดงาน/ยกเลิก/ไม่อนุมัติ** ปุ่ม `ดูปฏิทินวันงาน` + `ดูในระบบ (ผู้ดูแล)` (1 push = 1 ข้อความ ไม่เพิ่มโควต้า LINE)
- **Admin Login Redirect (`lib/types.ts`, `app/admin/page.tsx`, `app/admin/login/page.tsx`)**: เพิ่ม `safeAdminNext` (client-safe ใน `lib/types.ts`, อนุญาตเฉพาะ `/admin` หรือ `/admin?...` กัน open redirect) เพื่อจำ `?code=...` ตอนเด้งไป `/admin/login` และพากลับมารายการเดิมหลังล็อกอิน
- **Tests (`tests/phase6-line.test.ts`, `tests/phase10-telegram.test.ts`, `tests/phase12-notify-format.test.ts`, `tests/phase24-auth-input.test.ts`)**: อัปเดตเทสต์ปุ่มคู่ LINE/Telegram และเพิ่มเทสต์ `calendarBookingUrl` + `safeAdminNext`
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, `npm run build:worker` PASS, Local Playwright (`wrangler dev`) **PASS 36/36** (320/360/375/390/1440px overflow 0px, CTA เหนือพับที่ 390×844 `bottom=436/490`, dropdown ไม่ถูกตัดทั้ง `floor7`/`teak`, deep-link ไฮไลต์และไม่เปิดโมดอลบัง, login redirect กลับ `/admin?code=...`), Live Smoke (`https://meeting-room-booking-system.chookait-tom.workers.dev`) **PASS 9/9** (HTTP 200 `/`, `/calendar`, `/calendar?date=2026-12-21`, `/admin/login`, mobile 390×844 overflow 0px + ปุ่ม `ปฏิทิน`, CTA เหนือพับ, `/admin?code=...` พก `next`, 0 unexpected errors)

### ลบปุ่มซ้ำ `เปิดปฏิทินเต็มจอ` ใน `PublicCalendar` หน้า `/` (`aa06844`; deploy `1bfe740d-f8be-4312-88de-58e1930bddd5`; ไม่มี migration)

- **`/` (`app/components/PublicCalendar.tsx`)**: ลบปุ่มลัด `เปิดปฏิทินเต็มจอ` ที่ซ้ำกับปุ่ม `เช็กตารางห้องว่างเต็มจอ` บนการ์ดขวาและเมนู `ปฏิทิน` บน Navbar พร้อมลบ import `Link` และ `Maximize2` ที่ไม่ได้ใช้ โดยคงตารางปฏิทินรายเดือน/รายการจอง (`ปฏิทินรายเดือน | รายการจอง`) ไว้เหมือนเดิม
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, live smoke check PASS (`/` HTTP 200, `/calendar` HTTP 200, ไม่มี `เปิดปฏิทินเต็มจอ`, คง `เช็กตารางห้องว่างเต็มจอ` / `ปฏิทินรายเดือน` / `รายการจอง` / `href="/calendar"`)

### ปรับ `/admin` เป็นแท็บหลัก `ปฏิทินห้องประชุม` เปิดหน้าแรกทันที + เพิ่มปุ่มลัดบน Hero หน้า `/` (`5bf881d`; deploy `a7402cbf-2c6b-4213-a0ca-7ecfb45f113f`; ไม่มี migration)

- **`/admin` (`app/admin/page.tsx`)**:
  - แยกเป็น 2 แท็บหลักบนสุด: **`ปฏิทินห้องประชุม`** (ค่าเริ่มต้นหลังล็อกอินใหม่ 0 คลิก) | **`รายการคำขอ`** (มีป้ายจำนวน `N รออนุมัติ` และ `N สลิป` แบบสด)
  - แท็บ `ปฏิทินห้องประชุม` ซ่อนการ์ด Stats 6 ใบ / แถบค้นหา / แถบช่วงวันที่ CSV และวางตัวกรองห้อง+สถานะไว้บรรทัดเดียวบนแถบแท็บ → ตารางปฏิทินขยับขึ้นมาเหนือพับ (`calTopY = 380px` บน 1440×900, สูงขึ้นจาก `494px`)
  - เคลียร์ `localStorage` (`mrb_admin_display_mode`) ตอน logout เพื่อให้ล็อกอินรอบใหม่เปิดที่ปฏิทินเสมอ แต่ยังจำแท็บเมื่อรีโหลด, และ `/admin?code=...` หรือกระดิ่งแจ้งเตือนยังบังคับสลับไป `รายการคำขอ` ทันที
- **`/` (`app/page.tsx`)**: เพิ่มปุ่มลัด **`เช็กตารางห้องว่างเต็มจอ`** (`/calendar`) ใต้ปุ่ม `เริ่มจองห้องประชุมนี้` บนการ์ดขวา เห็นเหนือพับทันที (`bottom = 667px` บน 1440×900)
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, `playwright-cli` **PASS 18/18 (0 failed, 0 console/page errors)**, live smoke check PASS (`/`, `/calendar`, `/admin/login` HTTP 200; `/` มีปุ่ม `เช็กตารางห้องว่างเต็มจอ`)

### ดันปฏิทิน `/admin` ขึ้นหน้าจอแรก + จำโหมดล่าสุด + dropdown เลือกเดือน/ปีบน `/calendar` (`e956cd5`; deploy `661b6247-5633-4da2-a549-0df6d0f4e05e`; ไม่มี migration)

- **`/calendar` (`app/components/CalendarWorkspace.tsx`)**: เพิ่ม dropdown `เลือกเดือน` / `เลือกปี` (พ.ศ.) บนแถบหัวปฏิทิน (`min-h-[44px]`) กระโดดข้ามหลายเดือนล่วงหน้าได้ใน 2 คลิก และซิงก์กับปุ่ม `วันนี้` / Mini-Calendar
- **`/admin` (`app/admin/page.tsx`)**:
  - พับการ์ดตั้งค่า LINE + Telegram + อีเมล/บัญชีโอนเงิน (สำหรับ superadmin) เก็บไว้หลังปุ่ม `ตั้งค่าแจ้งเตือน / อีเมล` (ปิดเป็นค่าเริ่มต้น ไม่ลบฟังก์ชัน)
  - ซ่อนแถบช่วงวันที่ CSV ในโหมด `ปฏิทิน` ทำให้เปิดมาก็เห็นปฏิทินเหนือพับ (`calTopY = 494px` บน 1440×900)
  - จำโหมด `รายการจอง` / `ปฏิทิน` ใน `localStorage` (`mrb_admin_display_mode`), ยกเว้นเมื่อเปิดจาก `/admin?code=...` หรือกดรายการจากกระดิ่ง `AdminNotificationBell` ให้สลับไป `รายการจอง` ทันทีโดยไม่ทับค่าที่จำไว้
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, `playwright-cli` **PASS 15/15 (0 failed, 0 console/page errors)**, live smoke check PASS (`/calendar`, `/admin/login`, `/` HTTP 200; `/calendar` มี `เลือกเดือน` / `เลือกปี`)

### แก้บั๊กกด `Escape` ปิดโมดอลซ้อน 2 ชั้นในโหมดปฏิทินแอดมิน (`838722f`; deploy `357ccc0d-7ab5-4640-b91e-b5e8637139fa`; ไม่มี migration)

- **Root Cause (พบจาก `playwright-cli`)**: เมื่อเปิดโมดอล `รายละเอียดรายการจอง` ซ้อนบนโมดอลจัดการของ `AdminCalendarPanel` การกด `Escape` ทำให้ event listener ของทั้งสองโมดอลทำงานพร้อมกันและปิดทั้งคู่
- **Fix (`app/components/AdminCalendarPanel.tsx`, `app/admin/page.tsx`)**: เพิ่ม prop `hasParentModal={Boolean(selectedBookingDetails || rejectingBooking || isProcessingAction)}` ให้ `AdminCalendarPanel` ข้ามการปิดด้วย `Escape` เมื่อมีโมดอลแม่เปิดอยู่ พร้อมห่อ `visibleDates` ด้วย `useMemo` ลบ lint warning
- **Verification**: `playwright-cli` ครบชุด (local Desktop/Mobile/Admin + inline approve `BK-202612-FF8C` + `/calendar` admin shortcut + live production read-only) **PASS 36/36 (0 failed, 0 console/page errors)**, `npm run typecheck` PASS, `npm run lint` PASS (0 errors), `npm run test` PASS, ล้างข้อมูลชั่วคราว (`remaining: 0`) และ `.playwright-cli/` เรียบร้อย

### โหมดปฏิทินใน `/admin` + ขยายปุ่ม `ล้าง` บนมือถือ + ตรวจ live `/calendar` (`ba2e2b1`; deploy `b3f421af-0b3d-4be8-b10b-d9a3ef4ba033`; ไม่มี migration)

- **Admin Calendar API (`lib/admin-bookings.ts`, `app/api/admin/bookings/route.ts`)**: เพิ่ม `getAdminCalendarBookings` รองรับ `?view=calendar&from=YYYY-MM-DD&to=YYYY-MM-DD` (สูงสุด 93 วัน, HTTP 400 เมื่อผิดรูปแบบ, บังคับ `admin_session` 401 ตามเดิม, คืนข้อมูลครบทุกวันของการจองหลายวันพร้อม `coordinator_name`, `coordinator_phone`, `organization_name`, `lead_id`)
- **Admin Calendar UI (`app/components/AdminCalendarPanel.tsx`, `app/admin/page.tsx`)**: เพิ่มปุ่มสลับ `รายการจอง | ปฏิทิน` ใน `/admin` (มุมมอง `เดือน`/`สัปดาห์`/`วัน`), แสดงสีประจำ 6 ห้องตรงกับ `/calendar`, โชว์ชื่อผู้ประสานงาน+หน่วยงานบนการ์ด, คลิกเปิดโมดอลมีเบอร์โทร (`tel:`), ปุ่ม `อนุมัติ` (ใช้ `handleConfirmApprove` ตัวเดียวกับการ์ดรายการ), `ไม่อนุมัติ` และ `ดูรายละเอียดเต็ม`
- **Mobile Touch Target (`app/components/CalendarWorkspace.tsx`)**: ขยายปุ่ม `ทั้งหมด` และ `ล้าง` ใน Drawer มือถือเป็น `min-w-[44px] justify-center` (ขนาดวัดจริง `51.86×44px` และ `44×44px`)
- **Verification**:
  - `npm run typecheck`, `npm run lint`, `npm run test` (43 ไฟล์ / 336 เทสต์ รวม `tests/phase33-calendar-workspace.test.ts`): **PASS**
  - Local Browser (Desktop 1440×900 + Mobile 390×844): **PASS** (ล็อกอินแอดมิน → โหมดปฏิทิน → โมดอลอนุมัติ/ดูรายละเอียดเต็ม → ลิงก์ลัด `เปิดจัดการในหน้าผู้ดูแล` บน `/calendar` พาไป `/admin?code=...` กรองเหลือ 1 รายการ; 0 console errors, 0 overflow)
  - Live Smoke + Visual (`https://meeting-room-booking-system.chookait-tom.workers.dev`): **PASS** (`/calendar`, `/admin/login`, `/` HTTP 200; `/api/calendar?from=...&to=...` HTTP 200 / `pii_leaks=0`; `/api/admin/bookings?view=calendar` unauth HTTP 401; สีห้อง `[บิน ช.4]` บน `/calendar` ตรงกับ `/` 100%, Navbar 390px ไม่ล้น, ปุ่ม `ล้าง` `44×44px`; *หมายเหตุ: ไม่ได้ล็อกอินแอดมินบน live เพราะไม่ใช้รหัสผ่าน production ใน agent*)

### ปฏิทินเต็มจอ `/calendar` สไตล์ Google Calendar สำหรับเจ้าหน้าที่ (`a16e97c`; deploy `4c9edb6c-8cd3-491a-b65e-083dc015ae35`; ไม่มี migration)

- **Helper กลาง (`lib/calendar-rooms.ts`)**: สีประจำ 6 ห้อง (`ROOM_COLOR_MAP`), helper เวลาไทย UTC+7, คำนวณช่วงว่าง `08:30–16:30` (`computeRoomFreeSlotsForDay`), จัดคอลัมน์งานซ้อน (`layoutOverlappingEvents`), ขยายแกนเวลา overtime อัตโนมัติเมื่องานเกิน `07:00–21:00`
- **API (`app/api/calendar/route.ts`)**: เพิ่มรับ `?from=YYYY-MM-DD&to=YYYY-MM-DD` (สูงสุด 93 วัน, HTTP 400 เมื่อรูปแบบผิดหรือช่วงเกิน, คง `?month=` เดิม และไม่เปิดเผย PII)
- **Workspace เต็มจอ (`app/calendar/page.tsx`, `app/components/CalendarWorkspace.tsx`)**: มุมมอง `สัปดาห์` (คอมเริ่มต้น) / `วัน` (มือถือเริ่มต้นพร้อมแถบ 7 วัน, คอมแยก 6 คอลัมน์เทียบห้องข้างกัน) / `เดือน`, Mini-Calendar + ติ๊กเลือกหลายห้อง (`เฉพาะห้องนี้` / `ทั้งหมด` / `ล้าง`) + ซ่อน `ไม่อนุมัติ`/`ยกเลิก` เป็นค่าเริ่มต้น, คลิกช่องว่างเปิดแผงสรุปห้องว่างทั้ง 6 ห้องพร้อมปุ่ม `จอง (ภายใน)` / `จอง (ภายนอก)`, ลิงก์ลัด `/admin?code=...` เฉพาะแอดมินที่ล็อกอิน
- **Prefill หน้าจอง (`app/book/page.tsx`)**: รองรับ `?date=&start=&end=` กรอกล่วงหน้าเข้า Step 1 อัตโนมัติ (กันวันที่อดีต)
- **Navbar & ปฏิทินหน้าแรก (`app/layout.tsx`, `app/components/BookingTypeDropdown.tsx`, `app/components/PublicCalendar.tsx`)**: เพิ่มลิงก์ `ปฏิทิน` บน Navbar (ย่อปุ่มจองบนมือถือ <480px เป็น `จอง` ให้พอดี 390px ไม่ล้นขอบ), ซิงก์สี 6 ห้อง + ปุ่ม `วันนี้` + ปุ่ม `เปิดปฏิทินเต็มจอ` บนหน้าแรก
- **Verification**: `npm run typecheck` PASS, `npm run lint` PASS (0 warnings ในไฟล์ที่แก้/เพิ่ม), `npm run test` PASS (`tests/phase33-calendar-workspace.test.ts`), ตรวจ UI จริง Desktop 1440×900 + Mobile 390×844 PASS (0 console errors, 0 horizontal overflow, touch targets >= 44px; แก้ Navbar มือถือล้นขอบและปุ่มใน Drawer แล้ว), production smoke check PASS (`/calendar`, `/`, `/book` HTTP 200; `/api/calendar?from=2026-12-20&to=2026-12-26` HTTP 200 / `pii_leaks=0`; `/api/calendar?month=2026-12` HTTP 200; invalid date HTTP 400)

## 📅 ประวัติงานก่อนหน้า (วันที่ 8 ธันวาคม 2569)

### ปรับความจุห้องประชุม 2205 จาก 40 เป็น 60 คน (`d87cc56`; deploy `9effe414-1827-493c-8fe0-d752002c4024`; มี migration `0018_update_room_2205_capacity_60.sql`)

- **Database (`migrations/0018_update_room_2205_capacity_60.sql`)**: อัปเดต `rooms.capacity_max = 60` สำหรับ `room2205` และรันบนทั้ง local D1 และ remote production D1 (`meeting_db`) แล้ว (มี rollback ที่ `migrations/rollback/0018_rollback_update_room_2205_capacity_60.sql`)
- **Shared Room Catalog (`lib/types.ts`)**: ปรับ `ROOM_CATALOG.room2205.capacity` เป็น `60` และปรับความจุตามผังโต๊ะ (+50%) เป็น `{ theater: 60, classroom: 45, cluster: 36, ushape: 30, boardroom: 30 }` (หน้า `/book` ดึงค่าความจุ, ช่วงตัวเลขเตือน และป้ายผังโต๊ะจาก helper กลางอัตโนมัติ)
- **Homepage UI (`app/page.tsx`)**: อัปเดตแท็บ, ป้ายความจุสูงสุด, ชิปผังที่รองรับ และรายการสรุปหน้าแรกของห้อง 2205 จาก 40 เป็น 60 คน (คงคำบรรยาย "ขนาดเล็ก" และค่าบำรุงห้อง 8,000 บาท/วัน มัดจำ 4,000 บาทไว้ตามเดิม)
- **Tests (`tests/sqlite-d1-adapter.ts`, `tests/phase1-security-and-atomic.test.ts`)**: เพิ่ม migration `0018` ในตัวทดสอบ D1 และอัปเดตเคส `1.1`, `4.6.1` ให้ตรวจ `capacity_max = 60` (รับ 60 คน, ปฏิเสธ 61 คน) — `npm test` ผ่าน 281/281, `typecheck` ผ่าน, `build:worker` ผ่าน

## 📅 ประวัติงานก่อนหน้า (วันที่ 6 ธันวาคม 2569)

### เก็บข้อค้างจาก review (`f4c190e`; deploy `b4349d3c-7597-4a26-a06f-22e185fc03f6`; ไม่มี migration)

- ลิงก์/ปุ่ม inline ที่เล็กกว่า 44px ขยายพื้นที่กดด้วย `relative before:absolute before:-inset-3.5` (แบบเดียวกับ `/status`): ลิงก์เช็กสถานะใน `/book/success`, tel/mailto/ลิงก์ประชุมออนไลน์ใน admin, ปุ่ม "ทำเครื่องหมายอ่านแล้ว" — chip ในตารางเดือนของ `PublicCalendar` ไม่ได้ขยาย (จะทับ chip ข้างกัน; มุมมองรายการใช้แทนได้)
- `lib/stats.ts`: `status_summary`/อัตราอนุมัติ นับจากช่วง 12 เดือนทั้งก้อน (COUNT DISTINCT กลุ่ม) — การจองหลายวันคร่อมเดือนนับ 1 (กราฟรายเดือนยังนับในทั้งสองเดือน) + test `12.35`
- `migrations/rollback/0016`: ลบห้อง 2205 เฉพาะเมื่อไม่มีการจองอ้างถึง (เดิมล้มด้วย FK)
- ไม่แก้: migration 0008 (รันบน prod แล้ว, ล้มเฉพาะ DB ที่มีข้อมูลก่อน 0008 — ถ้าต้องตั้ง staging จากข้อมูลเก่าให้ export/import หลัง migrate); ไม่เขียน rollback 0007–0009 (rebuild ตาราง ย้อนเองเสี่ยงกว่า ใช้ D1 Time Travel แทน)

### แก้ 4 ข้อที่ผู้ใช้อนุมัติจาก review (`3250258`; deploy `c85fc8f7-771c-48f6-9982-a93a535b3ffb`; ไม่มี migration)

- `app/api/admin/telegram/route.ts`: GET/PATCH ตอบ 403 ให้ staff (เดิม staff ปิดแจ้งเตือน Telegram ได้และเห็น chat_id)
- `app/api/admin/users/[id]/route.ts` + `AdminUserManagementModal.tsx`: superadmin แก้ชื่อได้ (เดิม chookait ได้ 400) แต่เปลี่ยน role ไม่ได้ (กัน demote แล้วลบ); modal ไม่ส่ง role/ไม่โชว์ตัวเลือก role สำหรับ superadmin; ชื่อ 2–100 ตัว
- `reset-password`: รหัสผ่าน 8–200 ตัว (ตรงกับ login)
- `lib/booking-store.ts` + `app/book/page.tsx`: แก้ draft หลังกดส่งแล้ว → ได้ request_key ใหม่ (เดิมส่งซ้ำได้การจองเก่ากลับมา) ส่งซ้ำโดยไม่แก้ยัง idempotent
- tests `25.5`–`25.7` (280 tests ผ่าน)

### แก้บั๊กจาก code review ระดับ max (`2bea4e0`, `cb631cd`; deploy `1a1906cf-1f49-4fbb-a6b9-e6a8af44d82f`; ไม่มี migration)

- `lib/line-service.ts`: UPDATE ตอนส่ง LINE ไม่สำเร็จ bind 5 ค่าให้ 4 ช่อง → D1 throw, แถวค้าง pending (ทั้ง approved และ pending) — แก้เป็น 4 ค่า + ตัด error_message 500 ตัว
- `app/book/page.tsx`: ช่วงเวลาที่แนะนำเมื่อชนกันรวมเวลาเข้าจัดเตรียม → กดแล้วเลื่อนทั้งเวลาเตรียมและเวลางานพร้อมกัน; เมนูแยกรายวันไม่หายเมื่อลดเหลือ 1 วัน; ตอบกลับที่ไม่ใช่ JSON ไม่ขึ้น "ตรวจสอบอินเทอร์เน็ต" แล้ว
- `lib/telegram-service.ts`: ตัดอุปกรณ์ 600 / หมายเหตุ 400 ตัว ให้ข้อความ pending ไม่เกิน 4096
- body `null`/JSON เสีย → 400 (status-lookup, meeting-type, Telegram PUT/PATCH); `isRoomId` ไม่รับ key ของ prototype; ค่าอาหารสำรองหลายวัน × days; ปฏิทินล้างรายการเมื่อโหลดเดือนใหม่ไม่สำเร็จ; หัวตารางอาหาร admin หลายวันเป็น "ยอดรวมต่อวัน"
- tests: `tests/phase25-review-fixes.test.ts` (277 tests ผ่าน)
- 4 ข้อที่ติด Material Approval Gate แก้แล้วใน `3250258` (หัวข้อด้านบน)
- **ทราบแล้วไม่แก้**: migration 0008 ล้มบน DB ที่มีข้อมูล (FK) — prod ผ่านไปแล้วตอนว่าง; rollback 0016 ล้มด้วย FK; stats นับกลุ่มหลายวันข้ามเดือนซ้ำ; top_project นับแถวรายวัน; ลิงก์ inline < 44px บางจุด


### แก้บั๊กจาก code review ทั้งระบบ (`57d1cdb`; deploy `801f0599-e1f3-44c1-bf21-19a33cf5e34f`; ไม่มี migration)

- `app/api/availability/route.ts`: ดึงช่วงไม่ว่างทั้งวันที่จองได้ 06:00–19:00 (เดิม 08:30–16:30 ทำให้ฟอร์มไม่เห็นการจองช่วงเช้า/เย็น และแนะนำห้องที่ไม่ว่าง) — `suggestSlots` ยังเสนอเฉพาะ 08:30–16:30
- `lib/booking-service.ts`: ปฏิเสธเวลาเข้าจัดเตรียมที่ผ่านไปแล้ว (ผ่อน 5 นาทีเหมือน `starts_at`) เดิมเช็คแค่วัน
- `AdminNotificationBell.tsx`: ปิดเสียงแล้วตัว poll 30 วินาทียังเล่นเสียง (closure เก่า) → อ่านจาก ref
- API ผู้ดูแล (status, settings, users POST/PATCH, reset-password): JSON เสีย/ชนิดผิดตอบ 400 แทน 500
- หน้า `/report` แสดงชื่อ/เบอร์ผู้ประสานงาน: ผู้ใช้ยืนยันว่าตั้งใจ ไม่แก้
- tests: `9.7`, `14.4e` (273 tests ผ่าน)

### ติดตั้ง ESLint (`8f1a2b2`; deploy `9d68e236-7170-4957-86a1-910e605c8e3a`; ไม่มี migration)

- เพิ่ม `eslint@9`, `eslint-config-next@15.5.29`, `@eslint/eslintrc` และ `eslint.config.mjs` (flat config: `next/core-web-vitals` + `next/typescript`) — `npm run lint` ใช้ได้แล้ว และ `next build` รัน lint ด้วย
- ปิดกฎสไตล์ `no-explicit-any` (252 จุดเดิม), `import/no-anonymous-default-export`, `no-require-imports` ในไฟล์ `.js`; `no-unused-vars` เป็น warning → ผล 0 errors, 38 warnings
- Warning ที่ควรดูต่อ: `react-hooks/exhaustive-deps` 4 จุด (`app/admin/page.tsx:232`, `:297`, `app/components/AdminNotificationBell.tsx:125`, `app/components/PublicCalendar.tsx:100`) — เป็น pattern โหลดครั้งแรกตอน mount ยังไม่ได้แก้
- Error ใหม่จาก lint จะทำให้ `npm run build:worker`/deploy ล้ม — แก้โค้ดก่อน หรือปรับกฎใน `eslint.config.mjs`

### ปรับข้อความอธิบายใต้ช่องลิงก์ประชุมออนไลน์ (`fc104c9` → `dc33b6b`; deploy `26a8fdb5-f4d1-4100-8346-6d8aa49af404`; ไม่มี migration)

- `app/book/page.tsx`: ข้อความเดิม "ลิงก์จะแจ้งให้เจ้าหน้าที่ทราบ" กำกวม → "หากมีประชุมออนไลน์ (ทั้งแบบออนไลน์ล้วนและแบบผสม) กรุณาเลือกแพลตฟอร์มและวางลิงก์เพื่อส่งให้เจ้าหน้าที่ หากยังไม่มีให้เลือก "ไม่มี" ก่อน"
- แก้แค่ข้อความ ไม่เปลี่ยน validation (ยังบังคับกรอกลิงก์เมื่อเลือกแพลตฟอร์ม)

### บังคับกรอกลิงก์เมื่อเลือกแพลตฟอร์มประชุมออนไลน์ (`4264d03`; deploy `d4cf67ef-35ba-4fde-b3cd-b3ef37939a15`; ไม่มี migration)

- เลือก "ไม่มี" → ผ่านได้เลย; เลือก Zoom/Teams/Meet/อื่นๆ → ต้องกรอกลิงก์ `https://` ถึงกด "ถัดไป" ได้ (`validateStep` ใน `app/book/page.tsx`)
- server (`lib/booking-service.ts`, ส่วนตรวจ `online_meeting`) ปฏิเสธการจองใหม่ที่มี platform แต่ไม่มี url: "กรุณากรอกลิงก์ประชุมออนไลน์ (หรือเลือก "ไม่มี")"
- การจองเก่าที่มี platform แต่ไม่มีลิงก์ยังอ่าน/แสดงได้ (แอดมิน/CSV แสดงชื่อแพลตฟอร์ม, ไม่ส่งเข้ากลุ่ม LINE/Telegram)

### ย้ายช่องประชุมออนไลน์ + ไม่แจ้งในกลุ่มถ้าไม่มีลิงก์ (`4963ae0`; deploy `ee8b6e7b-6314-452e-89ba-c9bf35d97d83`; ไม่มี migration)

- หน้า 1: ช่อง "ลิงก์ประชุมออนไลน์ (ถ้ามี)" ย้ายมาเป็นแถวเต็มความกว้างใต้แถว LINE ID / อีเมล (ก่อน "ประเภทหน่วยงานผู้ขอใช้สถานที่")
- `notificationExtras` (`lib/booking-extras.ts`): ใส่แถว "ประชุมออนไลน์" ใน LINE/Telegram เฉพาะเมื่อมี URL https ที่ใช้ได้; เลือกแพลตฟอร์มแต่ไม่ใส่ลิงก์ → ไม่แจ้งในกลุ่ม (หน้าแอดมินและ CSV ยังแสดงชื่อแพลตฟอร์ม)
- test ใหม่ใน `tests/online-meeting.test.ts` (รวม 271 tests ผ่าน)

### ช่องลิงก์ประชุมออนไลน์ (ถ้ามี) ในหน้า 1 (`0cf9d14`; deploy `8cf48e89-4db2-4547-85aa-2021a75e3827`; ไม่มี migration)

- หน้า 1 ใต้ "เวลาเข้าจัดเตรียม/ซ้อม": dropdown ไม่มี / Zoom / MS Teams / Google Meet / อื่นๆ (โปรดระบุ → ช่องชื่อแพลตฟอร์ม) และช่อง URL (ไม่บังคับ, ต้องเป็น `https://`)
- เก็บใน `bookings.extra_details.online_meeting` = `{ platform, platform_other?, url? }` — server เก็บเฉพาะ key ที่รู้จัก (`extraColumnValues`), ตรวจ enum/ชื่อ ≤100/URL https ≤500 ใน `lib/booking-service.ts`; helper `isValidMeetingUrl` ใน `lib/types.ts`
- แสดงผลผ่าน `formatOnlineMeeting` / `onlineMeetingUrl` (`lib/booking-extras.ts`): แจ้งเตือน LINE + Telegram เข้ากลุ่มแอดมิน (แถว "ประชุมออนไลน์" ใน `notificationExtras`), สรุปหน้า 5, รายละเอียดการจองในหน้าแอดมิน (เป็นลิงก์ เฉพาะ https), CSV คอลัมน์ท้าย "ประชุมออนไลน์"; ไม่แสดงในหน้าเช็กสถานะสาธารณะ
- tests: `tests/online-meeting.test.ts` (7 tests); ยังไม่มี test เฉพาะการจองหลายวันพร้อมลิงก์ (ใช้ path `extraColumnValues` เดียวกัน)

## งานก่อนหน้า (วันที่ 4 ธันวาคม 2569)

### ตรวจ input ของ login/สร้างผู้ใช้ และเวลาตอบ login เท่ากัน (`9cdc474`; deploy `b5478701-7c42-4282-80f5-cb881a67248a`; ไม่มี migration)

- **`app/api/admin/login/route.ts`**: `username`/`password` ไม่ใช่ string หรือ JSON ผิดรูป → 400 (เดิม 500); จำกัดความยาว 100/200; ชื่อผู้ใช้ที่ไม่มีจริงตรวจกับ bcrypt hash หลอก (`DUMMY_HASH`) เวลาตอบจึงไม่บอกว่าชื่อไหนมีอยู่
- **`app/api/admin/users/route.ts`**: `username`/`displayName`/`password` ไม่ใช่ string → 400; รหัสผ่าน 8 – 200 ตัวอักษร
- **เทสต์**: `tests/phase24-auth-input.test.ts` (3 เทสต์)
- **ตรวจ**: `npm test` (**33 ไฟล์ / 263 เทสต์ผ่าน**), `npm run typecheck`, `npm run build:worker`, `npm run deploy` ผ่าน; production: login ด้วย `username: 123` → 400
- **ตัดสินใจไว้**: ปฏิทินสาธารณะยังแสดงรหัสจอง และค้นหาสถานะยังใช้เลข 4 ตัวท้าย (ผู้ใช้เลือกไม่แก้ — ผู้จองต้องใช้ปฏิทินหารหัสที่ลืม)

### ปิดจุดเล็กที่เหลือจาก review (`cb4810f`; deploy `a5735a98-545c-4cae-b238-79139f0fad33`; ไม่มี migration)

- **`lib/booking-service.ts`**: จำนวนอาหารพิเศษ (ฮาลาล/มังสวิรัติ/เจ) จำกัด 0 – 2,000 เท่ากับจำนวนรายการอาหาร
- **`app/api/bookings/status-lookup/route.ts`**: 429 บอกจำนวนนาทีที่ต้องรอ + ให้ติดต่อเจ้าหน้าที่ — **คงเพดานต่อรหัส (30 ครั้ง/15 นาที) ไว้โดยตั้งใจ**: ถ้าให้เลขท้ายที่ถูกผ่านเพดานได้ ผู้โจมตีหลาย IP จะเดาต่อได้เรื่อยๆ (10,000 แบบ)
- **`lib/admin-session.ts`**: ไม่มี D1 binding → throw ข้อความชัดเจน แทน null dereference
- **เทสต์**: 22.9–22.10 ใน `tests/phase22-review-fixes.test.ts`
- **ตรวจ**: `npm test` (**32 ไฟล์ / 260 เทสต์ผ่าน**), `npm run typecheck`, `npm run build:worker`, `npm run deploy` ผ่าน

### จองหลายวันไม่เกินเพดาน D1 Free 50 query/request (`a75803b`; deploy `3b1a40b1-7255-4401-9f1e-3a1842b996d4`; ไม่มี migration)

- **ปัญหา (วัดจริง)**: จอง 5 วัน เมนูต่างกันวันละ 4 รายการ + แจ้ง LINE/Telegram ใช้ **67 statement** (นับทุก statement ใน batch) เกิน 50
- **`lib/booking-service.ts`**: `insertItemsIf` insert `booking_items` แบบหลายแถวต่อ statement (13 แถว x 7 คอลัมน์ ไม่เกิน 100 bound parameters ของ D1); `findBusy` เช็กทุกวันใน query เดียว
- **`lib/line-service.ts`**: `attachGroupMenus` โหลดวัน+รายการอาหารด้วย LEFT JOIN เดียว (เดิม 1 + จำนวนวัน) — ใช้ทั้ง route, LINE, Telegram
- **ผล**: path เดียวกันเหลือ **30 statement**; เทสต์กันถอย `tests/phase23-query-budget.test.ts`
- **ตรวจ**: `npm test` (**32 ไฟล์ / 258 เทสต์ผ่าน**), `npm run typecheck`, `npm run build:worker`, `npm run deploy` ผ่าน; D1 production รับ syntax `SELECT * FROM (VALUES ...)` และ `i.rowid` (read-only, `rows_written: 0`)

### แก้บั๊กที่ค้างจาก code review: รหัสจองชนกัน, input ผิดชนิดคืน 400 (`45206b5`; deploy `fa99c63d-6b45-474b-850a-fca0138bb2aa`; ไม่มี migration)

- **`lib/booking-service.ts`**: `generateBookingCode` ใช้ `crypto.getRandomValues`; `withFreshBookingCode` สุ่มรหัสใหม่และเขียนซ้ำ (สูงสุด 5 ครั้ง) เมื่อชน `UNIQUE(booking_code)` ทั้งจองวันเดียวและหลายวัน (batch เป็น transaction จึงไม่มีข้อมูลค้าง); ไม่มี `room_id` → 400
- **`app/api/bookings/[id]/status/route.ts`**: ตรวจชนิด `from_status` / `to_status` / `reason` → 400
- **`app/api/bookings/route.ts`**: JSON ผิดรูปแบบ → 400 (เดิม 500)
- **`app/api/bookings/status-lookup/route.ts`**: ใช้ `clientIdOf` ร่วมกับ `lib/rate-limit.ts`
- **เทสต์**: เพิ่ม 22.6–22.8 ใน `tests/phase22-review-fixes.test.ts` (22.6 ยืนยันแล้วว่าล้มเมื่อปิด retry)
- **ตรวจ**: `npm test` (**31 ไฟล์ / 257 เทสต์ผ่าน**), `npm run typecheck`, `npm run build:worker`, `npm run deploy` ผ่าน; production: JSON ผิดรูป → 400, ไม่มี `room_id` → 400, status-lookup → 404 ปกติ
- รายการ "ค้างไว้" ของงานก่อนหน้าปิดครบแล้ว

### แก้บั๊กจาก code review: catalog lookup, ตรวจชนิด payload, guard การเปลี่ยนประเภทงาน (`13606bf`; deploy `a2232a30-62bf-4e81-8990-311acfb95c8a`; ไม่มี migration)

- **`lib/booking-service.ts`**:
  - ค้น `FOOD_CATALOG` / `ROOM_FEE_CATALOG` ด้วย own-key (`Object.hasOwn`) — รหัสอย่าง `constructor` ไม่ผ่าน validation อีก (เดิมทำให้ยอด NaN หรือ 500)
  - ตรวจ `meeting_type` ด้วย whitelist, ตรวจชนิดฟิลด์ `invoice` และ `extra_details` (คืน 400 แทน 500) และบันทึก `extra_details` เฉพาะฟิลด์ที่รู้จัก (`diet.*`, `snack_times.*`)
  - `updateBookingMeetingType`: UPDATE มีเงื่อนไข `meeting_type = <ค่าเดิม>` ตรงกับ guard ของ history — แอดมินเปลี่ยนพร้อมกันจะไม่เกิดการเปลี่ยนที่ไม่มีประวัติ
- **เทสต์**: `tests/phase22-review-fixes.test.ts` (5 เทสต์)
- **ตรวจ**: `npm test` (**31 ไฟล์ / 254 เทสต์ผ่าน**), `npm run typecheck`, `npm run build:worker`, `npm run deploy` ผ่าน; production: `POST /api/bookings` ที่ `meeting_type: "constructor"` → `400 ประเภทงานไม่ถูกต้อง`
- **ค้างไว้ (จาก review เดียวกัน)**: `booking_code` สุ่มชนกันได้ → 500 (ไม่มี retry); `reason` ใน `/api/bookings/[id]/status` ไม่ตรวจชนิด; JSON ผิดรูปที่ `/api/bookings` → 500; payload ไม่มี `room_id` → 500

## งานก่อนหน้า (วันที่ 3 ธันวาคม 2569)

### เปลี่ยนภาพห้องประชุมขนาดกลาง (`public/images/room-floor2.jpg`) แทนที่ภาพเดิม (`d9796af`; deploy `813780cc-c4a8-4d5b-a93d-5a86913b5e0f`; ไม่มี migration)

- **รูปภาพห้องประชุมชั้น 2 (`public/images/room-floor2.jpg`)**:
  - แทนที่ไฟล์ภาพ `public/images/room-floor2.jpg` ด้วยภาพเวอร์ชันปรับปรุงใหม่ขนาด `1024x576` (JPEG, `283,719` bytes) โดยคงชื่อไฟล์และ path เดิมใน `app/page.tsx` และไม่แก้ไขต้นฉบับ `Pic/ชั้น 2.png`
- **ตรวจ**: `npm test` (**30 ไฟล์ / 249 เทสต์ผ่านทั้งหมด**), `npm run typecheck`, `npm run build:worker` และ `npm run deploy` ผ่านครบทั้งหมด

### ปรับความจุห้อง 2205 เป็น 40 ที่นั่ง แยกรูปภาพ 3 ห้อง และเปลี่ยนชื่อ `floor2` เป็นห้องประชุมชั้น 2 (`b94c3b4`; deploy `6baf98bc-eb44-4b12-b4a1-929916c9640e`; มี migration `0017_update_room_2205_and_floor2.sql`)

- **Database & Shared Room Config (`migrations/0017_update_room_2205_and_floor2.sql`, `lib/types.ts`, `lib/line-service.ts`)**:
  - อัปเดต `rooms.capacity_max = 40` สำหรับ `room2205` และเปลี่ยนชื่อ `floor2` เป็น `'ห้องประชุมชั้น 2'` ทั้งใน D1 (รัน migration บน remote `meeting_db` แล้ว; มี rollback ที่ `migrations/rollback/0017_rollback_update_room_2205_and_floor2.sql`) และ `ROOM_CATALOG` / `ROOM_NAMES`
  - ปรับความจุแยกตามผังโต๊ะของ `room2205` (`theater: 40, classroom: 30, cluster: 24, ushape: 20, boardroom: 20`) และปรับค่าบำรุงห้อง `ROOM_FEE_CATALOG.room2205.wedding` เป็น `8,000` บาท (มัดจำ `4,000` บาท)
- **รูปภาพและ UI หน้าเว็บ (`public/images/room-floor7.jpg`, `room-floor2.jpg`, `room-2205.jpg`, `app/page.tsx`, `app/admin/page.tsx`, `app/components/PublicCalendar.tsx`, `app/components/Footer.tsx`, `app/layout.tsx`)**:
  - แยกรูปห้องทั้ง 3 ห้องออกจากไฟล์เดิม และปรับกรอบภาพหน้าแรกเป็น `aspect-[16/9] bg-[#f8f8fc]` ใช้ `object-contain object-center` ตัด gradient ด้านล่างออก และวางแถบปุ่มเลือกห้องไว้ใต้ภาพบนทุกขนาดหน้าจอเพื่อไม่ให้บังข้อความในภาพ
  - เปลี่ยนคำว่า `หอประชุมชั้น 2` เป็น `ห้องประชุมชั้น 2` ครอบคลุมหน้าแรก, ปฏิทิน, แอดมิน, ฟุตเตอร์, metadata และ E2E test (`tests/e2e/smoke.spec.ts`)
- **ตรวจ**: `npm run d1:migrate:local`, `npm test` (**30 ไฟล์ / 249 เทสต์ผ่านทั้งหมด**), `npm run typecheck`, `npm run build:worker`, `npm run d1:migrate:remote` และ `npm run deploy` ผ่านครบทั้งหมด

## 🆕 งานล่าสุด (วันที่ 2 ธันวาคม 2569)

### จัดกลุ่มปุ่มประเภทหน่วยงานคู่กับส่วนห้องประชุมและเพิ่ม Radio Indicator (`6600581`; deploy `19ff6397-e175-4d1e-9b21-99df1cced412`; ไม่มี migration)

- **การปรับเลย์เอาต์หน้า 1 (`app/book/page.tsx`)**:
  - คั่นเส้นแบ่งกลุ่มข้อมูลติดต่อด้านบน (ชื่อหน่วยงาน, ผู้ประสานงาน, เบอร์โทร, LINE ID, อีเมล) กับกลุ่ม **ประเภทหน่วยงานผู้ขอใช้สถานที่ + ลักษณะการประชุม + ห้องประชุม + อัตราค่าบริการ + ใบเสร็จ** ด้านล่าง เพื่อให้อยู่ในระยะสายตาเดียวกันเวลากดสลับ
  - เพิ่มวงกลม Radio indicator (`●/○`) บนการ์ด `หน่วยงานภายนอก / บุคคลทั่วไป` และ `หน่วยงานภายใน ม.สวนดุสิต` พร้อมเน้นข้อความ "เฉพาะบุคลากรที่มีอีเมล @dusit.ac.th"
  - คงช่อง `ลักษณะการประชุม` เป็น select แบบ disabled (`ประชุมภายในองค์กร (ยกเว้นค่าห้อง)`) เมื่อเลือกภายใน เพื่อไม่ให้ช่อง `ห้องประชุม` ยืดกระตุกข้ามคอลัมน์ และแสดงคำเตือนสีเหลืองให้กรอก `@dusit.ac.th` ด้านบนหากยังไม่ได้กรอกหรือโดเมนไม่ตรง
- **ตรวจ**: `npm test` **30 ไฟล์ / 249 เทสต์ผ่านทั้งหมด**, `npm run typecheck`, `npm run build:worker` และ `npm run deploy` ผ่านครบทั้งหมด

### แยกประเภทหน่วยงานและบังคับอีเมล `@dusit.ac.th` / `*.dusit.ac.th` สำหรับหน่วยงานภายใน (`f6f5e1f`; deploy `4e5384a0-62b7-492b-ba24-a24295cf9876`; ไม่มี migration)

- **Validation ฝั่งกลาง (`lib/types.ts`, `lib/booking-service.ts`)**:
  - เพิ่ม helper `isSduEmail(email)` ตรวจรูปแบบอีเมลและบังคับโดเมนเป็น `dusit.ac.th` หรือ subdomain ภายใต้ `.dusit.ac.th` (กันโดเมนปลอมอย่าง `@notdusit.ac.th` / `@gmail.com`)
  - ปรับ `validateOrgAndExtraFields` ให้ปฏิเสธ (`ValidationError` / HTTP 400) หาก `meeting_type === 'internal'` แต่ไม่ได้กรอกอีเมลหรือไม่ใช่อีเมลของ ม.สวนดุสิต
- **หน้าแบบฟอร์มจอง (`app/book/page.tsx`)**:
  - แยกปุ่มเลือก **"ประเภทหน่วยงานผู้ขอใช้สถานที่"** (`หน่วยงานภายนอก / บุคคลทั่วไป` เป็นค่าเริ่มต้น vs `หน่วยงานภายใน ม.สวนดุสิต`) ออกจาก dropdown `ลักษณะการประชุม` (แสดงเฉพาะ `อบรมสัมมนาทั่วไป` และ `จัดเลี้ยงและงานแต่งงาน` เมื่อเลือกภายนอก)
  - เมื่อเลือก `หน่วยงานภายใน ม.สวนดุสิต`: ตั้ง `meeting_type = 'internal'`, ปรับช่องอีเมลเป็นบังคับกรอก (`*`) พร้อมคำแนะนำและตรวจ `isSduEmail` ใน `validateStep(1)`, ปรับ placeholder ชื่อหน่วยงาน และคงคำเตือนสีเหลืองเรื่องการตรวจสอบโดยเจ้าหน้าที่
- **ตรวจ**: `npm test` **30 ไฟล์ / 249 เทสต์ผ่านทั้งหมด** (อัปเดต fixture `internal` ใน `tests/phase1-security-and-atomic.test.ts`, `tests/phase15-terms-and-meeting-type.test.ts` และเพิ่มเคส `14.1`, `14.10` ใน `tests/phase14-external-org-fields.test.ts`), `npm run typecheck`, `npm run build:worker` และ `npm run deploy` ผ่านครบทั้งหมด

### ปรับตัวกรองปฏิทินหน้าแรกเป็น Native Select บนมือถือ (`27304c2`; deploy `22a62865-6af8-4638-9543-59109a937a77`; ไม่มี migration)

- **การแก้ไข (`app/components/PublicCalendar.tsx`)**:
  - ดึงชุดตัวเลือกกลาง `ROOM_FILTER_OPTIONS` และ `STATUS_FILTER_OPTIONS` เพื่อใช้ร่วมกันโดยไม่ซ้ำซ้อนและคง logic/ค่า/ป้ายภาษาไทยเดิมทั้งหมด
  - มือถือ (`< 640px`, `sm:hidden`): แสดง native `<select>` 2 ช่องเรียงเป็นระเบียบ (กรองตามห้อง และ สถานะ) พร้อม `<label htmlFor>` จาก `useId()`, `min-h-[44px]`, `border-[#e4e2ea]`, `rounded-xl`, `bg-white`, `focus:ring-[#582c83]`
  - แท็บเล็ต/เดสก์ท็อป (`>= 640px`, `hidden sm:flex`): คงปุ่ม filter chips ทั้งห้องและสถานะไว้เหมือนเดิม
- **ตรวจ**: `npm test` **30 ไฟล์ / 248 เทสต์ผ่านทั้งหมด**, `npm run typecheck`, `npm run build:worker` ผ่านครบ; Playwright ตรวจบน local (`320px`, `375px`, `640px`, `1280px`) — select สูง `44px`, `overflow = false`, การสลับที่ breakpoint `640px` และ filter API query ทำงานถูกต้อง

### ย้ายแถบปุ่มเลือก 3 ห้องหน้าแรกไว้ใต้แบนเนอร์บนมือถือ (`c3bfb03`; deploy `95162fff-50e3-4f59-bb4f-15ff4c0a1ca8`; ไม่มี migration)

- **ผลตรวจจากการทำ `/grill-me` + Playwright (`app/page.tsx`)**:
  - ยืนยันตัวเลขความจุผังโต๊ะทั้ง 3 ห้องตรงตามจริงแล้ว (2205: 120/80/60/30/30, ชั้น 2: 250/150/80/50/40, ชั้น 7: 450/250/150/80/50) และหน้า `/book` ขั้น 2 ผ่านการตรวจ Playwright จริงทั้งคอม (1280px) และมือถือ (375px, 320px) โดยไม่มี overflow
  - พบจุดซ้อนทับบนหน้าแรก `/` ในจอมือถือ (375px/320px): แถบปุ่มเลือก 3 ห้องซ้อนเป็น 3 แถวสูง 154px บนรูปแบนเนอร์ 220px จนบังรูปห้องและชน badge ด้านบน
- **การแก้ไข (`app/page.tsx`)**:
  - ปรับคอนเทนเนอร์รูปห้องเป็น `aspect-[16/9] sm:aspect-[16/7]` และย้ายแถบปุ่มเลือก 3 ห้องให้อยู่ใต้รูปบนมือถือ (`< sm`, ใช้ `grow shrink-0 sm:grow-0` เพื่อให้แต่ละปุ่มตัดบรรทัดเต็มความกว้างโดยไม่ซ้อนทับกัน) ส่วนคอม (`sm+`) ยังลอยล่างรูปเหมือนเดิม
- **ตรวจ**: `npm test` **30 ไฟล์ / 248 เทสต์ผ่านทั้งหมด**, `npm run typecheck`, `npm run build:worker` ผ่านครบ; Playwright ตรวจบน Live Production (`1280px`, `375px`, `320px`) ทั้ง `/` และ `/book` ขั้น 2 — `overflow = false`, `overlaps = false`, `console/page errors = 0`

### เพิ่มห้องประชุม 2205 และความจุแยกตามรูปแบบการจัดโต๊ะ (`47568a1`; deploy `5c1da81a-2fe1-4a93-9223-b4c9a2043226`; มี migration `0016_add_room_2205.sql`)

- **Database & Shared Room Catalog (`migrations/0016_add_room_2205.sql`, `lib/types.ts`, `lib/line-service.ts`)**:
  - เพิ่มห้อง `room2205` ("ห้องประชุม 2205", ความจุสูงสุด 120 คน) ใน D1 (รัน migration บน remote `meeting_db` แล้ว; มี rollback ที่ `migrations/rollback/0016_rollback_add_room_2205.sql`) และเพิ่มชื่อห้องใน `ROOM_NAMES` (`ห้องประชุม 2205 (อาคาร 2)`)
  - เพิ่ม `RoomId`, `RoomInfo`, `ROOM_CATALOG`, `ROOM_LIST`, `isRoomId`, `getRoomName`, `getRoomShortLabel`, `getRoomCapacity`, `getLayoutCapacity` ใน `lib/types.ts` พร้อมค่าบำรุงห้อง `ROOM_FEE_CATALOG.room2205` (อบรมสัมมนา/กลุ่มย่อย 8,000 บาท มัดจำ 4,000 บาท; จัดเลี้ยง/งานแต่ง 10,000 บาท มัดจำ 5,000 บาท; ประชุมภายใน 0 บาท)
- **Booking Wizard & Per-Layout Capacities (`app/book/page.tsx`, `app/book/success/page.tsx`)**:
  - ดึงรายการห้อง ความจุ และชื่อห้องจาก `ROOM_LIST` / helper กลาง รองรับ `?room=room2205` และแนะนำห้องสำรองเมื่อเวลาชนโดยเรียงตามความจุที่รองรับได้
  - แสดงความจุสูงสุดของแต่ละผังโต๊ะ (`Theater/Classroom/Cluster/U-Shape/Boardroom`) และแสดงคำเตือนสีเหลืองแบบไม่บล็อก (soft non-blocking warning) เมื่อจำนวนผู้เข้าร่วมเกินความจุผังที่เลือก
- **Homepage & Supporting UI (`app/page.tsx`, `app/components/PublicCalendar.tsx`, `app/admin/page.tsx`, `app/status/page.tsx`, `app/components/Footer.tsx`, `app/components/MonthlyReportSheet.tsx`)**:
  - เพิ่มแท็บ/ตัวกรอง/ข้อมูลห้องประชุม 2205 (พร้อมรูป `/images/meeting-room.jpg` และการตัดบรรทัด `flex-wrap` บนมือถือ), เพิ่ม `Boardroom (40)` ให้หอประชุมชั้น 2, แสดงชื่อห้องและสรุปห้องในรายงานรายเดือนแบบไดนามิกจาก `report.rooms`
- **ตรวจ**: `npm test` **30 ไฟล์ / 248 เทสต์ผ่านทั้งหมด** (อัปเดต `tests/sqlite-d1-adapter.ts` และ `tests/phase1-security-and-atomic.test.ts`), `npm run typecheck`, `npm run build:worker` ผ่านครบทั้งหมด

### ย้ายช่องระบุจำนวนบัญชี/รหัส Wi-Fi มาแสดงแทรกใต้แถว Wi-Fi แบบเต็มความกว้างใน `/book` (`74733e4`; deploy `2da1f6e1-2803-4e22-a48d-4b04a27aea99`; ไม่มี migration)

- **Layout & Responsive Ordering (`app/book/page.tsx`)**: ย้ายกล่องกรอกจำนวนบัญชี/รหัส Wi-Fi จากด้านล่างของกริดอุปกรณ์ทั้งหมดเข้ามาอยู่ใน `<React.Fragment>` ของรายการ `wifi` โดยตรง
  - **Desktop (`sm:grid-cols-2`)**: `wifi` (index 4) จับคู่กับ `podium` (index 5) ในแถวที่ 3 (`order: 0`), กล่องกรอก Wi-Fi ใช้ `sm:col-span-2 sm:order-1` กางเต็ม 2 คอลัมน์ใต้แถวที่ 3 ทันทีโดยไม่เกิดช่องว่าง และรายการ index 6–9 ใช้ `sm:order-2` ไหลลงด้านล่างอย่างเป็นระเบียบ
  - **Mobile (`< sm`, 1 คอลัมน์)**: ไม่มี `order` จึงเรียงตาม DOM ให้กล่องกรอกอยู่ใต้การ์ด `wifi` ทันที และลำดับ Tab ไหลจาก checkbox เข้าช่อง `#wifi-account-count` ตามธรรมชาติ
- **Visual & A11y Polish**: เพิ่มแถบซ้าย `border-l-4 border-l-[#582c83]` เชื่อมสายตากับการ์ด Wi-Fi ที่เลือก และปรับปุ่มกดลัดเป็น `w-full sm:w-auto` (`min-h-[44px]`, ไม่มี horizontal overflow บนจอ 375px); พฤติกรรม validation, เคลียร์ค่าเมื่อเอาติ๊กออก, ปุ่มกดลัด และ soft warning คงเดิมทั้งหมด
- **ตรวจ**: `npm test` **247/247**, `npm run typecheck`, `npm run build:worker` ผ่านครบทั้งหมด

### เพิ่มช่องระบุจำนวนบัญชี/รหัส Wi-Fi แบบ Progressive Disclosure ใน `/book` (`e468ed5`; deploy `5032d077-ff9b-472f-a83c-fedd0eff7095`; ไม่มี migration)

- **สเปกจาก grill-me**: ฝั่ง IT ออกรหัส Guest Wi-Fi รายบุคคลและยอดขอมักต่างจากจำนวนผู้เข้าร่วม+เจ้าหน้าที่ จึงเพิ่มช่องกรอกแยกเฉพาะเมื่อติ๊กเลือก `Wi-Fi อินเทอร์เน็ต` (ซ่อนและเคลียร์ค่า `equipment_quantities.wifi` ทันทีเมื่อเอาติ๊กออก)
- **UI & Validation (`app/book/page.tsx`)**:
  - ช่องตัวเลขตรง (`#wifi-account-count`, `min=1`, ปล่อยว่าง + บังคับกรอกใน `validateStep(2)` อย่างน้อย 1 บัญชี) พร้อมข้อความช่วย `ระบุเฉพาะผู้ที่ไม่มีบัญชี Wi-Fi มหาวิทยาลัย (เช่น แขกภายนอก/วิทยากร)`
  - ปุ่มกดลัด 1 คลิก (`min-h-[44px]`): `ใช้เท่าจำนวนคนทั้งหมด (N คน)` คำนวณสดจาก `attendees_count + staff_count`
  - คำเตือนสีเหลือง (soft warning, ไม่บล็อกการส่ง) เมื่อขอเกินจำนวนผู้เข้าร่วมและเจ้าหน้าที่รวม เพื่อรองรับกรณี 1 คนใช้หลายอุปกรณ์
- **Formatting & Downstream (`lib/booking-store.ts`)**: เพิ่ม `unit?: string` บน `EquipmentOption` (ตั้ง `wifi` เป็น `unit: "บัญชี"`) และอัปเดต `formatEquipmentItems` ให้แสดง `Wi-Fi (X บัญชี)` เมื่อมีจำนวน `>= 1` (หากไม่มีจำนวนยังคงเป็น `Wi-Fi` เพื่อรองรับข้อมูลเดิม)
- **ตรวจ**: `npm test` **247/247** (เพิ่ม assertion `formatEquipmentItems(['wifi'], { wifi: 15 })` และ `{ wifi: 0 }` ใน `tests/phase2-form-and-api.test.ts`), `npm run typecheck`, `npm run build:worker` ผ่านครบทั้งหมด

## 📋 ประวัติงานก่อนหน้า (วันที่ 29 พฤศจิกายน 2569)

### ตรวจแสดงผลมือถือ+คอมครบ prod + แก้ hit area ลิงก์ /status (`514419d`; deploy `7939d859-7af6-4c4c-a8ac-9eb6d7ecdb54`; ไม่มี migration)

- Audit playwright-cli บน prod: 7 หน้า public+admin (`/`, `/book`, `/stats`, `/report`, `/status`, `/admin`, `/admin/login`) × 7 ความกว้าง (320/360/375/430/768/1280/1920) — **horizontal overflow = 0 ทุกจุด** (html+body), console error/warning = 0 ทุกหน้า, ภาพจริง 10 ใบถูกต้อง (เก็บไว้ `.playwright-audit/` untracked)
- จุดเดียวต่ำกว่าเกณฑ์ 44px: ลิงก์ "กลับหน้าหลัก" ในย่อหน้าช่วยเหลือของ `/status` (app/status/page.tsx:221) สูง 18px — แก้ด้วย pseudo-element hit-area idiom เดียวกับ 554300d (`before:-inset-3.5`) effective 46px ไม่ขยับ layout
- ช่องว่างเดิม "admin ไม่เคยถูกตรวจบนจอเล็ก" ปิดแล้ว: รัน local worker (preview + e2e-admin seed) สแกน `/admin` + `/admin/login` ที่ 320/375 — overflow 0, console 0, touch ผ่าน (toggle 28px มี pseudo `-inset-2.5` คลุมเป็น 48px แล้ว); ผู้ใช้เลือกขอบเขตผ่าน grill-me (แก้ลิงก์ + ตรวจ admin mobile)
- ตรวจ: test **247/247**, typecheck, build:worker ผ่าน; ยืนยัน fix บน prod จริงด้วย elementFromPoint (คลิก y+13px เจอลิงก์); rollback `wrangler rollback 30fc47a4` ไม่ต้องรัน SQL

### CSV export เพิ่มคอลัมน์เวลาเข้าจัดเตรียม (`d9bc758`; deploy `30fc47a4-b9b8-4e6d-a004-f4993bf95895`; ไม่มี migration)

- ตัดสินใจจาก grill-me (ต่อท้ายงานคอลัมน์ใบกำกับภาษี): CSV = เอกสารประสานงานนอกจอ เหมือนที่ "เวลาเสิร์ฟอาหารว่าง" เคยถูกเพิ่ม จึงเพิ่ม **"เข้าจัดเตรียม"** คอลัมน์เดียวแทรกหลัง "เวลา" — ใช้ `formatSetupTime()` เดิมจาก lib/booking-extras (เตรียมต่างวันกับวันจัดงาน = โชว์วันที่+เวลา, ไม่ได้ระบุ = เซลล์ว่าง กฎ มีค่า→โชว์); ไม่แก้อีก 2 ข้อที่ grill พิจารณา: จองหลายวันมีเวลาเตรียมเฉพาะวันแรก (by design) และป้ายฟอร์ม/หน้าโชว์ใช้คำ "เข้าจัดเตรียม/ซ้อม" สอดคล้องกันอยู่แล้ว (ข้อ "ป้ายไม่ตรง" แรกเริ่มเป็นการอ่านภาพผิด ถอน)
- ตรวจ: test **247/247** (เพิ่มเคส setup-time alignment + เซลล์ว่างใน booking-csv.test.ts; แก้ assertion 18.7 ใน phase18 ให้รองรับคอลัมน์ใหม่), typecheck, build:worker ผ่าน; rollback `wrangler rollback e45249fd` ไม่ต้องรัน SQL

### CSV export เพิ่มคอลัมน์ใบกำกับภาษีสำหรับทีมบัญชี (`11572db`; deploy `e45249fd-9670-43bf-834c-debcc3688ad5`; ไม่มี migration)

- ตัดสินใจจาก grill-me: **เพิ่มใบกำกับภาษี** (มี consumer ชัด = ทีมบัญชี, ผู้ดาวน์โหลดเห็นข้อมูลเดียวกันใน modal อยู่แล้ว ความเสี่ยง PII ไม่เพิ่ม) แต่**ไม่เพิ่มคอลัมน์อาหารแพ้** (ทีมจัดเลี้ยงดาวน์โหลด CSV ไม่ได้ตามดีไซน์ route.ts:27 — ดูบนเว็บ/LINE ซึ่งมีอยู่แล้ว) — ถ้าวันหน้าครัวต้องการไฟล์ ให้ทำ export แยกเฉพาะอาหาร ไม่ยัด PII ลงไฟล์เดียวกัน
- 4 คอลัมน์ใหม่แทรกหลัง "เบอร์โทร": **ต้องการใบกำกับภาษี** (ใช่/ว่าง) · **ชื่อบนใบกำกับภาษี** (รวมสาขา `ชื่อ (สาขา)` แบบเดียวกับ admin modal) · **เลขผู้เสียภาษี** · **ที่อยู่บนใบกำกับภาษี** — ไม่ขอใบกำกับ = ทุกช่องว่าง (มีค่า→โชว์)
- helper `phone()` ขยายเป็น `digits()` — cell เลขล้วน (เบอร์โทร + เลขภาษี 13 หลัก) ใช้ `="..."` กัน Excel เปลี่ยนเป็น scientific notation; DB เก็บ tax_id เลขล้วนอยู่แล้ว (booking-service.ts:258)
- ตรวจ: test **246/246** (เพิ่มเคส invoice ครบ/ไม่ขอ/เลข 13 หลักรอด Excel + alignment), typecheck, build:worker ผ่าน; rollback `wrangler rollback 429a23e9` ไม่ต้องรัน SQL

### ผู้จองเห็นรายการอาหารย้อนหลังบน /status + CSV มีคอลัมน์เวลาเสิร์ฟ (`b89308e`; deploy `429a23e9-a3d2-428e-a88c-f8d6a450fbf0`; ไม่มี migration)

- ปิดคำถาม grill-me "ดูย้อนหลังได้ทุกรายการที่กรอกไหม": ข้อมูลเก็บครบอยู่แล้ว (รายการอาหารเฉพาะ qty > 0, เวลาเสิร์ฟใน `extra_details.snack_times`) — ช่องว่างจริงมี 2 จุด: ผู้จองไม่เห็นรายการอาหารบนเว็บ (เห็นแค่ LINE flex + หน้า 5) และ CSV ไม่มีคอลัมน์เวลาเสิร์ฟ
- `/api/bookings/status-lookup` เพิ่ม field **`catering_items`** (additive, ไม่แตะ field เดิม): ข้อความรวมรายการจาก `formatCateringText` — multi-day ใช้ `day_menus` (ผ่าน `attachGroupMenus`) วันเดียว query `booking_items` ตรง; **null เมื่อไม่มีอาหาร** (food_total = 0 → หน้าเว็บซ่อน); อาหารพิเศษ/แพ้อาหารยังไม่ expose หน้า public เหมือนเดิม (PII)
- `/status` เพิ่มบรรทัด "รายการอาหาร/เครื่องดื่ม" ใต้ "เสิร์ฟอาหารว่าง" (กฎ มีค่า→โชว์ เดียวกัน)
- CSV export เพิ่มคอลัมน์ **"เวลาเสิร์ฟอาหารว่าง"** ถัดจาก "รายการอาหาร" จาก `formatSnackTimes` (ไม่กรอก = ช่องว่าง)
- ตัดสินใจ **ไม่เพิ่ม**: LINE flex/Telegram (ครบอยู่แล้ว card ยาวขึ้นไม่คุ้ม), รายงานรายเดือน A4 (aggregate ข้ามการจอง ใส่เวลา per-booking ไม่ได้), เก็บรายการ qty = 0 (ไม่มีความหมาย)
- ตรวจ: test **245/245** (ใหม่: 17.10 catering_items มี/ไม่มีอาหาร + `tests/booking-csv.test.ts` คอลัมน์ใหม่ตรงหัวคอลัมน์และค่าว่างถูกต้อง), typecheck, build:worker ผ่านทั้งหมด; rollback = `wrangler rollback 53762bbf` ไม่ต้องรัน SQL

### เพิ่มช่อง "ชื่อโครงการ (ถ้ามี)" กลับเป็น optional แสดงผลตรงกันทุกช่องทาง (`f98006f`; deploy `53762bbf-7f38-4590-ba0a-ad0067d7d132`; **มี migration 0015**)

- สเปคจากผู้ใช้: **ชื่อกิจกรรม / หัวข้อการประชุม** (จำเป็น, placeholder "เช่น อบรมการใช้งานระบบ AI") + **ชื่อโครงการ (ถ้ามี)** (ไม่บังคับ, placeholder "เช่น โครงการพัฒนาศักยภาพบุคลากร") — ย้อนการลบของเช้า (`a605551`) แต่เป็น nullable ไม่ใช่ NOT NULL
- **migration 0015**: `ALTER TABLE bookings ADD COLUMN project_name TEXT` (nullable) — เข้ากันได้กับโค้ดเก่า จึง** migrate ก่อน deploy = หน้าต่างพังศูนย์วินาที** (ต่างจากครั้งลบคอลัมน์ที่ต้อง deploy ก่อน)
- **กฎแสดงผลเดียวทุกจุด: "มีค่า → โชว์, ว่าง → ซ่อน"** — ครั้งแรกที่ **LINE flex card โชว์โครงการ** (แถวเดียวใน `lineExtraRows` ครอบทั้ง pending + approved card), Telegram ×2 จุด, admin list, /report แถวรายจอง, ขั้น 5, CSV (ค่าว่างได้); admin search ครอบคลุม project_name อีกครั้ง
- tests 242/242 (ใหม่: 2.11 optional→NULL, 2.12 กรอกแล้วเก็บจริงไม่ derive, 12.24b Telegram โชว์เมื่อมีค่า), typecheck, build:worker, **e2e 14/14**; prod ยืนยัน `PRAGMA` พบคอลัมน์ + chunk /book มี label ใหม่ทั้งคู่ (HTTP 200)
- skills: ติดตั้ง `ponytail` (DietrichGebert) แบบ scoped ที่ `.agents/skills/ponytail` + symlink ใน `.zcode/skills` — ใช้โหมด lazy-senior ทำงานนี้

### ลบคอลัมน์ project_name ออกจาก D1 schema ทั้งระบบ (`a605551`; deploy `67f64a9d-2ddc-4999-a2b0-50c77aeb87cd`; **มี migration 0014**)

- **เพราะ prod มี 0 การจอง** (ยืนยันด้วย D1 query ก่อนลบ) — ลบคอลัมน์ได้โดยไม่มีข้อมูลสูญเลย ปิดท้ายงานรวมช่องเมื่อเช้า (`ec9216c`) แบบสะอาดสุด: `migration 0014_drop_project_name.sql` (`ALTER TABLE bookings DROP COLUMN project_name`) + rollback recipe ใน `migrations/rollback/` (ADD COLUMN + backfill = activity_name)
- โค้ดที่ลบครบ 9 จุด: types ×3 interfaces, booking-service (validate + derive + INSERT ×2), admin search columns, CSV (หัวไฟล์ "โครงการ" + คอลัมน์ค่า), Telegram บรรทัด 📁 โครงการ, admin list, report sheet subline, **top_project ของ /report เปลี่ยนมา GROUP BY activity_name** (หัวคอลัมน์ "กิจกรรมที่จองหลัก"), line-service interface
- tests ล้าง 19 ไฟล์ + test ใหม่ 2 เคส: **2.11** (payload ไม่มี project_name ยังสร้างได้ + assert คอลัมน์หายจาก schema จริง) และ **12.24** เพิ่ม assertion Telegram ห้ามมีบรรทัด "โครงการ:" อีกตลอดไป; e2e smoke = **14 เคส**
- **ลำดับ deploy ที่เลือก:** deploy worker ใหม่ก่อน → รัน `d1:migrate:remote` ทันที (หน้าต่างที่ create booking พังสั้นสุด ~วินาทีเดียว เพราะ INSERT ใหม่ไม่มี project_name แต่คอลัมน์เก่า NOT NULL ยังอยู่) — ต่างจาก migrate-first ที่จะพังตลอด 1-2 นาทีของ build
- ตรวจ: test **240/240**, typecheck, build:worker, **e2e 14/14 ผ่าน (~1 นาที)**; prod หลัง deploy: `PRAGMA table_info(bookings)` ไม่มี project_name แล้ว (37 คอลัมน์), / /book /report /stats ทั้งหมด 200
- หมายเหตุ: ตอนนี้ข้อมูลชื่อกิจกรรมอยู่ที่เดียวจริง ๆ — CSV export ไม่มีคอลัมน์โครงการแล้ว, ค้นหา admin ครอบคลุม activity/coordinator/code

### รวมช่อง "ชื่อโครงการ/กิจกรรมหลัก" เข้ากับ "ชื่อกิจกรรม" เหลือช่องเดียว (`ec9216c`; deploy `2aacb6fd-7a38-46a0-87f2-8d77601a1eac`; ไม่มี migration)

- ฟอร์ม /book ขั้น 1 เหลือช่องเดียว (ชื่อกิจกรรม) — ลบช่องชื่อโครงการ + validation ทั้ง client/server ออก; server เติม `project_name = activity_name` อัตโนมัติเมื่อไม่ส่งหรือค่าว่าง (`validateBookingPayload` ใน `lib/booking-service.ts`) → คอลัมน์ `bookings.project_name` ยัง NOT NULL, CSV export และ top_project ใน /report ทำงานต่อได้ทันที ไม่ต้อง migration (คอลัมน์ถูกเก็บไว้ — วันหน้าจะเปิดช่องแยกโครงการหลักกลับมาได้เสมอ)
- ซ่อนบรรทัด "โครงการ:" ที่ซ้ำกับชื่อกิจกรรมในหน้า admin (แสดงเฉพาะเมื่อค่าต่าง — เงื่อนไขเดียวกับที่ `MonthlyReportSheet` ทำอยู่แล้ว) และ Telegram alert ใช้เงื่อนไขเดียวกัน; เปลี่ยนหัวตาราง /report "โครงการที่จองหลัก" → "กิจกรรมที่จองหลัก" (ค่า top_project ตอนนี้ = ชื่อกิจกรรมที่พบบ่อยสุดของเดือนนั้น)
- เพิ่ม test: unit 2.11 (payload ไม่ส่ง/ส่งค่าว่าง → ตรวจจาก DB ว่า project_name = activity_name) + เคส e2e smoke ใหม่ (API ไม่ส่ง project_name ได้ 200 — suite รวม 14 เคส, ยังไม่รัน `test:e2e` ในรอบนี้)
- ตรวจ: test **240/240** ผ่าน, typecheck สะอาด, build:worker สำเร็จ; หลัง deploy ยืนยัน prod chunk ของ `/book` ไม่มี label "ชื่อโครงการ/กิจกรรมหลัก" และ placeholder เก่าแล้ว (HTTP 200)

### ปิดช่องโหว่ deps + สิทธิ์ยึดฐานข้อมูลเป็นตัวตัดสินเดียว (`53a97ef`; deploy `bc82722c-ca01-4df6-8f65-45fbfec2af87`; ไม่มี migration)

- **ลบ GRANT hardcode 3 จุด** (`lib/auth.ts` roleOf + createSessionToken, `app/api/admin/me/route.ts`): เดิม `username === "chookait"` ได้ superadmin ข้ามฐานข้อมูล — ตอนนี้ role มาจากแถว DB เท่านั้น ลบบัญชี/ลดสิทธิ์ = หลุดทันทีจริง ตามคำสัญญา; **เก็บ PROTECT** (API ผู้ใช้ห้ามลด/ลบ `chookait`) ครบทุกจุด; migration 0003 ตั้ง role=superadmin ใน DB อยู่แล้ว ผู้ใช้จริงไม่กระทบ
- **สูตรกู้คืนเมื่อตาราง admins หาย/เสีย** (เจ้าของรันเองจากสิทธิ์ Cloudflare): สร้าง hash ด้วย `node -e "console.log(require('bcryptjs').hashSync('รหัสผ่านใหม่',12))"` แล้ว `npx wrangler d1 execute meeting_db --remote --command "INSERT INTO admins (id,username,password_hash,display_name,created_at) VALUES ('admin_owner','<ชื่อบัญชี>','<hash>','<ชื่อแสดง>',strftime('%s','now')) ON CONFLICT(username) DO UPDATE SET password_hash=excluded.password_hash;"` — ไม่ต้องพึ่ง hardcode ในโค้ดอีก
- **ตัดสินใจ policy แล้ว (28 พ.ย. 2569):** staff เห็นข้อมูลส่วนบุคคลครบใน `GET /api/admin/bookings` **โดยตั้งใจ** — ไม่แก้โค้ด; เหตุผล: staff เป็นบุคลากรภายใน จำเป็นข้อมูลปฏิบัติงานครบ
- **npm audit: 10 → 5 รายการ** — แก้แล้ว: `next 15.5.29` (ปิด HttpOnly cookie exposure บน edge runtime routes ที่เกี่ยวกับระบบโดยตรง), glob 14.0.6, minimatch 11.0.9; ที่เหลือ 5 = vitest/tinypool **dev-only** ไม่ขึ้น prod (fix = vitest@5 major, แยกรอบ)
- **⚠️ กฎใหม่หลังแก้ (อัพเกรดเป็น self-healing แล้ว `8f3f373`; deploy `9a9e2a7b-def2-40c5-b9b5-c7b4e2d80782`):** `npm run build:worker` รัน `node scripts/patch-opennext.js` อัตโนมัติก่อน build ทุกครั้ง — ไม่ต้องจำกฎแล้ว; `npm install` ใด ๆ ที่ทำ patch หลุดจะถูกแปะกลับเองตอน build (script idempotent — แทนเฉพาะจุดที่ target ยังอยู่); `@opennextjs/cloudflare` คงที่ `1.20.15` (เวอร์ชัน 1.20.19 ทดสอบแล้วพัง build กับ patch เดิม)
- ตรวจ: test 239/239, typecheck, build:worker, e2e 13/13 ผ่านทั้งหมด; prod `/` `/admin/login` `/stats` 200 หลัง deploy

### เพิ่ม Playwright E2E smoke suite รัน worker จริงบน D1 local (`5080f5c`; deploy `5700267e-0f4e-4eb5-a894-118e9a57c4cb`; ไม่มี migration, ไม่แตะโค้ด runtime)

- ติดตั้ง `@playwright/test` 1.65.1 (devDependency) + `playwright.config.ts`: webServer chain คือ migrate D1 local → seed → `npm run preview` (build OpenNext + wrangler dev ที่ 127.0.0.1:8900 — เดิม 8787 แต่ Windows จองช่วง TCP 8719–8818 ไว้ ทำให้ `npm run test:e2e` ค้าง) — ทดสอบกับ worker จริง ไม่ใช่ mock
- `tests/e2e/smoke.spec.ts` 13 เคส (workers=1 ตามลำดับ): หน้าแรก/จอง/admin/stats/report render, สร้างการจองผ่าน API จริงได้รหัส BK-, เช็กสถานะด้วยรหัส+เลขโทรศัพท์ 4 ตัวท้าย, ข้อมูลปลอมได้ 400, ล็อกอิน admin ผ่าน UI (สำเร็จ/รหัสผิด), mobile 375/320px ไม่มี horizontal overflow
- `tests/e2e/seed.sql`: ลบการจอง E2E เก่าทุกรอบก่อนรัน (ลบตารางลูกก่อนแม่ตาม FK) + upsert บัญชี `e2e-admin` **เฉพาะ D1 local** (รหัสผ่าน `E2eTest#2026` — ไม่เคยใช้ได้บน prod)
- พบข้อจำกัดใหม่ระหว่างทำ: `npm run preview` ต้องมี `.dev.vars` ที่มี `SESSION_SECRET` เพราะ build OpenNext รัน NODE_ENV=production ทำให้ `lib/auth.ts` ข้าม dev fallback secret → login 500 ถ้าไม่มี (ไฟล์นี้ gitignored แล้ว; เครื่องอื่นที่จะรัน e2e ต้องสร้างเอง)
- vitest include เปลี่ยนเป็น `tests/**/*.test.ts` + exclude `tests/e2e/**` (ไม่งั้น vitest จะเก็บ `*.spec.ts` ไปรันเอง)
- ชั้นเครื่องมือระดับ global มีอยู่แล้ว: `@playwright/cli@0.1.25` (ใช้จาก directory ไหนก็ได้สำหรับงาน one-shot) + browser cache กลางที่ `%LOCALAPPDATA%\ms-playwright` — โปรเจ็คอื่นรับชุด browser นี้แชร์กันได้ทันทีโดยไม่โหลดซ้ำ
- ตรวจ: e2e **13/13 ผ่าน** (~1 นาที), test 239/239, typecheck, build:worker ผ่านทั้งหมด; ระหว่างทำ suite ยืนยันพฤติกรรมจริง 2 อย่าง: กันจองซ้ำปฏิเสธ slot ที่ทับกัน (409) และ status-lookup รหัสผิดรูปแบบ 400 / ถูกรูปแบบไม่พบ 404
- **Prod smoke test ผ่านครบวงจร (28 พ.ย. หลัง deploy `5700267e`):** เจ้าของล็อกอิน admin จริงบน prod สำเร็จ (session-DB path ยืนยันครั้งแรกนับตั้งแต่รอบ 2) → สร้างการจองทดสอบ "ทดสอบระบบ-QA" ผ่าน UI จริง 5 หน้าด้วย playwright-cli (หอประชุมชั้น 2, 29 พ.ย. 13:00–16:30, 0891234567) ได้รหัส `BK-202611-4KVY` — **รหัสเดือนตามเวลาไทยถูกต้องบน prod** → status-lookup ยืนยันอิสระได้ 200 ข้อมูลครบทุกฟิลด์ (pending, 15,000 THB) → เจ้าของกดลบจากหน้า admin → lookup ซ้ำได้ **404** รายการออกจาก prod หมดจริง; ปฏิทิน พ.ย./ธ.ค. 2026 บน prod ว่างเปล่าทั้งคู่ก่อนและหลังทดสอบ

### แก้ผลรีวิวรอบ 3: รหัสจองตามเวลาไทย, สถิตินับต่อกลุ่ม, ตรวจผังโต๊ะและเหตุผล (`2db51d2`, `40533f2`, `858e2dc`; deploy `d722c711-f608-46d7-9f15-9529f90af2b0`; ไม่มี migration)

- รหัสการจอง `BK-YYYYMM-…` คำนวณเดือนจากเวลาไทย (UTC+7) ไม่ใช่ UTC ของ server — จองช่วง 00:00–06:59 ของวันที่ 1 เดือนใหม่ไม่พลาดเดือน (`lib/booking-service.ts`); รหัสเก่าที่ออกไปแล้วไม่เปลี่ยน
- สถิติ `/stats` นับ "1 การจองต่อกลุ่ม": `avg_attendees` และ `popular_slots` ใช้ `COALESCE(booking_group_id, id)` เหมือนกราฟรายเดือน/รายห้อง (`lib/stats.ts`) — **ตัวเลขการจองหลายวันบน prod จะลดลงจากเดิมที่นับซ้ำต่อวัน**
- สร้างการจองตรวจ `table_layout` กับ whitelist 5 ค่า (theater/classroom/cluster/ushape/boardroom); เหตุผลตอนไม่อนุมัติจำกัด 500 ตัวอักษร ตรงกับที่ Telegram ตัด (`lib/booking-service.ts`)
- test เพิ่ม `tests/phase21-review-fixes.test.ts` 9 เคส (pin `TZ=UTC` เพื่อจับบั๊กเขตเวลาแม้เครื่อง dev เป็นเวลาไทย) และปรับ fixture 10.11 ให้เหตุผลชายด์ใหม่; ตรวจ: test 239/239, typecheck, build:worker ผ่านทั้งหมด
- **ค้างจากรีวิวรอบเดียวกัน (รอตัดสินใจ/ทำ):** policy ว่า staff ควรเห็นรายการจองมีข้อมูลส่วนบุคคลใน `GET /api/admin/bookings` หรือไม่, ตำแหน่ง source-of-truth ของบัญชี `chookait` (ฮาร์ดโค้ด superadmin 4 จุด — ตอนนี้ป้องกัน DB wipe แต่ขัดคำสัญญา "ลบบัญชีแล้วหลุดทันที"), smoke test จองจริง/ล็อกอินบน prod หลัง deploy ล่าสุด

### แก้ผลรีวิวรอบ 2: ตรวจ session กับฐานข้อมูลและจำกัดจำนวนครั้ง (`113a71b`; deploy `52841619-3b78-4b7c-8943-1aa30c583d53`; ไม่มี migration)

- route ฝั่ง admin ตรวจบัญชี role และลายนิ้วมือรหัสผ่านจากฐานข้อมูลทุกคำขอ (`lib/admin-session.ts`); บัญชีที่ถูกลบ ลดสิทธิ์ หรือรีเซ็ตรหัสหลุดทันที; **session เก่าทุกอันต้องล็อกอินใหม่**
- rate limit ต่อ IP (hash) ใช้ตาราง `status_lookup_attempts`: ล็อกอินผิด 10 ครั้ง/15 นาที, สร้างการจองสำเร็จ 20 รายการ/ชั่วโมง (`lib/rate-limit.ts`); เช็กสถานะนับแบบ atomic ก่อนตรวจเลข
- test ใช้ `tests/session.ts` สร้าง token ที่มีแถว admin จริง
- ตรวจ: test 230/230, typecheck, build ผ่าน; D1 local (บัญชีชั่วคราว ลบแล้ว): ล็อกอิน 200, ลดสิทธิ์ export 403, ลบบัญชี 401, ผิดครั้งที่ 11 ได้ 429, เช็กสถานะพร้อมกัน 25 ครั้งผ่านแค่ 10; prod `/` `/admin` 200, API admin 401, เช็กสถานะรหัสปลอม 404
- **ยังไม่ได้ตรวจ:** ล็อกอิน admin จริงบน prod หลัง deploy
- เมนูบน (`app/layout.tsx`) ยังดูแค่ลายเซ็น cookie จึงอาจแสดงว่าล็อกอินอยู่แม้ session ถูกยกเลิกแล้ว (ใช้งาน admin ไม่ได้)
- `npm audit` มี 2 รายการจาก `postcss` ใน `next` ยังไม่ได้แก้

### แก้ผลรีวิวรอบ 1: ปฏิทิน, จองหลายวัน, ตรวจข้อมูล, เขียนแบบ atomic, หน้าจอ (`da23bd4`; deploy `771c3d48-bfa0-421f-a1ab-982b94c9f571`; ไม่มี migration)

- `GET /api/calendar` รับ `month=YYYY-MM` (ไม่ส่ง = ตั้งแต่วันนี้) เดิมคืน 200 แถวเก่าสุด; หน้าแรกทั้งสองมุมมองแสดงเฉพาะเดือนที่เลือก
- จองหลายวัน: เวลาเข้าจัดเตรียมกันห้องก่อน **วันแรก** ครั้งเดียว วันถัดไป `setup_starts_at` เป็น NULL (ผู้ใช้อนุมัติ 28 พ.ย.)
- server ตรวจชนิด/จำนวน/ความยาว (อาหาร 1–2,000, ชื่อ 200, หมายเหตุ 1,000 ตัวอักษร); การเขียนข้อมูลตอนสร้างจอง เปลี่ยนสถานะ เปลี่ยนประเภทงาน อยู่ใน `db.batch()` เดียว
- หน้า admin แสดง error พร้อมปุ่มลองใหม่; ปฏิทินเลือกวันบนมือถือเคยลอยออกนอกจอ ตอนนี้ใช้ Popover API (กลางจอ), ปุ่ม 44px, ปุ่ม "พรุ่งนี้" ไม่ข้ามขอบเขต
- ตัวจำลอง D1 ใน `tests/sqlite-d1-adapter.ts` รัน batch ทีละชุดเหมือน D1 จริง
- ตรวจ: test 223/223, typecheck, build ผ่าน; localhost ปฏิทินดึงตามเดือน, popup 375px, error/ลองใหม่; prod `/` `/book` `/admin` 200, POST จองข้อมูลผิดได้ 400 (ไม่มีการจองถูกสร้าง)
- **ยังไม่ได้ตรวจ:** ส่งคำขอจองจริงบน prod หลังแก้, popup บนมือถือเครื่องจริง/Safari

### ค้นหาภาษาไทยยาวในหน้า admin ไม่ error แล้ว (`b468240`; deploy `c384b3f3-08e9-4960-9a57-6006f18c955b`; ไม่มี migration)

- D1 จำกัด pattern ของ `LIKE` 50 bytes (ไทยเกิน 16 ตัวอักษรแล้ว error) เปลี่ยนเป็น `instr(lower(..), lower(?))` ใน `lib/admin-bookings.ts`; `%` และ `_` ถูกค้นเป็นตัวอักษรธรรมดา
- ตรวจ: test 217/217, typecheck, build ผ่าน; prod `/` `/admin` 200, API ไม่ล็อกอิน 401; ยังไม่ได้ลองค้นบน prod แบบล็อกอิน
- นับ query ต่อ request (เพดาน Free 50, `db.batch()` นับเป็น 1): สูงสุดคือสร้างการจอง 5 วัน = 39; ไม่ได้วัดหน้าผู้ใช้/ตั้งค่า/Telegram/ล็อกอิน

### ดูรายการจองย้อนหลังครบ, กรองวันที่ใช้ห้อง, ส่งออก CSV (`3847e1d`; deploy `7573ec5f-54c9-4e9f-b2dc-9ebfbad7f033`; ไม่มี migration)

- เดิมแสดงแค่ 300 รายการล่าสุด และยิง D1 หลาย query ต่อรายการ (ใช้แพ็ก Free จำกัด 50 query/request) ตอนนี้แบ่งหน้าฝั่ง server หน้าละ 10 รายการ ใช้ 5 query คงที่ (`lib/admin-bookings.ts`); ตัวเลขบนแท็บสถานะนับตามห้อง/คำค้น/ช่วงวันที่ ไม่ขึ้นกับสถานะที่เลือก
- `GET /api/admin/bookings` รับ `page`, `from`, `to` และคืน `total`, `page`, `page_size`, `counts` เพิ่ม; `GET /api/admin/bookings/export` (ใหม่) เฉพาะ `superadmin`/`admin`, หนึ่งแถวต่อการจอง, วันที่เป็น ค.ศ. `YYYY-MM-DD`, ไม่มีอีเมล/LINE ID/ข้อมูลใบกำกับภาษี
- แก้การกดแจ้งเตือนในหน้า admin ให้โหลดรายการใหม่ตามรหัสจอง; ปุ่มลบคงเดิม
- ตรวจ: `npm test` 216/216, `npm run typecheck`, `npm run build:worker` ผ่าน; localhost (ข้อมูล local 107 รายการ) แบ่งหน้า/กรอง/CSV/จอ 375px ผ่าน; prod `/` `/admin/login` 200, API list/export ไม่ล็อกอิน 401
- **ยังไม่ได้ตรวจ:** หน้า admin บน prod แบบล็อกอิน, เปิด CSV ใน Excel จริง, เพดาน CPU ของ Free ตอน export ข้อมูลมาก, เพดาน query ของ route อื่น (ปฏิทิน, แจ้งเตือน, สร้างการจองหลายวัน)

### แก้เว้นวรรคในประกาศ PDPA และทดสอบแจ้งเตือนบน production (`1e1b3dd`; deploy `e4100f6c-2532-4b49-8863-b1e5d6b5272a`)

- แก้ "Telegramโดย" → "Telegram โดย" ใน `lib/terms.ts` (ถ้อยคำไม่เปลี่ยน จึงไม่ขยับ `TERMS_VERSION`); ตรวจ: test 208/208, typecheck, build ผ่าน, ข้อความใหม่อยู่ใน bundle บน prod
- ทดสอบบน prod: สร้างคำขอ BK-202611-RZ5W แล้วยกเลิก+ลบถาวร (เหลือ 0 รายการ), การ์ด LINE และ Telegram แสดง "เปิดใช้งาน"; **ผู้ใช้ยืนยันแล้วว่าทดสอบผ่าน** (26 พ.ย.) — ปิดงานแจ้งเตือนรอบนี้

### ปุ่มเปิดหน้า admin ในข้อความ LINE คำขอใหม่ (`3714f8a`; deploy `db0d184d-eccc-4f5c-8fe6-28139c053a69`; ไม่มี migration)

- ข้อความ LINE คำขอใหม่มีปุ่ม "ตรวจสอบและอนุมัติ" เป็นลิงก์ `/admin?openExternalBrowser=1` (อนุมัติยังต้องล็อกอินในเว็บ); ข้อความอนุมัติเหมือนเดิม
- ตรวจ: `npm test` ผ่าน 208/208, `npm run typecheck` และ `npm run build:worker` ผ่าน, prod `/` `/admin` ตอบ 200
- ยืนยันกับ LINE จริงแล้วด้วยคำขอทดสอบ BK-202611-RZ5W (ผู้ใช้แจ้งว่าทดสอบผ่าน)
- rollback = `npx wrangler rollback 145b3aa7-6ed2-4543-8b62-86e4df1273b0`

### ล้างไฟล์ขยะ (`7fb4c3a`, `ada7bd4`; ไม่ deploy)

- ลบภาพ/ไฟล์ QA เก่าใน git 67 ไฟล์ (กู้ได้จาก `047360f`), เพิ่มคู่มือและ `.rar` ใน `.gitignore`, commit การลบ config ของ agent อื่นและ `AGENTS.md` ฉบับสั้น

### แจ้ง Telegram เมื่อแอดมินเปลี่ยนประเภทงาน (`d1cbd3b`; deploy `145b3aa7-6ed2-4543-8b62-86e4df1273b0`; ไม่มี migration)

- `PATCH /api/bookings/[id]/meeting-type` ส่งข้อความ Telegram (ประเภทเดิม→ใหม่, ค่าห้อง/วัน, เงินประกัน, ยอดรวมใหม่, ผู้ดำเนินการ; ไม่ใส่ข้อมูลติดต่อผู้จอง); ไม่แจ้ง LINE; การลบรายการยังไม่แจ้งโดยตั้งใจ; response ของ API ไม่เปลี่ยน
- PDPA/`TERMS_VERSION` = `2026-11-v5` (ยังรอฝ่ายกฎหมายตรวจ), คำอธิบายการ์ด Telegram และกล่องยืนยันเปลี่ยนประเภทงานแก้ตาม
- ตรวจ: `npm test` ผ่าน 207/207, `npm run typecheck` และ `npm run build:worker` ผ่าน, ดักข้อความบน localhost ถูกต้อง, prod `/` `/book` ตอบ 200; ยังไม่ได้ดูข้อความจริงในกลุ่มและกล่องยืนยันบนหน้าจอ
- rollback = `npx wrangler rollback 170690fc-af43-4ea8-bdac-0dafb79260dd`

### ยอดค่าบริการในข้อความแจ้งเตือนรวมค่าห้อง (`a7e4918`; deploy `170690fc-af43-4ea8-bdac-0dafb79260dd`; ไม่มี migration)

- เดิม "ค่าบริการรวม" (LINE/Telegram) นับเฉพาะค่าอาหาร และการจองวันเดียวไม่แสดงค่าห้อง ตอนนี้ยอดรวม = ค่าห้อง × วัน + ค่าอาหาร (เงินประกันไม่รวม ตรงกับ "ยอดรวมทั้งสิ้น" ในหน้า admin) และข้อความคำขอใหม่/อนุมัติแสดงบรรทัดค่าห้อง · ค่าอาหาร · เงินประกัน ทั้งวันเดียวและหลายวัน; หน่วยงานภายในเหมือนเดิม (`bookingGrandTotal`, `formatFeeBreakdown` ใน `lib/line-service.ts`)
- ตรวจ: `npm test` ผ่าน 205/205, `npm run typecheck` และ `npm run build:worker` ผ่าน, ดักข้อความ Telegram บน localhost ได้ ฿18,000 = ห้อง ฿15,000 + อาหาร ฿3,000, prod `/` และ `/book` ตอบ 200; LINE ตรวจด้วย unit test เท่านั้น; ยังไม่ได้ดูข้อความจริงในกลุ่ม
- rollback = `npx wrangler rollback 17d5ace4-4d55-47c9-ab85-1c7484ebfd39`
- ทดสอบ Telegram ครบทุกสถานะบน localhost แล้ว (ดักคำขอ ไม่ส่งจริง) รวมกล่องยืนยันหน้า admin ที่ค้างตรวจจากงานก่อนหน้า

### แจ้ง Telegram เมื่อไม่อนุมัติและยกเลิก (`2b6dab7`; deploy `17d5ace4-4d55-47c9-ab85-1c7484ebfd39`; ไม่มี migration)

- `PATCH /api/bookings/[id]/status` ส่งข้อความ Telegram เมื่อ `rejected` และ `cancelled` (แยกหัวข้อ ยกเลิกคำขอ / ยกเลิกหลังอนุมัติ) มีเหตุผลเฉพาะไม่อนุมัติ (ตัดที่ 500 อักขระ) ใส่ชื่อผู้ดำเนินการ ไม่ใส่ข้อมูลติดต่อผู้จอง; LINE ไม่แจ้งสองสถานะนี้เหมือนเดิม; รูปแบบ response ของ API ไม่เปลี่ยน
- แก้ประกาศ PDPA (`TERMS_VERSION` = `2026-11-v4` ยังรอฝ่ายกฎหมายของมหาวิทยาลัยตรวจ), คำอธิบายการ์ด Telegram และข้อความกล่องไม่อนุมัติ/ยกเลิกใน `app/admin/page.tsx`
- ตรวจ: `npm test` ผ่าน 202/202 (25 ไฟล์), `npm run typecheck` ผ่าน, `npm run build:worker` ผ่าน, prod `/` และ `/book` ตอบ 200; rollback = `npx wrangler rollback ebe3ee1e-ee21-4217-b5aa-77aa9e467955`
- ยังไม่ได้ตรวจ: ข้อความจริงในกลุ่ม Telegram และกล่องยืนยันในหน้า admin (ต้องเข้าสู่ระบบ)

### กล่องยืนยันก่อนอนุมัติการจอง (`72ad23c`; deploy `ebe3ee1e-ee21-4217-b5aa-77aa9e467955`; ไม่มี migration)

- ปุ่ม "อนุมัติ" ใน `app/admin/page.tsx` เป็นปุ่มเปลี่ยนสถานะเดียวที่ไม่มีกล่องยืนยัน ทั้งที่การอนุมัติส่งข้อความ LINE/Telegram เข้ากลุ่มจริงและเรียกคืนไม่ได้ เพิ่ม `dialog.confirm` (tone `info`, ปุ่ม "ยืนยันอนุมัติ") ที่ระบุรหัสจอง ชื่อกิจกรรม และผลการแจ้งเตือน แก้ฝั่งหน้าจอเท่านั้น API/สิทธิ์/schema ไม่เปลี่ยน
- ตรวจ: `npm test` ผ่าน 199/199 (25 ไฟล์), `npm run typecheck` ผ่าน, `npm run build:worker` ผ่าน; rollback = `npx wrangler rollback 884771c6-6bff-4407-8d07-c965f6c65a04`
- การจับภาพคู่มือในวันเดียวกันสร้างและลบการจองทดสอบบน prod (BK-202611-6AMR, BK-202611-3EWK) ตรวจแล้วไม่เหลือ; ตรวจกล่องยืนยันบน prod แล้ว (25 พ.ย.): ปิดแจ้งเตือน LINE/Telegram ชั่วคราว สร้างการจองทดสอบ BK-202611-N4SR กด "อนุมัติ" กล่องขึ้นถูกต้อง กด "ยกเลิก" ในกล่องสถานะยังเป็น pending แล้วยกเลิก+ลบถาวร (แอดมิน 0 รายการ) และเปิดแจ้งเตือนกลับ (ตรวจหลังรีโหลด: LINE และ Telegram "เปิดใช้งาน")

### แสดงชื่อผู้เปลี่ยนสถานะในประวัติการจอง (`da45c1a`; deploy `884771c6-6bff-4407-8d07-c965f6c65a04`; ไม่มี migration)

- `GET /api/admin/bookings` join `admins` (`LEFT JOIN`) ส่ง `changed_by_name` ในประวัติสถานะ; โมดัลรายละเอียดใน `app/admin/page.tsx` แสดง "โดย: ชื่อ" (รายการเก่าที่ไม่มีผู้ดำเนินการไม่แสดงบรรทัดนี้) schema/สิทธิ์ไม่เปลี่ยน
- ตรวจ: `npm test` ผ่าน 199/199, `npm run typecheck` ผ่าน; prod: `/`, `/book`, `/admin/login`, `/status` = 200, `/api/admin/bookings` ไม่มี cookie = 401; rollback = `npx wrangler rollback 77ddd2fe-9cbe-487f-8929-86e50185e2eb`
- ผลตรวจ localhost (25 พ.ย.): admin ดูข้อมูลฟิลด์ครบ + ประวัติสถานะได้; ข้อจำกัดที่เปิดอยู่: superadmin ลบ cancelled/rejected แล้วหายถาวร (`deleteBooking`), API จำกัด 300 รายการล่าสุด (`route.ts` LIMIT 300), หลายวันแสดงเฉพาะ `day_index = 1`

## งานวันที่ 24 พฤศจิกายน 2569

### ข้อความ Telegram จัดรูปแบบ HTML (`c6eefe6`; deploy CI `77ddd2fe-9cbe-487f-8929-86e50185e2eb`; ไม่มี migration)

- Telegram ไม่มี Flex (เป็นของ LINE) → ใช้ `parse_mode: "HTML"` (ใส่ใน `callTelegram` เฉพาะ `sendMessage`) หัวข้อ 🟠 PENDING / 🟣 APPROVED ตัวหนา, ชื่อกิจกรรมตัวหนา, ส่วนบนเห็นทันที (รหัส กิจกรรม หน่วยงาน ห้อง วัน เวลา; อนุมัติแล้วเพิ่มค่าบริการรวม) ส่วนรายละเอียดพับได้ใน `<blockquote expandable>`; ลิงก์ท้ายข้อความถูกแทนด้วยปุ่ม inline (`pendingKeyboard` → `/admin`, `approvedKeyboard` → หน้าแรก) เป็นลิงก์ล้วน ไม่มีอนุมัติผ่าน Telegram; ค่าที่มาจากผู้ใช้ทุกค่าผ่าน `esc()` (`&` `<` `>`); เหตุการณ์/สิทธิ์/schema ไม่เปลี่ยน (`lib/telegram-service.ts`, `tests/phase10-telegram.test.ts`)
- ตรวจ: `tsc` ผ่าน, vitest 199/199 (เทสต์ 10.9 เพิ่ม escape + ปุ่ม), CI ผ่าน; prod smoke `/` `/book` `/status` `/stats` `/admin` = 200, admin API ไม่มี cookie = 401; **ยังไม่ได้ส่งข้อความจริงเข้ากลุ่ม Telegram** (ให้แอดมินกด "ทดสอบ" หรือสร้างการจองทดสอบแล้วดูหน้าตา); ถ้า Telegram ปฏิเสธ HTML ข้อความจะส่งไม่ออกและขึ้นข้อผิดพลาดเดิม; rollback: `npx wrangler rollback bff19dca-6a4b-402e-854d-fc77b1840cce`

### ช่องสาขาใบเสร็จตั้งค่าเริ่มต้นเป็น "ไม่มีสาขา" (`5b3fec9`; deploy CI `0d993317-7019-4ebc-a83d-b6500df7c9b9`; ไม่มี migration)

- หน่วยงานราชการส่วนใหญ่ไม่มีสาขา → `invoice_branch_type` เริ่มต้นเป็น `"none"` (`lib/booking-store.ts`); ตัวเลือกเป็น "ไม่มีสาขา (เช่น หน่วยงานราชการ)" และมีข้อความช่วยใต้ช่อง (`app/book/page.tsx`); ค่าที่เก็บไม่เปลี่ยน (`NULL` เมื่อไม่มีสาขา); นิติบุคคลที่ต้องระบุ "สำนักงานใหญ่" ต้องเปลี่ยนตัวเลือกเอง
- ตรวจ: `tsc` ผ่าน, vitest 199/199, CI ผ่านทั้ง 2 job; prod smoke `/` `/book` `/status` `/stats` `/admin` = 200; ยังไม่ได้ตรวจหน้า `/book` จริงด้วยเบราว์เซอร์

### เวลาเสิร์ฟอาหารว่างแสดงรายวัน + ดูย้อนหลังได้ (`6b95202`; deploy CI `bff19dca-6a4b-402e-854d-fc77b1840cce`; ไม่มี migration)

- หน้า 5 (`app/book/page.tsx`): เอาบรรทัด "เสิร์ฟอาหารว่าง" ออกจากการ์ด "ห้องและช่วงเวลา" แล้วแสดงใต้รายการของแต่ละวันที่ `wants_snacks` เท่านั้น (ใช้ `snackTimeText`; เวลายังเป็นค่าเดียวใช้ทุกวัน ไม่เปลี่ยน schema/ฟอร์มหน้า 4)
- ดูย้อนหลัง: `lib/status-lookup.ts` (`PublicBookingStatus.snack_times`) → `app/status/page.tsx`; `app/api/bookings/route.ts` → `app/book/success/page.tsx`; หน้า admin มี `formatSnackTimes` อยู่แล้ว. ส่งเฉพาะข้อความเวลาที่จัดรูปแบบแล้ว **ไม่ส่ง `extra_details`** ไปหน้าสาธารณะ (กันข้อมูลอาหารพิเศษ/แพ้อาหารรั่ว); การจองเก่าที่ไม่มีค่า → ซ่อนบรรทัด
- ตรวจ: `tsc` ผ่าน, vitest 199/199, CI ผ่านทั้ง 2 job; ทดสอบด้วย playwright-cli บน dev: หน้า success (sessionStorage ใส่ `snack_times`) แสดงบรรทัดถูกต้อง, หน้า 5 แบบหลายวัน (วัน 1 โต๊ะจีน/วัน 2 อาหารว่าง) แสดงเวลาเฉพาะวัน 2 และบรรทัดเดิมในการ์ดบนหายไป (พบข้อความ "เสิร์ฟอาหารว่าง" 1 ครั้ง); prod smoke `/` `/book` `/status` `/stats` `/admin` = 200, `/api/admin/bookings` ไม่มี cookie = 401; ยังไม่ได้ตรวจหน้า `/status` ด้วยการจองจริงบน prod (ต้องใช้รหัสจอง + เบอร์โทร)

### หน้าสรุปแสดง "สาขา: ไม่มีสาขา" (`07a0a74`; deploy CI `702a435c-207a-4518-8cb8-47fd5ffb5182`; ไม่มี migration)

- หน้า 5 (`app/book/page.tsx`) เพิ่มบรรทัด "สาขา: ไม่มีสาขา" เมื่อ `resolveInvoiceBranch` เป็น `null`; ตรวจ: `tsc` ผ่าน, vitest 199/199, CI ผ่าน, prod smoke 5 หน้า = 200; ยังไม่ได้ตรวจหน้าสรุปจริงด้วยเบราว์เซอร์; ยังค้าง: ตัวเลข D1 ว่ามีคนใช้ "สำนักงานใหญ่"/"สาขา" จริงไหม (ผู้ใช้รัน `COUNT` เอง)

### ช่องพิมพ์เวลาบล็อกเกิน 19:00 + แก้ข้อความ (`d6f96a5`; deploy CI `88239056-968b-42d2-a3ec-14c7ce5f0b3d`; ไม่มี migration)

- `TimeInput` (`app/book/page.tsx`) มีพารามิเตอร์ `maxMins`: ปุ่มที่ทำให้เวลาเกินขีดจำกัดถูกเมิน (เริ่ม/เข้าจัดเตรียม < 19:00, สิ้นสุด ≤ 19:00); ข้อความใต้ช่องเป็น "จองได้ตั้งแต่ 06:00 แต่เวลาเลิกต้องไม่เกิน 19:00 น. พิมพ์เวลา เช่น 09:15 หรือ 14:30" (ตัดคำว่า "24 ชั่วโมง") พร้อม `ariaLabel` 3 จุด; validation ฝั่ง server/ขั้นตอนไม่เปลี่ยน
- ตรวจ: `tsc` ผ่าน, vitest 199/199, CI ผ่าน; ทดสอบพิมพ์จริงด้วย playwright-cli บน dev และ production: 2000/1900(เริ่ม)/1901(สิ้นสุด) ถูกบล็อก, 1859, 0930, สิ้นสุด 1900/1830 พิมพ์ได้, ไม่มี console error; prod smoke `/` `/book` `/status` `/stats` `/admin` = 200, admin API ไม่มี cookie = 401

### เวลาเข้าจัดเตรียมต้องก่อน 19:00 น. (`b5eb7a7`; deploy CI `2888a6cd-3c82-443f-b699-42e7464e84fb`; ไม่มี migration)

- เวลาเข้าจัดเตรียม/ซ้อมเดิมยอม 19:00 พอดี → ตอนนี้ต้อง **06:00 ถึงก่อน 19:00 น.** (`>= 19*60` ปฏิเสธ) ทั้งฝั่งหน้าจอ (`setupErr`, `validateStep` ใน `app/book/page.tsx`) และฝั่ง server (`validateOrgAndExtraFields` ใน `lib/booking-service.ts`); ปรับข้อความ 4 จุดเป็น "ถึงก่อน 19:00 น."; เวลาจองทั่วไปไม่เปลี่ยน (เริ่มต้อง < 19:00, สิ้นสุด ≤ 19:00 อยู่แล้ว); เทสต์ 14.4b เพิ่มกรณีวันก่อนวันจัดงาน 19:00 พอดีต้องถูกปฏิเสธ
- ตรวจ: `vitest run` 199/199, `tsc --noEmit` ผ่าน, CI ผ่านทั้ง 2 job; prod smoke: `/` `/book` `/status` `/stats` `/admin` = 200, `/api/admin/bookings` ไม่มี cookie = 401; ยังไม่ได้ตรวจข้อความใหม่บนหน้า `/book` จริงด้วยเบราว์เซอร์

### ปรับเวลา/เข้าจัดเตรียม/เบอร์ติดต่อ (3 commit; **ยังไม่มี migration**)

- **`9203111` — deploy `373c3907-c9da-4aaa-8884-fd07e048aa77`**: เวลาจอง **06:00–19:00** (เดิม 22:00: ช่องเลือก 27 ช่อง, `validateStep`, `lib/booking-service.ts` `validateBookingPayload`); เวลาเข้าจัดเตรียม/ซ้อมเลือกได้ **ก่อนวันจัดงานไม่เกิน 2 วันปฏิทิน** (`MAX_SETUP_DAYS_BEFORE` ใน `lib/types.ts` แทน `MAX_SETUP_LEAD_SEC`; ฟิลด์ฟอร์มใหม่ `setup_days_before`; server ตรวจวันที่ + ช่วง 06:00–19:00; ห้องถูกกันตั้งแต่ `setup_starts_at` เหมือนเดิม จึงไม่ต้องแก้ schema); เตือนวันเสาร์–อาทิตย์กับการจองวันเดียวด้วย; ป้าย "วันหยุดสุดสัปดาห์" ในหน้า admin (`isWeekendEpoch`); แสดงวันที่เข้าจัดเตรียมเมื่อไม่ใช่วันจัดงาน (`formatSetupTime`; แก้ "น." ซ้ำ). นโยบายที่ตกลง: จองวันหยุดได้ ค่าห้องเท่าเดิม เจ้าหน้าที่พิจารณาตอนอนุมัติ ไม่มีตารางวันหยุดราชการ ไม่ข้ามวันหยุดในการจองหลายวัน
- **`bfc7d4b` — deploy `95092ed9-5b0a-46e9-bbaa-935c92057c11`**: ซ่อนและปฏิเสธ (ฝั่ง server) วันเข้าจัดเตรียมที่ผ่านมาแล้ว (ตรวจระดับวันตามเวลาไทย); เทสต์ 14.4b–14.4d
- **`5eff2af` — deploy `77f2244e-7480-4bb3-9285-d51cd31b69d1`**: เพิ่มช่องทางติดต่อ `TERMS_CONTACT` (เจ้าหน้าที่ประสานงานจองห้องประชุม คุณนาถลดา ศรียะพันธ์ โทร 0850328101; ผู้ใช้ยืนยันว่าเจ้าตัวยินยอมให้เผยแพร่) ในข้อแจ้งยกเลิก, ข้อสิทธิ PDPA และกล่องเตือนวันเสาร์–อาทิตย์; `TERMS_VERSION` = `2026-11-v3`
- **ตรวจแล้ว**: `tsc --noEmit` ผ่าน, `vitest run` 197/197; prod smoke หลังทุก deploy: `/` `/book` `/status` `/stats` `/admin` = 200, `/api/admin/bookings` ไม่มี cookie = 401, POST ไม่มี `accept_terms` = 400; ตรวจหน้า `/book` จริงด้วย playwright-cli (ข้อความ 06:00–19:00, ดรอปดาวน์วันเข้าจัดเตรียมซ่อนวันที่ผ่านมา, เตือนวันเสาร์). ผู้ใช้ตั้ง `SESSION_SECRET` ใหม่แล้วล็อกอินแอดมินสำเร็จ
- **สำรองข้อมูลก่อน deploy** (ไม่มี migration): `~/meeting_db_backups/meeting_db-before-deploy-20261124-181844.sql`, `...-182448.sql`, `...-183314.sql`. rollback โค้ด: `npx wrangler rollback <id ก่อนหน้า>` (ก่อนงานนี้คือ `0722ee77-590d-4a13-83cd-7ad3f14fa0a9`)
- **ตารางเลือกเวลา (deploy `b0d80d17-b51c-45f2-8ea3-496a5c4605c7`, commit `a368d3d` + `7f30c2a`; ไม่มี migration)**: ช่องเวลาเริ่ม/สิ้นสุด/เข้าจัดเตรียมใน `app/book/page.tsx` เปลี่ยนจาก `<select>` เป็นตารางปุ่ม `TimeSlotPicker` (เช้า/บ่าย/เย็น ทุก 30 นาที 06:00–19:00; กดช่องแล้วเปิดตาราง) ปุ่มที่ผิดกติกาหรือชนการจองของวันงาน (จาก `/api/availability`) เป็นสีเทา; ถ้าดึงข้อมูลไม่ได้ปุ่มยังกดได้และ server ตัดสินตอนส่ง. ค่ายังเป็นสตริง `HH:MM` จึงไม่แตะ API/validation. เพิ่ม `initOpenNextCloudflareForDev()` ใน `next.config.ts` ให้ `next dev` ใช้ D1 จำลอง (ต้องรัน `npm run d1:migrate:local` ก่อน). rollback: `npx wrangler rollback 80b975d9-3842-48f7-af9b-29e53f0521e5`. ตรวจแล้ว: `tsc` ผ่าน, vitest 197/197, ทดสอบเทาปุ่มชนการจองด้วยข้อมูลจำลองในเครื่อง, หน้า prod โหลดชุดไฟล์ใหม่และ `/api/availability` = 200; **ไม่ได้สำรอง D1 ก่อน deploy นี้** (ไม่มี migration); **ยังไม่ได้ตรวจ** การเทาปุ่มกับการจองจริงบน prod และเลย์เอาต์มือถือบน prod; ผู้ใช้ที่ค้างแคชอาจต้องรีเฟรช 1 ครั้ง
- **ปุ่มลัดเวลา + ช่องวันเข้าจัดเตรียม (deploy `11bd2b64-26e8-4a1c-9114-17d79b4d144e`, commit `25061d8`; ไม่มี migration)**: เพิ่มปุ่มลัด ช่วงเช้า 08:30–12:00 / ช่วงบ่าย 13:00–16:30 / เต็มวัน 08:30–16:30 (เทาเมื่อชนการจองหรือเวลาเข้าจัดเตรียม); ช่อง "วันที่เข้าจัดเตรียม" แสดงตลอดเหนือตารางเวลา (เดิมซ่อนจนกว่าจะเลือกเวลา ทำให้เห็นว่าเลือกได้แค่ถึง 08:30); ตารางเข้าจัดเตรียมแสดงแทรกในหน้าและเป็น 6 คอลัมน์บนจอกว้าง. สำรอง D1 ก่อน deploy: `~/meeting_db_backups/meeting_db-before-deploy-20261124-194149.sql`. rollback: `npx wrangler rollback b0d80d17-b51c-45f2-8ea3-496a5c4605c7`. ตรวจแล้ว: tsc, vitest 197/197, เบราว์เซอร์ dev ที่ 375/768/desktop, prod `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401, ไฟล์ `/book` บน prod มีข้อความปุ่มลัด; **ยังไม่ได้ตรวจ** การเทาปุ่มกับการจองจริงและเลย์เอาต์มือถือบน prod
- **ช่องกรอกเวลา 24 ชม. แทนตารางปุ่ม (deploy `5dc6541d-e682-4d96-8f73-bc305e5ebdee`, commit `b1cfc85`; ไม่มี migration)**: `app/book/page.tsx` เปลี่ยนช่องเวลาเริ่ม/สิ้นสุด/เข้าจัดเตรียมจากตารางปุ่ม 27 ปุ่มเป็นปุ่มลัด (เช้า/บ่าย/เต็มวัน) + "กำหนดเอง" ที่ขึ้นช่องกรอก `TimeInput` (พิมพ์ตัวเลข ใส่ `:` อัตโนมัติ ละเอียดระดับนาที; เว้นว่างช่องเข้าจัดเตรียม = ไม่ต้องการ). ข้อความแจ้งใต้ช่อง: ช่วง 06:00–19:00, สิ้นสุดต้องมากกว่าเริ่ม, ขั้นต่ำ 2 ชม., เข้าจัดเตรียมวันเดียวกันต้องก่อนเวลาเริ่ม, ชนการจองอื่น (จาก `/api/availability`). ฝั่ง server/รูปแบบข้อมูล `HH:MM` ไม่เปลี่ยน (ตรวจแล้วว่า server, LINE/Telegram, รายงาน และ suggestSlots คิดเป็นนาทีอยู่แล้ว). สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-200034.sql`. rollback: `npx wrangler rollback 11bd2b64-26e8-4a1c-9114-17d79b4d144e`. ตรวจแล้ว: tsc, vitest 197/197, พิมพ์จริงบน dev ที่ 375px/desktop, prod ไฟล์ `/book` ชุดใหม่มีข้อความปุ่มลัด/ช่องกรอก, `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401 (ช่วงแรกหลัง deploy HTML ค้างอ้างไฟล์เก่าประมาณไม่กี่นาที แล้วอัปเดตเอง). **ยังไม่ได้ตรวจ**: การส่งจองจริงบน prod และการเตือนชนการจองจริงบน prod. **เดิมค้าง ตอนนี้ทำแล้ว** ดูข้อถัดไป
- **เวลาเข้าจัดเตรียมในรายงานรายเดือนและหน้าเช็กสถานะ (deploy `8546b18a-26ab-46d3-9267-c9b1e8650dd3`, commit `197a33e`; ไม่มี migration)**: `lib/monthly-report.ts` ดึง `setup_starts_at` และ `MonthlyReportSheet` แสดงบรรทัด "เข้าจัดเตรียม HH:MM น." ใต้เวลา; `lib/status-lookup.ts` ส่ง `setup_starts_at` และ `app/status/page.tsx` แสดง "เข้าจัดเตรียม/ซ้อม" (ใช้ `formatSetupTime` ตัวเดียวกับ LINE/Telegram/แอดมิน). แสดงผลอย่างเดียว ชั่วโมงในรายงานยังนับ `starts_at`→`ends_at` (ไม่รวมช่วงจัดเตรียม). เพิ่มเทสต์ `17.0` และเทสต์รายงานรายเดือน (vitest 199/199). สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-200640.sql`. rollback: `npx wrangler rollback 5dc6541d-e682-4d96-8f73-bc305e5ebdee`. ตรวจแล้ว: tsc, หน้า `/status` บน dev แสดงบรรทัดใหม่ด้วยการจองจำลอง, prod ไฟล์ `/status` ชุดใหม่มีข้อความ, `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401, lookup รหัสผิด = 404. **ยังไม่ได้ตรวจ**: หน้ารายงานรายเดือนที่แสดงผลจริง (ต้องล็อกอินแอดมิน), มือถือของสองหน้านี้, และการค้นสถานะด้วยการจองจริงบน prod
- **เวลาเข้าจัดเตรียมแบบเดียวกับเวลาจัดงาน (deploy `7f81f812-c0d6-4f2a-a9e5-78e3b9c45a83`, commit `a521207`; ไม่มี migration)**: `app/book/page.tsx` ช่องเข้าจัดเตรียม/ซ้อมเป็นปุ่มเลือกวัน (วันจัดงาน/1 วันก่อน/2 วันก่อน พร้อมวันที่; ซ่อนวันที่ผ่านมาแล้ว) + ตัวเลือกลัด (วันจัดงาน: ก่อนเริ่ม 1 ชม./2 ชม. คำนวณจากเวลาเริ่ม เทาเมื่อเลย 06:00 หรือชนการจอง; วันก่อน: เช้า 08:30/บ่าย 13:00) + "กำหนดเอง" ที่ขึ้นช่องกรอก 24 ชม.; "ไม่ต้องการ" ล้างเวลาและรีเซ็ตวันเป็นวันจัดงาน. ค่า `HH:MM`/`setup_days_before` เดิม ไม่แตะ API. สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-201246.sql`. rollback: `npx wrangler rollback 8546b18a-26ab-46d3-9267-c9b1e8650dd3`. ตรวจแล้ว: tsc, vitest 199/199 (รอบแรกมี 1 เทสต์ล้มโดยไม่ได้จดชื่อ รันซ้ำ 3 ครั้งผ่านทั้งหมด), กดจริงบน dev ที่ desktop/375px, prod ไฟล์ `/book` ชุดใหม่มีข้อความตัวเลือก, `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401. **ยังไม่ได้ตรวจ**: การเทาปุ่ม "ก่อนเริ่ม" เมื่อชนการจองจริง และการส่งจองจริงบน prod
- **เวลาเข้าจัดเตรียมเป็น dropdown ตัวเดียว (deploy `a23d1499-c5e1-426c-9f2e-ed7bef25b081`, commit `2c2a119`; ไม่มี migration)**: `app/book/page.tsx` แทนปุ่มวัน+ปุ่มลัดด้วย `<select>` เดียวแบ่ง `optgroup` ตามวัน (วันจัดงาน: ก่อนเริ่ม 1/2 ชม.; วันก่อน: เช้า 08:30/บ่าย 13:00) + "ไม่ต้องการ" + "กำหนดเอง…" (ขึ้นช่องเลือกวันและช่องพิมพ์ `TimeInput`); ตัวเลือกที่เลย 06:00 หรือชนการจองกดไม่ได้; เวลาจัดงานคงเป็นปุ่มลัด; ลบ `chipCls` ที่ไม่ใช้แล้ว. ค่า `HH:MM`/`setup_days_before` เดิม ไม่แตะ API. สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-202106.sql`. rollback: `npx wrangler rollback 7f81f812-c0d6-4f2a-a9e5-78e3b9c45a83`. ตรวจแล้ว: tsc, vitest 199/199, ทดสอบบน dev (เลือกแต่ละตัวเลือก พิมพ์ 07:45 ใน "กำหนดเอง…" 375px ไม่ล้น), prod ไฟล์ `/book` ชุดใหม่มีข้อความ, `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401. **ยังไม่ได้ตรวจ**: การเทาตัวเลือกที่ชนการจองจริง, การส่งจองจริงบน prod, และ `/impeccable audit` ของปุ่มจอง (ถูกขัดจังหวะ ยังไม่ได้ทำรายงาน; ผลเบื้องต้น: เครื่องตรวจไม่พบปัญหากับปุ่มเวลาโดยตรง พบสีข้อความ placeholder 2.6:1 ใน 7 ช่อง และข้อความกล่องค่าบริการ 3.0:1)
- **แก้ผล `/impeccable audit` ปุ่มเลือกเวลา 4 เรื่อง P2 (deploy `65878711-2124-4eb5-b3a3-ec96837e4bcd`, commit `b7cd259`; ไม่มี migration)**: คะแนน audit ก่อนแก้ 17/20 (Good; รายงานเต็มที่ `.impeccable/audit/2026-11-24T13-25-15Z__app-book-page-tsx.md`). แก้ใน `app/book/page.tsx`: (1) กลุ่มปุ่มลัดมี `role="group"` + `aria-labelledby="time-presets-label"`; (2) ข้อความเตือนช่องเวลามี `role="alert"` และช่องชี้ผ่าน `aria-describedby` (`errorId` ของ `TimeInput`) พร้อมขอบแดงที่แสดงจริงแล้ว (เดิมคลาสสีขัดกัน); (3) ขอบปุ่มลัด/ช่องพิมพ์เวลา/dropdown เวลา 1.28:1 → 3.33:1 (`TIME_FIELD_CLS`); (4) สี placeholder ทั้งฟอร์ม `#a1a1aa` → `#6b6b75` (5.27:1, 12 จุด). สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-202830.sql`. rollback: `npx wrangler rollback a23d1499-c5e1-426c-9f2e-ed7bef25b081`. ตรวจแล้ว: tsc, vitest 199/199, วัดบน dev (ค่า contrast, group, aria-describedby, พิมพ์เวลาผิดจริง), detector ไม่พบ finding เรื่อง placeholder, prod ไฟล์ `/book` ชุดใหม่มี id/สีใหม่, `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401. **ยังไม่ได้ทำ (P3/นอกขอบเขต)**: ข้อความสีเทาในการ์ดค่าบริการ `#8c8c96` 3.0:1 (บรรทัดราว 971, 978, 1939), เลขสีส้ม 4.49:1, ข้อความ dropdown ถูกตัดที่ตัวอักษร 200%, ย่อข้อความอธิบายเข้าจัดเตรียม, ย้ายสี hex ไปตัวแปรแบรนด์. **ไม่ได้ตรวจ**: โปรแกรมอ่านหน้าจอจริงและอุปกรณ์สัมผัสจริง
- **แก้ P3 ที่เหลือของ audit (deploy `f37479c0-e318-4620-8040-81231df2d13e`, commit `85e7741`; ไม่มี migration)**: `app/book/page.tsx` ข้อความเทาในการ์ดค่าบริการ `#8c8c96` → `#6b6b75` (3 จุด), เลขเงินประกัน `text-amber-700` → `text-amber-800` (4.49:1 → ผ่าน), ตัวเลือก "ไม่ต้องการ (เข้าห้องตามเวลาเริ่มต้น)" → "ไม่ต้องการ", ย่อข้อความอธิบายเวลาเข้าจัดเตรียม (แก้คำว่า "ด้านบน" ที่อ้างปุ่มเดิมให้ตรงกับ dropdown) และ `text-pretty` กันข้อความตกบรรทัดเดียวบนมือถือ. สำรอง D1: `~/meeting_db_backups/meeting_db-before-deploy-20261124-203519.sql`. rollback: `npx wrangler rollback 65878711-2124-4eb5-b3a3-ec96837e4bcd`. ตรวจแล้ว: tsc, vitest 199/199, detector บน dev (desktop+390px) ไม่พบ finding เรื่องความเข้มสี/ตกบรรทัด, dropdown ไม่ถูกตัดที่ 320px+200%, prod ไฟล์ `/book` ชุดใหม่ (5/5 ครั้ง; ช่วงแรกหลัง deploy 1 ครั้งยังได้ไฟล์เก่า) , `/` `/book` `/status` `/stats` `/admin` และ `/api/availability` = 200, `/api/admin/bookings` ไม่มี cookie = 401. **ยังค้าง (ตัดสินใจไม่ทำ/ไม่ได้ขอ)**: ย้ายสี hex ไปตัวแปรแบรนด์ (ไม่ทำตอนนี้), ช่องเวลาเริ่ม/สิ้นสุดถูกตัดเลขที่ 320px + ตัวอักษร 200% (กรณีสุดโต่ง เสนอให้เรียงแถวเดียวถ้าต้องการ), การ์ดซ้อนการ์ด และปุ่ม/โลโก้ม่วงไล่ระดับ (สีแบรนด์โดยตั้งใจ)
- **ยังไม่ได้ตรวจ**: ส่งจองจริงครบทุกขั้นบน production, ป้ายวันหยุด/วันเข้าจัดเตรียมในหน้า admin และข้อความ LINE/Telegram จริง, หน้ามือถือ
- **ยังค้าง**: ฝ่ายกฎหมาย/ผู้รับผิดชอบตรวจถ้อยคำ PDPA ก่อนเรียกเป็นช่องทางทางการของมหาวิทยาลัย; ลิงก์ประกาศความเป็นส่วนตัวของมหาวิทยาลัย (ถ้ามี); ไม่ได้ทดสอบจองจริง 1 รายการก่อนประกาศใช้ (ควรทดลองแล้วลบด้วย superadmin)

---

## 🆕 งานล่าสุด (วันที่ 23 พฤศจิกายน 2569)

### เพิ่มเอฟเฟกต์เปลี่ยนหน้าในฟอร์มจอง (`755e97b`; deploy `32d45fb8`)

- CSS ล้วน (ไม่เพิ่ม dependency, ไม่แตะ logic/API/DB) ใน `app/globals.css` (บล็อก "transitions.dev motion" ท้ายไฟล์, มี `prefers-reduced-motion` ครบ): (1) `app/book/page.tsx` ขั้นตอนเลื่อนเข้าตามทิศ `t-step-enter` (`stepDir`, 250ms, opacity+translateX ไม่ใส่ blur) (2) banner ข้อผิดพลาดสั่น `t-shake` (`errorTick` ใช้ `key` ให้เล่นซ้ำทุกครั้งที่กด "ถัดไป") (3) ไอคอนในปุ่ม ถัดไป/ส่งคำขอจอง สลับด้วย `t-icon-in` (4) `app/book/success/page.tsx` ติ๊กถูกวาดเส้น `t-success-check` (`stroke-dasharray: 9` = ความยาว path ที่วัดได้ 8.49) (5) `app/components/AlertDialog.tsx` เปิดแบบ scale `t-modal-in` (เฉพาะตอนเปิด)
- ขอบเขต: เฉพาะ flow ผู้จอง + dialog กลาง; หน้าแอดมินไม่แก้; ไม่มี toast ในหน้าจองจึงข้าม
- ตรวจ: `npm test` 158/158, `tsc --noEmit` ผ่าน; dev: banner ได้ animation `t-input-shake`, คลาสอื่นรับค่าถูก, หน้า success ไม่มี console error; prod smoke หลัง deploy: `/` `/book` `/book?room=floor7` `/book/success` `/report` `/stats` = 200, `/api/admin/bookings` ไม่มี cookie = 401, HTML/CSS ที่ deploy มี `t-success-check` และ `t-step-in`; ผู้ใช้แจ้งว่าทดสอบผ่านแล้วก่อนสั่ง deploy
- ไม่มี migration; rollback: `npx wrangler rollback ee50eacc-007c-4621-bab6-66892c677d5d`
- **ยังไม่ได้ตรวจ**: ภาพการเคลื่อนไหวจริงจากฝั่งผู้ช่วย (แผงเบราว์เซอร์ซ่อนอยู่ นาฬิกาแอนิเมชันไม่เดิน ตรวจได้แค่สถานะสุดท้าย) — อาศัยผลทดสอบของผู้ใช้
- **ปรับความแรง (`69916bb`; deploy โดย CI `24cfbd2a-9900-4e57-bfad-6ebeee1d0a6a`)**: ผู้ใช้ทดสอบแล้วไม่เห็นเอฟเฟกต์เปลี่ยนขั้นตอน (ตรวจบน production ด้วย Chrome จริงว่าแอนิเมชันทำงาน แต่เบาเกินไป 8px/250ms) → `--page-slide-distance` 8px→24px, `--page-slide-dur` 250ms→300ms ใน `app/globals.css`; ใต้ `prefers-reduced-motion` ขั้นตอนยังจางเข้า 150ms (`t-step-fade`, ไม่เลื่อน) แทนการปิดทั้งหมด; เอฟเฟกต์อื่นไม่เปลี่ยน
- ตรวจ: `tsc` ผ่าน, `npm test` 158/158, dev (Chrome จริง) ขั้นใหม่เริ่ม opacity 0 / เลื่อน 24px แล้วไล่เข้าที่; CI ผ่านทั้ง 2 job; prod smoke: `/` `/book` `/book?room=floor7` `/book/success` `/report` `/stats` = 200, admin ไม่มี cookie = 401, CSS ที่ deploy มี `page-slide-distance:24px` และ `t-step-fade`; ไม่มี migration; rollback: `npx wrangler rollback ba07e4e8-f09f-4909-a18d-00c9d764d88d`
- **ยังไม่ได้ตรวจ**: โหมดลดการเคลื่อนไหวแบบเห็นสด (ยืนยันแค่ว่า rule อยู่ใน CSS); ผลบนมือถือจริงหลังปรับ
- ถ้ารู้สึกหน่วงหรือแรงเกินไป: ลด `--page-slide-distance` / `--page-slide-dur` ใน `app/globals.css`
- **จำนวนคนสำหรับอาหาร (`9d553e4`; deploy `78479490-b7de-4103-a647-933a52fc2d61`)**: แสดง "ผู้เข้าร่วม X + เจ้าหน้าที่ Y = รวม Z คน" ในหน้าสรุปจอง, หน้า admin, LINE Flex (2 จุด `lib/line-service.ts`) และ Telegram (`lib/telegram-service.ts`); ขั้นอาหารกลางวัน/ของว่างมีข้อความแนะนำ "รวมผู้เข้าร่วมและเจ้าหน้าที่ N คน"; แก้ข้อความใต้ช่องเจ้าหน้าที่ เป็น "(ไม่นับรวมความจุห้อง แต่ใช้คำนวณจำนวนอาหาร)"; ความจุห้องยังนับเฉพาะผู้เข้าร่วม, ไม่มี validation ใหม่, ไม่แก้ schema/API
- ตรวจ: `tsc` ผ่าน, `npm test` 158/158; prod smoke: `/` `/book` `/admin` = 200, `/api/admin/telegram` ไม่มี cookie = 401; ไม่มี migration; rollback: `npx wrangler rollback 24cfbd2a-9900-4e57-bfad-6ebeee1d0a6a`
- **ยังไม่ได้ตรวจ**: การแสดงผลบนหน้าจอจริง (ไม่ได้เปิด dev/browser), ข้อความ LINE/Telegram จริง
- **แก้บั๊กหน้าจอง 3 จุด (`5816d94`; deploy `a4d68622-a323-4edf-9484-7bafd5617103`)**: คำเตือนอาหารกลางวันไม่พอเทียบกับ ผู้เข้าร่วม+เจ้าหน้าที่ (เดิมเทียบแค่ผู้เข้าร่วม); validation ไม่ผ่านแล้วเลื่อนขึ้นไปที่แถบ error; หน้าสรุปแสดงชื่อผังโต๊ะภาษาไทย (`TABLE_LAYOUT_OPTIONS` ใน `app/book/page.tsx`); ไม่แก้ schema/API
- ตรวจ: `tsc` ผ่าน, `npm test` 158/158; dev: คำเตือนแสดง "52 คน แต่มีผู้เข้าร่วมและเจ้าหน้าที่ 55 คน", หน้าสรุป "ผังโต๊ะ: Theater (โรงละคร)", กดถัดไปตอนฟอร์มว่างเรียก `scrollTo({top:0,smooth})`; prod smoke: `/` `/book` `/stats` = 200, `/api/admin/bookings` ไม่มี cookie = 401; ไม่มี migration; rollback: `npx wrangler rollback 78479490-b7de-4103-a647-933a52fc2d61`
- **ยังไม่ได้ตรวจ**: การเลื่อนแบบ smooth ที่เห็นจริง (browser pane ไม่ animate smooth scroll); `next dev` ในเครื่อง `/api/availability` = 500 เพราะไม่มี Cloudflare context (มีอยู่เดิม)
- **ราคา/ข้อความค่าห้อง (`04cf8e3`; deploy `bc9410ef-8aca-4fe2-9603-9b5cb9c7382e`)**: น้ำเปล่า 600 mL 5 → 7 บาท (`FOOD_CATALOG.water600` ใน `lib/types.ts`; การจองเดิมเก็บ `unit_price` ไว้แล้ว ไม่เปลี่ยน); หน้าจอง (ขั้น 1 + สรุป) เขียนชัดว่าคิดค่าห้องเต็มวันแม้ใช้ครึ่งวัน และนอกเวลาราชการราคาเดียวกัน; ปรับตัวเลขคาดหวังใน tests phase1/phase2 ตามราคาใหม่
- ตรวจ: `tsc` ผ่าน, `npm test` 158/158; dev: ข้อความใหม่ทั้ง 2 จุดแสดง; prod smoke: `/` `/book` `/stats` = 200, `/api/admin/bookings` ไม่มี cookie = 401, bundle `/book` มีข้อความใหม่; ไม่มี migration; rollback: `npx wrangler rollback a4d68622-a323-4edf-9484-7bafd5617103`
- **ข้อมูลหน่วยงานภายนอก เฟส 1/3 (`d49b553`; migration `0011`; deploy `7b39acc3-c8d1-45f1-aa52-02b404843903`)**: แผนเต็มอยู่ใน `~/.claude/plans/yes-buzzing-tide-of-5f32ee81-a467-4636-90e6-2250013e7dee.md`
  - ฟอร์ม: ชื่อหน่วยงาน (บังคับที่ `POST /api/bookings`), อีเมล, ใบเสร็จ (ชื่อ/ที่อยู่/เลขผู้เสียภาษี 13 หลักตรวจ checksum/สาขา), เวลาเข้าจัดเตรียม (≤3 ชม. ก่อนเริ่ม, ≥06:00), อุปกรณ์งานพิธี 5 รายการ, อาหารพิเศษ (ฮาลาล/มังสวิรัติ/เจ + แพ้อาหาร), เวลาเสิร์ฟของว่างเช้า/บ่าย
  - กันห้องตั้งแต่ `COALESCE(setup_starts_at, starts_at)` ทั้ง conflict check และ `/api/availability`; รายงาน/สถิติยังใช้ `starts_at`
  - LINE/Telegram แสดงหน่วยงาน + เวลาจัดเตรียม/เสิร์ฟ + อาหารพิเศษ ไม่ส่งอีเมล/ที่อยู่/เลขภาษี; admin แสดงครบ (`lib/booking-extras.ts`)
  - backup ก่อน migrate: `~/meeting_db_backups/meeting_db-before-0011-20261124-143249.sql` (production มีการจอง 0 รายการ); ตรวจแล้วคอลัมน์ใหม่ครบ 9 คอลัมน์
  - ตรวจ: `tsc` ผ่าน, `npm test` 168/168 (phase14 ใหม่ 10 เคส); dev: กรอกครบ 5 ขั้น + validation + มือถือ 375px ไม่ล้น; prod smoke: `/` `/book` `/stats` `/admin` = 200, `/api/admin/bookings` ไม่มี cookie = 401, `/api/availability` = 200, POST ไม่มีชื่อหน่วยงาน = 400, bundle `/book` มีฟอร์มใหม่
  - rollback โค้ด: `npx wrangler rollback bc9410ef-8aca-4fe2-9603-9b5cb9c7382e` (คอลัมน์ 0011 ไม่ต้องลบ โค้ดเก่าไม่ใช้); rollback schema: `migrations/rollback/0011_rollback_external_org_fields.sql` (ลบข้อมูลถาวร)
  - **ยังไม่ได้ตรวจ**: การจองจริงบน production (ไม่ได้สร้างข้อมูลทดสอบ), ข้อความ LINE/Telegram จริง
  - **เหลือ**: เฟส 3 (`/status` + migration 0013) — ดูหัวข้อ "เฟส 3" ด้านล่างสำหรับสถานะล่าสุด
- **ปรับถ้อยคำเงื่อนไข/PDPA เป็น `2026-11-v2` (Q3; `095bac1`; **deploy `ab6fc194-091e-43da-aa0d-6bf1f303b63d` แล้ว** ไม่มี migration; rollback `npx wrangler rollback 26883618-40db-45ea-9656-32b3bf63f0be`; prod smoke: `/` `/book` `/status` `/stats` `/admin` = 200, admin ไม่มี cookie = 401, POST ไม่มี `accept_terms` = 400, bundle `/book` มีข้อความ PDPA v2)**: ตามที่ผู้ใช้ตอบ "ใช่" ทั้ง 7 ข้อ — เพิ่ม (1) ต้องแจ้งยกเลิกกับเจ้าหน้าที่พร้อมรหัสอ้างอิง นับวันจากวันที่เจ้าหน้าที่ได้รับแจ้ง (2) ต้องชำระเงินประกันภายในกำหนดที่เจ้าหน้าที่แจ้ง ไม่ชำระอาจถูกยกเลิก (ไม่ระบุจำนวนวัน) (3) ข้อหน่วยงานภายใน: ยกเว้นภายหลังตรวจสอบ ถ้าไม่ใช่ปรับเป็นอัตราปกติ (4) PDPA ระบุตรงๆ ว่าแจ้งเตือนเจ้าหน้าที่ผ่านกลุ่ม LINE/Telegram (แพลตฟอร์มภายนอก) แสดงชื่อ เบอร์ LINE ID รายละเอียดจอง ไม่ส่งอีเมล/ที่อยู่/เลขภาษี (5) ชื่อผู้เก็บข้อมูล + สิทธิของเจ้าของข้อมูล (6) ช่องติ๊ก PDPA เปลี่ยนจาก "ยินยอม" เป็น "รับทราบ"; ระยะเก็บข้อมูลเขียนกว้างๆ ไม่ระบุจำนวนปี. **ยังค้าง**: ช่องทางติดต่อ PDPA ที่เป็นทางการ (อีเมล/เบอร์/ลิงก์ประกาศของมหาวิทยาลัย) — ผู้ใช้ตอบ "ใช่" แต่ยังไม่ได้ส่งข้อมูล จึงใช้ถ้อยคำกลาง "แจ้งเจ้าหน้าที่ผู้ดูแลระบบจองห้องประชุม" แทนการเดาช่องทาง; ควรให้เจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล/ฝ่ายกฎหมายตรวจถ้อยคำสุดท้ายก่อนเปิดใช้. การจองที่ติ๊กก่อนหน้านี้เก็บ `terms_version=2026-11-v1`
- **สาขาใบเสร็จไม่บังคับ (`4a6f5f7`; deploy `0722ee77-590d-4a13-83cd-7ad3f14fa0a9` แล้ว; ไม่มี migration)**: ฟอร์มจองเปลี่ยนช่อง "สาขา" เป็นตัวเลือก 3 แบบ (สำนักงานใหญ่ / สาขา+เลขสาขา / ไม่มีสาขา) เริ่มต้นไม่เลือกแต่บังคับตอบ; `invoice.branch` ใน API เป็น optional/null → เก็บ NULL, หน้าแอดมิน/สรุปซ่อนวงเล็บเมื่อไม่มีค่า; ตรวจ: typecheck ผ่าน, tests 194/194, ลอง UI บน dev server แล้ว, prod smoke `/` `/book` = 200, admin ไม่มี cookie = 401; rollback `npx wrangler rollback ab6fc194-091e-43da-aa0d-6bf1f303b63d`
- **เฟส 3: หน้าเช็กสถานะ `/status` (`0b8d756`; migration `0013`; deploy `26883618-40db-45ea-9656-32b3bf63f0be`)**
  - **ขึ้นระบบแล้ว (24 พ.ย. 2569)**: backup `~/meeting_db_backups/meeting_db-before-0013-20261124-152049.sql` → `d1:migrate:remote` (0013 ✅ ตาราง `status_lookup_attempts` มีแล้ว) → `npm run deploy`; **ยังไม่ได้ push**. prod smoke: `/` `/book` `/status` `/status?code=…` `/stats` `/admin` `/book/success` = 200; lookup รูปแบบผิด = 400; รหัสไม่มีจริง = 404 (ข้อความเดียวกับเลขท้ายผิด) และตัวนับเขียนลง D1 จริงเป็น `ip:<hash>` + `code:<รหัส>` (ไม่มี IP ดิบ); `/api/admin/bookings` ไม่มี cookie = 401; POST จองไม่มี `accept_terms` = 400. rollback โค้ด: `npx wrangler rollback dee6f8bb-72d8-46f8-bf20-14ebd0e4f722`; rollback schema: `migrations/rollback/0013_rollback_status_lookup_attempts.sql` (ลบแค่ตัวนับ)
  - **ยังไม่ได้ตรวจ**: ค้นหาสำเร็จกับการจองจริง (production ยังไม่มีการจอง), การได้ 429 จริงบน Cloudflare, ล็อกอินแอดมินสำเร็จหลังแก้ secret
  - **รอบทดสอบจริงบน production (24 พ.ย. 2569)**: จอง `BK-202611-CXEC` (+`-D2`) 2 วัน 8–9 ธ.ค. 2569 หอประชุมชั้น 2 ประเภทภายใน กรอกฟิลด์ใหม่ครบ (เบอร์ทดสอบ `0800001234`) ผ่าน `POST /api/bookings` → 200; ตรวจ D1 (อ่านอย่างเดียว): ทั้ง 2 แถวมี `terms_version=2026-11-v1` + `terms_accepted_at` เดียวกัน, หน่วยงาน/อีเมล/ใบเสร็จ/อาหารพิเศษ/เวลาเสิร์ฟครบ, เวลาเข้าจัดเตรียมเลื่อนตามวัน, ค่าห้อง/ประกัน 0 (ภายใน), อาหาร 750/วัน; `line_notifications` = `sent` 1 แถว. `/status`: รหัสวันแรก/วันที่ 2 (ตัวพิมพ์เล็กได้) + `1234` = 200 ยอดอาหารรวม 1,500, เลขท้ายผิด = 404, ไม่มีข้อมูลส่วนบุคคลใน response, ผิดซ้ำ → 429 ที่ครั้งที่ 9 (นับรวม 2 ครั้งผิดก่อนหน้า) และถูกบล็อกแม้ข้อมูลถูกต้อง
  - **ผู้ใช้ยืนยัน (24 พ.ย. 2569): ทดสอบส่วนที่ต้องล็อกอินผ่านแล้ว** (LINE/Telegram, `/admin`, เปลี่ยนประเภทงาน, อนุมัติ) — ตรวจ production (อ่านอย่างเดียว) หลังผู้ใช้ทดสอบ: `bookings` = 0 แถว แปลว่า `BK-202611-CXEC` ถูกลบแล้ว พร้อมรับการจองจริง
  - (บันทึกเดิมก่อนผู้ใช้ทดสอบ) **รายการทดสอบนี้ยังค้างอยู่บน production (สถานะ pending กันห้อง 8–9 ธ.ค.)**: ผู้ใช้ต้องตรวจ LINE/Telegram, ล็อกอิน `/admin` ทดสอบเปลี่ยนประเภทงาน (internal → seminar ต้องได้ค่าห้อง 15,000×2 + ประกัน 7,500), อนุมัติ, ยกเลิก แล้วลบด้วย superadmin
  - (บันทึกก่อน deploy ด้านล่าง ใช้อ้างอิง)
  - `migrations/0013_add_status_lookup_attempts.sql` (ตารางนับครั้งที่ค้นหาผิด; rollback `migrations/rollback/0013_rollback_status_lookup_attempts.sql` ลบแค่ตัวนับ ไม่มีข้อมูลการจอง)
  - `POST /api/bookings/status-lookup` (`lib/status-lookup.ts`): รับ `{code, phone_last4}`; รหัสผิด/เลขท้ายผิดตอบข้อความเดียวกัน (404); รูปแบบผิด 400 (ไม่นับ); **นับเฉพาะครั้งที่ผิด** จำกัด 10 ครั้ง/15 นาที/IP (เก็บ SHA-256 ของ IP ไม่เก็บ IP ดิบ) และ**เพิ่มจำกัด 30 ครั้ง/15 นาที/รหัสการจอง** (กัน brute-force 10,000 ค่าจากหลาย IP — ไม่อยู่ในแผนเดิม) เกินแล้ว 429 + `Retry-After`; ตอบเฉพาะสถานะ/ห้อง/วัน-เวลา/ยอดเงิน/ชื่อกิจกรรม/เหตุผลไม่อนุมัติ (ไม่ส่งชื่อ เบอร์ อีเมล LINE ข้อมูลใบเสร็จ หน่วยงาน ชื่อโครงการ เหตุผลยกเลิก)
  - หน้า `app/status/page.tsx` (เติมรหัสจาก `?code=`, กันกดซ้ำ/ผลตอบกลับเก่า), ลิงก์ใน header (`app/layout.tsx`) และหน้าจองสำเร็จ; ไม่ได้เพิ่มลิงก์ในหน้าแรกเพราะ header แสดงทุกหน้า
  - ตรวจ: `tsc` ผ่าน, `npm test` 193/193 (phase17 ใหม่ 9 เคส); dev: เติมรหัสจาก URL, ช่องเลขท้ายกรองเฉพาะตัวเลข, ปุ่ม disabled จนกรอกครบ, มือถือ 375px ไม่ล้น, ปุ่ม/ช่องสูง 44px (dev ไม่มี D1 จึงเห็นเฉพาะข้อความ error ทั่วไป)
  - **ยังไม่ได้ตรวจ**: การค้นหาจริงบน production (ต้องมีการจองจริง/ทดสอบ), การนับ IP บน Cloudflare จริง (`cf-connecting-ip`)
- **แก้ช่องโหว่ session secret (24 พ.ย. 2569; deploy `dee6f8bb-72d8-46f8-bf20-14ebd0e4f722`)**: ก่อนแก้ `lib/auth.ts` ใช้ secret ที่ฝังในซอร์สเสมอ (ไม่เคยอ่าน `SESSION_SECRET` ที่ตั้งไว้บน production) — พิสูจน์แล้วว่าคุกกี้ superadmin ที่ปลอมด้วย secret นั้นได้ 200 จาก `/api/admin/bookings` บน production ก่อน deploy; หลังแก้: ลำดับ secret = อาร์กิวเมนต์ > Cloudflare env `SESSION_SECRET` > ค่า dev (เฉพาะ non-production); production ที่ไม่มี secret จะ**ไม่ยอมเซ็น/ตรวจ** (fail closed). ผล: คุกกี้ปลอมได้ 401 ทุก endpoint (`/api/admin/me|users|bookings|settings`), ล็อกอินผิดได้ 401 (ไม่ 500); **แอดมินทุกคนถูกล็อกเอาต์ 1 ครั้ง**; tests 184/184 (phase16 ใหม่ 4 เคส). **ยังไม่ได้ตรวจ**: ล็อกอินสำเร็จจริงบน production (ต้องให้ผู้ใช้ล็อกอินหนึ่งครั้งเพื่อยืนยันว่า `SESSION_SECRET` อ่านได้และเซ็นได้) — ถ้าล็อกอินไม่ได้ ให้ `npx wrangler rollback 5ccb6c47-c28d-4a06-9aa0-09c736df886c`. ข้อสังเกต: ค่า `SESSION_SECRET` บน production ไม่เคยถูกใช้มาก่อน ไม่ทราบความแข็งแรง/ไม่เคยถูกเปิดเผย; แนะนำตั้งใหม่เป็นสุ่มยาว ≥32 ตัวอักษร (`npx wrangler secret put SESSION_SECRET`)
- **เฟส 2: เงื่อนไข/PDPA + ประชุมภายใน + admin เปลี่ยนประเภทงาน (`a163664`; migration `0012`; deploy `5ccb6c47-c28d-4a06-9aa0-09c736df886c`)**
  - **ขึ้นระบบแล้ว (24 พ.ย. 2569)**: backup `~/meeting_db_backups/meeting_db-before-0012-20261124-144640.sql` → `d1:migrate:remote` (0012 ✅, คอลัมน์ `terms_accepted_at`/`terms_version` มีครบ, production มีการจอง 0 รายการ) → `npm run deploy`; **ยังไม่ได้ push** (push `main` จะทำให้ CI deploy ซ้ำ)
  - prod smoke: `/` `/book` `/stats` `/admin` `/book/success` `/api/availability` = 200; `/api/admin/bookings` และ `PATCH /api/bookings/x/meeting-type` ไม่มี cookie = 401; POST `{}` = 400 (ชื่อหน่วยงาน), POST มีหน่วยงานแต่ไม่มี `accept_terms` = 400 (เงื่อนไข); bundle `/book` มีข้อความเงื่อนไขใหม่
  - rollback โค้ด: `npx wrangler rollback 7b39acc3-c8d1-45f1-aa52-02b404843903` (คอลัมน์ 0012 ไม่ต้องลบ โค้ดเก่าไม่ใช้); rollback schema: `migrations/rollback/0012_rollback_terms_acceptance.sql` (ลบข้อมูลถาวร)
  - (สถานะก่อน deploy ด้านล่างเป็นบันทึกเดิม ใช้อ้างอิงเท่านั้น)
  - `migrations/0012_add_terms_acceptance.sql` (+`terms_accepted_at`, `terms_version` ว่างได้) rollback: `migrations/rollback/0012_rollback_terms_acceptance.sql`; ข้อความเงื่อนไข/PDPA ร่างอยู่ใน `lib/terms.ts` (`TERMS_VERSION`, ผู้ใช้แก้ถ้อยคำเองได้ ต้อง bump เวอร์ชันเมื่อแก้)
  - `POST /api/bookings` ต้องมี `accept_terms === true` (ไม่ผ่าน = 400) แล้ว server บันทึกเวลา+เวอร์ชันเอง (ไม่เชื่อค่าจาก client) ทุกแถวของการจองหลายวัน; ขั้น 5 มีช่องติ๊ก 2 ช่อง (เงื่อนไข, PDPA) ปุ่มส่งถูก disable จนติ๊กครบ และไม่เก็บค่าติ๊กใน draft sessionStorage
  - ตัวเลือก "หน่วยงานภายในมหาวิทยาลัย (ฟรี — ต้องผ่านการตรวจสอบ)" + คำเตือนปรับเป็นอัตราปกติ; ชื่อหน่วยงานยังบังคับ
  - `PATCH /api/bookings/[id]/meeting-type` (`updateBookingMeetingType` ใน `lib/booking-service.ts`): admin/superadmin เท่านั้น (staff 403), เฉพาะ `pending` (ไม่งั้น 409), คำนวณค่าห้อง/เงินประกันใหม่ทุกวันของกลุ่ม (ประกันอยู่วันแรกวันเดียว), บันทึก `booking_status_history` (pending→pending + เหตุผล); UI: ตัวเปลี่ยนประเภทงานใน modal รายละเอียดของ `app/admin/page.tsx` + แสดงเวลา/เวอร์ชันที่ยอมรับเงื่อนไข
  - ตรวจ: `tsc` ผ่าน, `npm test` 180/180 (phase15 ใหม่ 12 เคส; แก้ payload ของเทสต์เดิม 6 ไฟล์ให้มี `accept_terms: true`); dev: ขั้น 5 ช่องติ๊กเริ่มว่างแม้ draft มี true, ปุ่มส่ง disabled จนติ๊กครบ, มือถือ 375px ไม่ล้น, ช่องติ๊กสูง 44px
  - **ยังไม่ได้ตรวจ**: modal admin + ตัวเปลี่ยนประเภทงานบนหน้าจอจริง (dev ไม่มี D1/ล็อกอิน ตรวจผ่าน API test เท่านั้น), การจองจริงบน production
  - (เสร็จแล้ว) ลำดับที่ใช้: backup D1 → ขออนุมัติ → `d1:migrate:remote` → `deploy` (ต้อง migrate ก่อน deploy เสมอ เพราะโค้ดใหม่ INSERT คอลัมน์ 0012)
- **เรื่อง CI**: ทุกการ push ขึ้น `main` ทำให้ CI deploy ใหม่ (Version ID เปลี่ยน) แม้เป็น commit เอกสาร — commit เอกสารล้วนให้ใส่ `[skip ci]` ในข้อความเพื่อไม่ให้ deploy ซ้ำ
- **push แล้ว** (`aeee024..85640e5`): CI `.github/workflows/deploy.yml` ผ่านทั้ง Test & Quality Gate และ Deploy แล้ว deploy ซ้ำด้วยโค้ดเดียวกัน → Version บน production เป็น `ba07e4e8-f09f-4909-a18d-00c9d764d88d` (แทน `32d45fb8` ที่ deploy จากเครื่อง); rollback ที่ใช้ได้: `npx wrangler rollback 32d45fb8-f351-466b-9fa6-0c6bf7134190` (โค้ดเดียวกัน) หรือ `ee50eacc-007c-4621-bab6-66892c677d5d` (ก่อนเพิ่มเอฟเฟกต์)

### จัดรูปแบบข้อความ Telegram เป็นหมวด + แก้ชื่ออาคารห้อง (`7b241df`, `8e0a164`; deploy `9fce2228`, `ee50eacc`)

- `lib/telegram-service.ts`: `pendingText` / `approvedText` แบ่งเป็นหมวด `📋 การจอง` / `🧾 ค่าใช้จ่าย` / (`🛠️ การเตรียมงาน` เฉพาะข้อความรออนุมัติ) / `👤 ติดต่อ`; รายการอาหารรายวัน (เมนูต่างกัน) เยื้องเป็น `•` ใต้ป้าย `🍽️ อาหาร/เครื่องดื่ม:`; ยังเป็น plain text (ไม่มี parse_mode); ลบ `headerLines` ที่ไม่ได้ใช้; ข้อความอนุมัติยังไม่มีลิงก์ `/admin` (ตั้งใจ ยังไม่ได้ตัดสิน)
- `lib/line-service.ts` `ROOM_NAMES` (ใช้ร่วมกับ LINE + Telegram): `floor2` = `หอประชุมชั้น 2 (อาคารปฏิบัติการอาหารนานาชาติ)`, `floor7` = `ห้องประชุมชั้น 7 (อาคารประถมศึกษา)` (ชื่อเต็ม ผู้ใช้เป็นผู้ระบุ แทน "อาคารศูนย์วิทยาศาสตร์ฯ"/"อาคารเฉลิมพระเกียรติฯ"); หน้าเว็บ/DB ไม่แสดงชื่ออาคาร จึงไม่แก้
- ตรวจ: `npm test` 158/158, `tsc --noEmit` ผ่าน; prod smoke หลัง deploy: `/` `/book` `/report` `/stats` = 200, `/api/admin/bookings` ไม่มี cookie = 401; ไม่มี migration; rollback: `npx wrangler rollback 9fce2228-8844-4a14-a088-9ce97accdbe0` (ก่อนแก้ชื่ออาคาร) หรือ `npx wrangler rollback 636bb1d2-e42b-4bb6-805b-84745c10047f` (ก่อนแก้ข้อความ Telegram)
- **ยังไม่ได้ตรวจ**: การแสดงผลข้อความจริงใน Telegram/LINE หลัง deploy (ไม่มีข้อความที่ส่งออกถูกเก็บใน DB ให้ตรวจ) และข้อความอนุมัติรูปแบบใหม่ยังไม่เคยถูกส่งจริง
- **ข้อมูลทดสอบบน production**: ระหว่างงานนี้ผู้ใช้จองทดสอบ `BK-202611-HYKE` (+`-D2`, `-D3`) ห้อง `floor7` (พบสถานะ `pending` ตอนตรวจ 18:4x); เมื่อสั่งลบ ตรวจ production (อ่านอย่างเดียว) พบ `bookings`/`booking_items`/`booking_status_history`/`notifications`/`line_notifications` = 0 ทั้งหมด (ผู้ใช้ลบเองจาก `/admin` ก่อนแล้ว) จึงไม่ได้รันคำสั่งลบเอง; สำรอง D1 ไว้ก่อน (ตอนที่ลบไปแล้ว ไม่มีข้อมูลการจอง) ที่ `~/meeting_db_backups/meeting_db-before-delete-HYKE-20261123-184618.sql` (นอก repo); ไม่ทราบว่าผู้ใช้อนุมัติก่อนลบหรือไม่ จึง**ยังไม่ยืนยันว่าข้อความอนุมัติรูปแบบใหม่แสดงผลถูกต้องจริง**

### ปรับหน่วยนับในรายงานรายเดือน + คำเตือนจำนวนอาหาร (`5b35326`, deploy `636bb1d2`)

- ตรวจข้อมูลรายการ `BK-202611-A74F` (ทดสอบ 3 วัน 24–26 พ.ย. ยอด 90,350) แล้วตัวเลขตรงกันทั้งหน้าสรุปและรายงาน; แก้ 3 จุดตามที่ตกลง: (1) `MonthlyReportSheet.tsx` ข้อ 7 แสดง "N คำขอ (รวม M วัน)" ให้ตรงกับข้อ 1–3 ซึ่งนับตามกลุ่มการจอง, (2) แถวรวมผู้เข้าร่วมในตารางหน้า 2 ต่อท้าย "คน-วัน", (3) `app/book/page.tsx` ขั้นอาหารกลางวัน แสดงคำเตือนสีเหลืองแบบไม่บังคับเมื่ออาหารที่เลือกรองรับน้อยกว่าผู้เข้าร่วม (โต๊ะจีน = 8 คน, บูธ = 50 คน)
- ไม่แก้ (ตกลงแล้ว): จำนวนอาหารเป็นค่าที่ผู้จองกรอกเอง, รายงานรวมรายการอนุมัติที่ยังไม่ถึงวัน, เงินมัดจำเก็บที่แถววันแรกของการจองข้ามเดือน
- ตรวจ: `npm test` ผ่าน 158/158, `npm run typecheck` ผ่าน; prod smoke: `/` `/book` `/report` `/stats` = 200, `/api/admin/bookings` ไม่มี cookie = 401; ไม่มี migration; rollback `npx wrangler rollback 66f296cf-d67c-4eaa-a835-e4819749c8be`
- **ลบรายการทดสอบแล้ว**: `BK-202611-A74F` (+`-D2`, `-D3`) ออกจาก production D1 หลังผู้ใช้สั่ง "ลบเลย" — สำรองก่อนลบที่ `~/meeting_db_backups/meeting_db-before-delete-A74F-20261123-161600.sql` (นอก repo) แล้วลบแถวลูกตาม id ทั้ง 3 (`line_notifications` 2, `notifications` 2, `booking_status_history` 2, `booking_items` 3) และ `bookings` 3; ตรวจซ้ำ: เหลือ 0 แถว, ไม่มี `booking_items` กำพร้า, การจองอนุมัติเดือน พ.ย. 2569 = 0
- ยังไม่ได้เปิดหน้าเว็บตรวจคำเตือนอาหารด้วยตา (ตรวจแค่ typecheck/test และ deploy สำเร็จ)

### ทดสอบจองจริงบน production ก่อนเปิดใช้ (`d3d454f`, deploy `66f296cf`)

- หน้า success ระบุ "ติดต่อกลับภายใน 1 วันทำการ"; deploy `66f296cf-d67c-4eaa-a835-e4819749c8be`; rollback `npx wrangler rollback 1258fb68-a53f-46d2-b304-acab15282cea`
- ทดสอบผ่านหน้าเว็บ production จริง: จอง 3 วัน (1–3 ธ.ค. 2569) หอประชุมชั้น 2 เมนูต่างกันรายวัน รหัส `BK-202611-PAB2` (ชื่อ "ทดสอบระบบก่อนเปิดใช้ (ลบทิ้ง)") → หน้า success ยอดรวม 47,500 (ห้อง 45,000 + อาหาร 2,500, ประกัน 7,500 ครั้งเดียว) ตรงกับที่คำนวณ
- ตรวจ DB (อ่านอย่างเดียว): 3 แถว day 1/2/3 อาหาร 1,500/1,000/0, ค่าห้อง 15,000 ทุกวัน, ประกัน 7,500 เฉพาะวัน 1; `line_notifications` = `sent` 1 แถว attempts 1 ไม่มี error (LINE API รับข้อความ) — **ผู้ใช้ยืนยันแล้ว (23 พ.ย. 2569): ข้อความเข้ากลุ่ม LINE และ Telegram ครบและเนื้อหาถูกต้อง**
- **ผู้ใช้ทดสอบต่อจาก /admin แล้วผ่าน (23 พ.ย. 2569)**: อนุมัติ (ข้อความอนุมัติเข้า LINE/Telegram) → ยกเลิก → ลบ `BK-202611-PAB2`; ตรวจ DB production อ่านอย่างเดียว หลังลบ: `bookings`/`booking_items`/`line_notifications`/`notifications` = 0 ทั้งหมด (สะอาด พร้อมรับการจองจริง)
- **นโยบายสำรองข้อมูล**: D1 มี Time Travel (point-in-time restore, `wrangler d1 time-travel info meeting_db`; ระยะเก็บตามแพ็กเกจ Cloudflare) → ไม่บังคับมีผู้สำรองรายสัปดาห์; ให้ `wrangler d1 export meeting_db --remote --output ~/meeting_db_backups/...` (นอก repo) ก่อนทำ migration หรือแก้ข้อมูลจำนวนมากทุกครั้ง และอาจ export รายเดือนเก็บไว้เพิ่มเติมได้ตามต้องการ

### เตรียมเปิดใช้จริง: ตรวจ production + แก้ปุ่มบนมือถือ (`455adab`)

- สถานะ production ที่ตรวจ (อ่านอย่างเดียว): `bookings` = 0 แถว (ยังไม่เคยมีการจองจริง), `line_notify_enabled=1` แต่ `line_notifications` ส่งสำเร็จ 0 ครั้ง (**LINE ยังไม่เคยพิสูจน์ end-to-end**), `telegram_notify_enabled=1`, ผู้ดูแล 4 บัญชี (`chookait` superadmin, `pathaithep`/`nathlada` admin, `kamonchanok` staff)
- แก้: ช่องจำนวนอุปกรณ์สูง 32→44px + checkbox 16→20px (`app/book/page.tsx`); ตรวจขั้น 2–5 บนมือถือ 375px ไม่มีปุ่ม/ช่องเล็กกว่า 44px และไม่ overflow; `npm test` 158/158, `tsc` ผ่าน; deploy `1258fb68-a53f-46d2-b304-acab15282cea`; ไม่มี migration; Rollback: `npx wrangler rollback` ไป `f721f563-cf2e-4926-a50e-6417a70a381e`
- สำรอง D1 ก่อนเปิดใช้: `~/meeting_db_backups/meeting_db-before-golive-20261123-153052.sql` (นอก repo มีข้อมูลส่วนบุคคล/แฮชรหัสผ่าน)
- **ก่อนเปิดใช้ยังค้าง**: (1) ผู้ใช้แจ้งกลุ่ม LINE/Telegram ว่าจะมีข้อความทดสอบ แล้วให้ทดสอบจองจริง 1 รอบบน production (จองหลายวัน เมนูต่างกัน → ตรวจ LINE+Telegram → อนุมัติ → ลบรายการทดสอบ) (2) ผู้ใช้รีเซ็ตรหัสผ่านบัญชี `kamonchanok` ผ่านหน้า admin และลบไฟล์ `stafft*.txt` (3) ผู้ใช้ระบุกรอบเวลาตอบกลับสำหรับหน้า success (4) กำหนดผู้สำรอง D1 รายสัปดาห์

### ปรับส่วนเลือกวันที่/เวลาในฟอร์มจอง (`cbf14a2`)

- ปฏิทิน "ถึงวันที่" เลือกได้เฉพาะ วันเริ่ม ถึง วันเริ่ม+4 (`ThaiDatePicker` มี prop `maxDate` ใหม่); ย้ายวันเริ่มแล้ววันสิ้นสุดเกินช่วง ระบบดึงกลับเอง
- แถบ "วันที่เลือก" ที่ซ้ำช่อง → แสดงวันในสัปดาห์ (เสาร์/อาทิตย์สีส้ม); ช่องติ๊กจองหลายวันย้ายไปใต้ช่องวันที่ทั้งสอง + กล่องสรุปเดียว (จำนวนวัน ค่าห้อง เงินประกันครั้งเดียว)
- ช่องเวลาเป็น select ทุก 30 นาที 06:00–22:00 แบบ 24 ชม. (ค่ายังเป็น `HH:mm` → ตรวจเวลา/ราคา/API ไม่เปลี่ยน)
- ตรวจ: `npm test` 158/158, `tsc` ผ่าน, ปฏิทิน/clamp/ตัวเลือกเวลาบน dev, มือถือ 375px ไม่ overflow; deploy `f721f563-cf2e-4926-a50e-6417a70a381e`; ตรวจ production อ่านอย่างเดียว (หน้าหลัก/book/success/stats 200, admin ไม่มี cookie 401, bundle `/book` มีข้อความใหม่)
- ไม่มี migration; Rollback: `npx wrangler rollback` ไป `e010a7fd-caa7-4a66-bd55-4a5e4c6996f8`
- ยังไม่ได้ทำ: ทำเครื่องหมายวันที่ห้องไม่ว่างในปฏิทิน (ต้องดึง `/api/calendar`)

### เมนูอาหารแยกรายวันสำหรับจองหลายวัน + ปรับข้อความ (`5701af8`)

- จองหลายวันเลือก "กำหนดเมนูแยกแต่ละวัน" ได้ (ค่าเริ่มต้นปิด = เมนูเดียวกันทุกวัน); API `POST /api/bookings` รับ `items_by_day?: BookingInputItem[][]` (ความยาว = `days`, ใช้เฉพาะหลายวัน); ไม่ส่ง = ใช้ `items` ซ้ำทุกวันเหมือนเดิม; ราคามาจาก `FOOD_CATALOG` ฝั่ง server เท่านั้น
- ไม่มี migration/สคีมาใหม่ (แต่ละวันเป็นแถวของตัวเองอยู่แล้ว); ยอดอาหารกลุ่ม = ผลรวมทุกวัน (`attachGroupMenus` ใน `lib/line-service.ts`, helper ฝั่ง client `lib/day-menu.ts`) ใน admin / LINE / Telegram / หน้า success
- ข้อความ: เงินประกัน = "50% ของค่าห้อง 1 วัน (คิดครั้งเดียว)"; เตือนเมื่อช่วงวันคร่อมเสาร์-อาทิตย์; หน้า success มีกล่อง "ขั้นตอนต่อไป"
- ตรวจ: `npm test` 158/158, `tsc` ผ่าน, ฟอร์ม 3 วัน (เมนูต่างกัน) ยอดอาหาร 2,500 / รวม 47,500 บน dev, มือถือ 375px ไม่ overflow; deploy `e010a7fd-caa7-4a66-bd55-4a5e4c6996f8`; ตรวจ production อ่านอย่างเดียว (หน้าหลัก/book/success/stats 200, admin ไม่มี cookie 401, bundle `/book` มีข้อความใหม่)
- ยังไม่ได้ทดสอบ: ส่งคำขอจองจริงบน production, หน้า admin/ข้อความ LINE ในเบราว์เซอร์
- Rollback: `npx wrangler rollback` ไป `24b4d47a-2cad-48bc-bf6e-880b877be850` (ไม่มี migration ที่ต้องย้อน; แถวที่สร้างด้วยเมนูรายวันยังอ่านได้ด้วยโค้ดเก่า แต่ยอดอาหารกลุ่มจะแสดงเป็น "วันแรก × จำนวนวัน")

### Deploy โค้ดที่ merge กับงาน LINE ของ remote (`ce38d33`)

- ที่มา: deploy `94037618` / `ad3a94c1` สร้างจากเครื่องที่ยังไม่มี commit `1726fa1`/`7cbad55` (แก้ LINE Flex อุปกรณ์ + wrap ชื่อ/เบอร์) ทำให้ production ขาดงานนั้น; push ถูกปฏิเสธ จึง merge `origin/main` (ชนเฉพาะ `handoff.md`) แล้ว deploy ใหม่
- ตรวจ: `tsc` exit 0, `npm test` 147/147, `next build` exit 0; deploy `24b4d47a-2cad-48bc-bf6e-880b877be850`; ตรวจ production อ่านอย่างเดียว (หน้าหลัก/API 200, admin ไม่มี cookie 401, `days=9` 400)
- ไม่มี migration ใหม่; Rollback: `npx wrangler rollback` ไป `ad3a94c1-f5e7-472f-855d-e9913a5d544d`

### แก้เงินประกันจองหลายวันให้คิดครั้งเดียว (`94e0a02`)

- ข้อตกลง: เงินประกัน = เงินประกันของ 1 วัน ครั้งเดียว (ไม่คูณจำนวนวัน) ค่าห้องและอาหารยังคูณตามจำนวนวัน
- เก็บ `deposit_thb` ที่แถววันแรกเท่านั้น (วันอื่น = 0) → รายงานรายเดือนที่ `SUM(deposit_thb)` ได้ยอดถูกต้องโดยไม่แก้สูตร; ฟอร์ม/หน้าสำเร็จ/แอดมิน/ข้อความ LINE-Telegram แสดง "เงินประกัน ฿X (ครั้งเดียว)"
- ไม่มี migration; ตอน deploy ตาราง `bookings` บน production ว่าง 0 แถว จึงไม่มีข้อมูลเก่าต้องแก้ (การจองหลายวันที่สร้างก่อน `94e0a02` จะมีประกันทุกแถว)
- ตรวจสอบ: `npm test` 147/147, typecheck, `next build` ผ่าน (เทสต์ 12.1, 12.23, 12.26 ล้มก่อนแก้ตามคาด); ฟอร์ม 3 วัน (floor2) แสดง ค่าห้อง 45,000 / ประกัน 7,500 ครั้งเดียว; deploy `ad3a94c1-f5e7-472f-855d-e9913a5d544d`; ตรวจ production แบบอ่านอย่างเดียว (หน้าหลัก API 200, admin ไม่มี cookie 401, `days=9` 400)
- Rollback: `npx wrangler rollback` ไป `94037618-4be1-4aba-9524-0b4dde95465e`

### จองหลายวันต่อเนื่อง + เวลา 06:00–22:00 + ข้อความ LINE/Telegram (`33b17ab`, `cac4ea5`)

- **พฤติกรรม**: จองได้ 1–5 วันติดกัน ใช้เวลาเดิมทุกวัน (รวมเสาร์-อาทิตย์) ชนวันใดวันหนึ่ง = ปฏิเสธทั้งกลุ่ม; อนุมัติ/ยกเลิก/ลบทำทั้งกลุ่มเท่านั้น (ไม่มียกเลิกรายวัน)
- **ข้อมูล**: 1 แถวต่อวัน เชื่อมด้วย `booking_group_id` (= id แถววันแรก), `day_index`, `days_total` (migration `0010_add_multi_day_booking.sql`; rollback `migrations/rollback/0010_rollback_multi_day_booking.sql`) แถวเดิมเป็นค่าเริ่มต้น `NULL/1/1` = วันเดียว
- **รหัสการจอง**: `booking_code` เป็น UNIQUE จึงเก็บ `BK-…-AB12`, `BK-…-AB12-D2`, … (แสดงรหัสหลักด้วย `baseBookingCode()`); `request_key` วันถัดไปเป็น `<key>#N`
- **ราคา**: ค่าห้อง/ประกัน/อาหารเก็บ "ต่อวัน" ทุกแถว (อาหารคัดลอกทุกวัน จำนวน = ต่อวัน) ยอดกลุ่ม = ยอดวันแรก × `days_total` (แอดมิน, หน้าสำเร็จ, ข้อความ LINE/Telegram)
- **เวลา**: เลือกได้ 06:00–22:00 (ต้องอยู่วันเดียวกัน); นอก 08:30–16:30 แสดงป้าย "นอกเวลาราชการ" ไม่คิดค่าเพิ่ม เจ้าหน้าที่ตัดสินตอนอนุมัติ
- **ข้อความ**: `formatBookingSchedule`, `formatMultiDayFeeLine`, `formatCateringText`, `groupFoodTotal` ใน `lib/line-service.ts` (ใช้ร่วม LINE Flex + Telegram); การจองวันเดียวข้อความเหมือนเดิม
- **สถิติ/รายงาน**: นับ 1 การจองต่อกลุ่ม (`COUNT(DISTINCT COALESCE(booking_group_id,id))`) ชั่วโมง/เงินรวมรายวัน; อัตราการใช้ห้องแสดงสูงสุด 100%
- **ตรวจสอบ**: `npm test` 147/147 (+35), `npm run typecheck`, `next build` ผ่าน; ตรวจ UI ฟอร์ม (เดสก์ท็อป + 375px) ด้วย browser
- **ขึ้นระบบ**: สำรอง D1 remote ไว้ที่ `~/meeting_db_backups/meeting_db-before-0010-20261123-133521.sql` (นอก repo มีข้อมูลส่วนบุคคล) → `wrangler d1 migrations apply meeting_db --remote` (0010 ✅) → `npm run deploy` Version `94037618-4be1-4aba-9524-0b4dde95465e`
- **ตรวจ production (อ่านอย่างเดียว)**: `/`, `/book`, `/book/success`, `/api/calendar`, `/api/stats` = 200; `/api/admin/bookings` และ `PATCH /api/bookings/x/status` ไม่มี cookie = 401; POST `days=9` = 400 "จองต่อเนื่องได้ไม่เกิน 5 วัน"; ตอนขึ้นระบบตาราง `bookings` ใน production มี 0 แถว
- **ยังไม่ได้ทดสอบ**: การส่ง LINE/Telegram จริงของการจองหลายวัน (ไม่ได้สร้างการจองทดสอบบน production เพื่อไม่ให้ข้อความเข้ากลุ่มจริง), เส้นทางแข่งกันจองพร้อมกันที่ต้องลบแถวที่เพิ่งแทรก (`createMultiDayBooking`) ไม่มีเทสต์ครอบคลุม
- **Rollback**: redeploy เวอร์ชันก่อนหน้า `b64b2a4b-31ae-49ac-8b84-dbb20b87ec7d` (`npx wrangler rollback`) คอลัมน์ใหม่มีค่าเริ่มต้น โค้ดเก่าใช้งานต่อได้ ไม่ต้องรัน rollback SQL; ถ้ามีการจองหลายวันแล้วห้ามรัน rollback SQL ก่อนจัดการแถว `day_index > 1`

## วันที่ 14 พฤศจิกายน 2569

### ปรับปรุง LINE Flex Message (Approved) เพิ่มข้อมูลอุปกรณ์และ wrap ชื่อ/เบอร์โทร (`7cbad55`)

- **เป้าหมาย**: ให้ข้อความแจ้งเตือนเมื่ออนุมัติการจอง (Approved) แสดงข้อมูลอุปกรณ์ครบถ้วนเพื่อให้เจ้าหน้าที่โสตทัศนูปกรณ์และฝ่ายอาคารเตรียมห้องได้ทันที และแยกบรรทัดชื่อ-เบอร์โทรพร้อม `wrap: true` เพื่อไม่ให้ถูกตัด
- **แก้ที่**: `lib/line-service.ts` ฟังก์ชัน `buildLineFlexMessage`
  - เพิ่มการ parse `equipment_needed` (items + other + notes)
  - เพิ่มบล็อก "อุปกรณ์ที่ขอ:" แบบ vertical layout พร้อม `wrap: true` ในส่วน Meeting Details
  - ปรับส่วน "ผู้ประสานงาน:" เป็น vertical layout แยกชื่อ (`wrap: true`) และเบอร์โทรศัพท์ออกจากกัน
- **ตรวจสอบ**: typecheck PASS, tests 112/112 PASS, build:worker PASS, deployed `d5f1d961-636c-490b-887d-dbab96d749c0`

---

## 🆕 งานก่อนหน้า (วันที่ 14 พฤศจิกายน 2569)

### แก้ LINE Flex Message (Pending) แสดงผู้ประสานงาน/เบอร์โทรและอุปกรณ์ไม่ครบ (`1726fa1`)

- **ปัญหา**: ใน Pending notification ชื่อผู้ประสานงาน + เบอร์โทรรวมอยู่ใน text node เดียวแบบ horizontal layout ทำให้ถูกตัด เช่น `สมชาย (โทร. 081-234-5678)` ถูกตัดท้าย; รายการอุปกรณ์ยาวก็ถูกตัดด้วย `flex: 5`
- **แก้ที่**: `lib/line-service.ts` ฟังก์ชัน `buildLinePendingFlexMessage` (L269–295)
  - เปลี่ยน `ผู้ประสานงาน:` จาก horizontal → vertical layout แยก label/ชื่อ/เบอร์เป็น 3 บรรทัด (ชื่อ wrap: true)
  - เปลี่ยน `อุปกรณ์ที่ขอ:` จาก horizontal → vertical layout ลบ `flex: 5` ที่จำกัดความกว้าง ใส่ `wrap: true` เต็มที่; รวม `หมายเหตุ:` เข้าในกล่องเดียวกัน
- **ไม่กระทบ**: `buildLineFlexMessage` (Approved) ซึ่ง coordinator section ใช้ vertical อยู่แล้ว
- **ตรวจสอบ**: typecheck PASS, tests 112/112 PASS, build:worker PASS, deployed

---

## 🆕 งานก่อนหน้า (วันที่ 13 พฤศจิกายน 2569)

### แก้ตารางรายละเอียดในรายงานประจำเดือน (`de1b91b`)

- ที่มา: ทดสอบโหมดพิมพ์ของ `/report` ในเครื่อง (local D1) ด้วยข้อมูลทดสอบ 16 รายการ (id `qa-ptest-%`, ลบแล้ว) พบคำว่า "น." หลุดลงบรรทัดใหม่ในคอลัมน์วันที่-เวลา ทำให้แถวสูง
- แก้ที่ `app/components/MonthlyReportSheet.tsx`: ปรับความกว้างคอลัมน์ตารางรายละเอียด (ลำดับ 5%, วันที่-เวลา 19%, ห้อง 12%, ผู้ขอจอง 15%, ผู้เข้าร่วม 9%, ยอดรวม 10%) และใส่ `whiteSpace: nowrap` ที่วันที่/เวลา
- ผลวัดซ้ำ: ความสูงเนื้อหาในโหมดพิมพ์ลดจาก 2426px เหลือ 2122px, เวลาอยู่บรรทัดเดียว, ตารางรายละเอียด 12 รายการยาวราว 900px
- ตรวจสอบ: `npm test` 112/112, `npm run typecheck`, `npm run build:worker` ผ่าน, deploy `b64b2a4b-31ae-49ac-8b84-dbb20b87ec7d`
- ยังไม่ได้ดูหน้า PDF จริงทีละหน้า (นับจากภาพ full-page ในเครื่อง) และยังไม่ได้ยืนยันบน production ด้วยข้อมูลจริง

### ปิด link preview ของข้อความ Telegram (`9eb7019`)

- ปัญหา: ข้อความแจ้งเตือนใน Telegram มีการ์ด link preview ของ URL หน้า `/admin` ซ้ำอยู่ใต้ข้อความ (ชื่อเว็บ + คำอธิบายทั่วไป)
- แก้ที่ `lib/telegram-service.ts` (`callTelegram`): เมื่อ method เป็น `sendMessage` จะเติม `link_preview_options: { is_disabled: true }` จุดเดียว ครอบคลุมข้อความ pending, approved และข้อความทดสอบ URL ในข้อความยังกดได้ตามเดิม
- ตรวจสอบ: `npm test` 112/112, `npm run typecheck`, `npm run build:worker` ผ่าน, deploy `e09401b2-eff6-4ddc-b4ed-a0f86caf0807`
- ยังไม่ได้ยืนยันกับ Telegram จริงว่าการ์ดหายไป (ต้องส่งข้อความทดสอบจากหน้าตั้งค่า Telegram)

### 0.00030 เพิ่มปุ่มลบรายการจองถาวรสำหรับ Superadmin (`90e8075`)

- ที่มา: ทดสอบ UX ด้วย 6 Persona (subagent) บน production แล้วต้องล้างข้อมูลทดสอบ แต่หน้าผู้ดูแลไม่มีปุ่มลบ จึงออกแบบด้วย Grill-me และได้ข้อสรุป: ลบถาวร, ลบได้เฉพาะ `cancelled`/`rejected`, เฉพาะ Superadmin, มีกล่องยืนยัน, ไม่ส่งแจ้งเตือน LINE/Telegram, บันทึกร่องรอยลง Worker log (ไม่แก้ schema)
- โค้ดที่เปลี่ยน:
  - `lib/booking-service.ts`: เพิ่ม `deleteBooking()` และ `BookingNotFoundError` ลบตารางลูก (`line_notifications`, `notifications`, `booking_status_history`, `booking_items`) แล้วลบ `bookings` ใน D1 batch เดียว โดยมีเงื่อนไขสถานะกำกับทุกคำสั่ง
  - `app/api/admin/bookings/[id]/route.ts` (ใหม่): `DELETE` ตรวจสิทธิ์ Superadmin (401/403), ตอบ 404/409 ตามกรณี และ `console.info` JSON `booking_deleted` (booking_id, booking_code, admin_id, admin_username)
  - `app/admin/page.tsx`: ปุ่ม "ลบรายการ" สีแดงในแถว `cancelled`/`rejected` เฉพาะ Superadmin พร้อมกล่องยืนยัน (แจ้งว่ากู้คืนไม่ได้ และหายจากสถิติ/รายงานด้วย)
  - `tests/phase11-delete-booking.test.ts` (ใหม่): 7 เทสต์ (401, 403 admin/staff, ลบ cancelled/rejected พร้อมตารางลูก, 409 สำหรับ pending/approved, 404, ไม่กระทบรายการอื่น)
- ตรวจสอบความถูกต้อง: `npm test` ผ่าน 112/112, `npm run typecheck` ผ่าน, `npm run build:worker` ผ่าน, deploy เรียบร้อย (Version ID: `a1478e9c-2fb5-4c9a-8be9-8770601e6e60`), smoke test `DELETE /api/admin/bookings/<id>` ไม่มี cookie บน production ได้ 401
- ยังไม่ได้ทดสอบบน production ด้วยบัญชี Superadmin จริงว่าลบสำเร็จ (ไม่มีรายการให้ลบ ตารางว่างหลังล้างข้อมูลทดสอบ)
- ข้อสังเกตจากการทดสอบ UX (ยังไม่ได้แก้): ข้อจำกัดจองล่วงหน้า 30 วันแสดงตัวอักษรเล็ก, ฟอร์มไม่มีช่องอีเมล, input ไม่มี label ผูกกับช่อง (a11y), ไม่มี skip link, checkbox อุปกรณ์เล็กกว่า 44px บนมือถือ, หน้าสำเร็จไม่บอกขั้นตอนชำระเงินประกัน

---

## 🆕 งานล่าสุด (วันที่ 12 พฤศจิกายน 2569)

### 0.00029 ปรับระยะบรรทัด (line-height 1.35) และความกว้างตารางที่ 4 จบในบรรทัดเดียว (`1af992d`)

- ตรวจสอบความสมบูรณ์ทางการมองเห็น (Visual Layout & Karpathy Guidelines):
  - เพิ่มความโปร่งสบายตา: ปรับ `line-height` จาก `1.25` เป็น `1.35` และระยะห่างระหว่างหัวข้อเป็น `mb-2` (8px) กระจายเนื้อหาทั่วกระดาษ A4 สวยงาม ไม่กระจุกตัวด้านบน
  - ปรับความกว้างคอลัมน์ตารางข้อ 4 เป็น `33% | 17% | 50%` ส่งผลให้ข้อความ *"เงินประกันการจองล่วงหน้าเพื่อยืนยันสิทธิ์ (เพื่อการตรวจสอบ)"* แสดงผลจบในบรรทัดเดียว (Single-line) ความสูงแถวเรียบเสมอเท่ากัน 22.98px ทุกแถว
  - ยืนยันผ่าน Browser Subagent และ Playwright: หน้าเอกสารพอดี 1 หน้า A4 (872px บนจอ / 794px ตอนพิมพ์), ไม่มี scrollbar, หัวตารางไม่ล้น
- ตรวจสอบความถูกต้อง: `npm test` ผ่าน 105/105, `npm run typecheck` ผ่าน, `npm run build:worker` ผ่าน และ deploy เรียบร้อย (Version ID: `426f13a1-617d-4820-ab08-638a6985a5c4`)

### 0.00028 ปรับลดขนาดตัวอักษรรายงานประจำเดือนลง ~15% สัดส่วนพอดี 1 หน้า A4 สบายตา (`a1cbc02`)

- ตามที่ผู้ใช้ระบุว่าตัวหนังสือยังใหญ่เกินไป: ดำเนินการสัมภาษณ์ความต้องการ (Grill-me) และตรวจวัดความสูงหน้าเอกสารด้วย Browser Inspector
- ปรับสเกล Typography ของ [`app/components/MonthlyReportSheet.tsx`](file:///d:/Webapp/%E0%B8%A3%E0%B8%B0%E0%B8%9A%E0%B8%9A%E0%B8%88%E0%B8%AD%E0%B8%87%E0%B8%AB%E0%B9%89%E0%B8%AD%E0%B8%87%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%8A%E0%B8%B8%E0%B8%A1/app/components/MonthlyReportSheet.tsx) ลง 12–15%:
  - ข้อความหลัก (Body): 12pt → **10.5pt**
  - ชื่อเรื่องหลัก (Title h1): 16pt → **14pt**
  - หัวข้อหลัก (Section h2) & เดือน: 13.5pt → **11.5pt**
  - ตาราง (Table th/td): 11.5pt → **10pt**
  - ข้อความกำกับ / เลขหน้า (Meta/Small): 10.5pt → **9.5pt**
- ปรับกระชับระยะห่าง (Spacing & Padding):
  - ระยะห่างระหว่าง Section: `mb-2.5` (10px) → `mb-1.5` (6px)
  - Padding ในเซลล์ตาราง: `padding: 2px 6px` → `padding: 2px 4px`
- ผลการวัดความสูงจริงด้วย Playwright & Browser:
  - ความสูงของแผ่นเอกสารลดลงจาก 966px เหลือ **819px** (ลดลง 147px หรือ ~15.2%)
  - ตอนพิมพ์ A4 ความสูงเนื้อหาเหลือ 724px (พื้นที่กระดาษ 1,047px) มีขอบว่างด้านบน-ล่างสมดุลสวยงาม อ่านสบายตา และมีพื้นที่สำรองเพียงพอเมื่อเดือนมีรายการจองจริง
  - ตารางหัวคอลัมน์ไม่ล้น ไม่ทับกัน และไม่ตกบรรทัดผิดธรรมชาติ
- ตรวจสอบความถูกต้อง: `npm test` ผ่าน 105/105, `npm run typecheck` ผ่าน, `npm run build:worker` ผ่าน และ deploy สู่ Production เรียบร้อย (Version ID: `b2c68bcd-c7db-4cf9-b817-a3ff3c529834`)

### 0.00027 รายงานรายเดือนฟอนต์ 12pt เดือนไม่มีรายการพิมพ์ 1 หน้า A4 (`89d8d88`)

- แก้ regression จาก `5726fa2`: `whiteSpace: nowrap` บนหัวตารางทำให้หัวคอลัมน์ทับกัน (ผู้ใช้ส่งภาพหน้าเว็บ+พิมพ์ยืนยัน) — ลบ nowrap, ตัดหัวตารางเป็น 2 บรรทัดโดยตั้งใจ (ชื่อ / (หน่วย)) กึ่งกลาง `word-break: keep-all`
- ขนาดชุดเดียวใช้ร่วมเว็บ+พิมพ์ (ค่าคงที่ `SZ` ใน `app/components/MonthlyReportSheet.tsx`): body 12pt, title 16pt, h2 13.5pt, ตาราง 11.5pt, ตารางรายการจอง 10.5pt; ฟอนต์ TH Sarabun New เท่านั้น (ลบ `<link>` Google Fonts Sarabun ที่ไม่ได้ใช้)
- ลบ override `!important` ของ font/padding/line-height ใน `@media print`; padding จอ `clamp(14px,4vw,10mm)` พิมพ์ 0 + `@page` 10mm
- **สาเหตุที่พิมพ์ได้ 2 หน้าทั้งที่ตัวรายงานสูง 868px:** header/footer ของเว็บ (`body > header/footer`) และ padding/min-height ของ `main` ถูกพิมพ์ติดไปด้วย → ซ่อนเฉพาะตอนพิมพ์ในหน้ารายงาน (`.report-page`)
- ตารางรายการจอง: ไม่ครอบด้วย `.report-section` แล้ว แถวไหลข้ามหน้า, หัวตารางซ้ำ, แถวไม่ถูกตัดกลาง; ตัดเลขหน้า "/ N" เหลือ "หน้า 1" / "หน้า 2"
- มือถือ ≤480px: ตารางรายการจอง/อาหารเลื่อนแนวนอนในกล่องตัวเอง (ไม่ทำให้ทั้งหน้าล้น)
- **Verify (Playwright + Chromium, สคริปต์อยู่นอก repo — ไม่เพิ่ม dependency):** เดือนว่าง (2026-11) PDF = 1 หน้า, หัวตารางไม่ล้น/ไม่ทับกัน, ฟอนต์โหลด ✓ ทั้ง local (`wrangler dev --local`) และ prod (`0b92c0a7`); เดือนมีรายการ 24 แถวทดสอบ local = 7 หน้า (ข้อมูลทดสอบข้อความยาว), หัวตารางซ้ำทุกหน้า, ไม่มีแถวถูกตัด; ลบข้อมูลทดสอบออกจาก D1 local แล้ว
- ข้อจำกัด: ตรวจเฉพาะ Chromium; ถ้าเดือนมีรายการ หัวข้อ 6–8 อาจไหลไปหน้า 2 แล้วตารางรายการจองขึ้นหน้าใหม่เสมอ (`report-page-break`) — ตามที่ผู้ใช้ยอมรับ

### 0.00026 ปรับแต่ง Layout และขนาดตัวอักษรเอกสารสรุปประจำเดือนพอดี 1 หน้า A4 (`5726fa2`)

- ตรวจสอบผ่านเบราว์เซอร์จริงพบตารางส่วนที่ 2 และ 4 ติด vertical scrollbar ขวาบน Chromium/Windows เนื่องจากคลาส `overflow-x-auto` และขนาดความสูงแผ่นรายงาน 1,374px ล้นเกิน 1 หน้า A4 (~1,123px)
- ดำเนินการปรับปรุงใน [`app/components/MonthlyReportSheet.tsx`](file:///d:/Webapp/%E0%B8%A3%E0%B8%B0%E0%B8%9A%E0%B8%9A%E0%B8%88%E0%B8%AD%E0%B8%87%E0%B8%AB%E0%B9%89%E0%B8%AD%E0%B8%87%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%8A%E0%B8%B8%E0%B8%A1/app/components/MonthlyReportSheet.tsx):
  - ถอด `overflow-x-auto` ออกจาก div ครอบตารางในส่วนรายงาน และใช้ `table-fixed w-full` พร้อมกำหนดเปอร์เซ็นต์คอลัมน์ชัดเจน
  - ใส่ `whiteSpace: "nowrap"` ป้องกันข้อความหัวตารางตกบรรทัดหรือแตกวรรคผิดธรรมชาติ
  - ปรับขนาดฟอนต์บนหน้าจอจาก 16pt / 15pt เป็น 13.5pt / 13pt, line-height 1.3, ปรับ padding ของแผ่นงานเหลือ `p-6 sm:p-8` และกระชับระยะห่างแต่ละ section (`mb-2.5`)
  - อัปเดต CSS `@media print` กำหนด font 11pt, margin 8mm 10mm, และ `page-break-inside: avoid` ให้แต่ละ section
- ผลตรวจ Browser บน Production (Deploy `0ae50385`): ตารางไม่มี scrollbar, หัวตารางไม่ตกบรรทัด, ความสูงเอกสารหน้าแรกกระชับเหลือ ~1,107px บรรจุครบทั้ง 8 ส่วนพอดีใน 1 หน้า A4

### 0.00025 ปรับ layout งานพิมพ์รายงานรายเดือน — ตัวอักษรเล็กลง + เนื้อหาไหลข้ามหน้า (`30d8b8e`)

- ยืนยัน print-to-PDF จริงครั้งแรกด้วย playwright `page.pdf` (รวมเวอร์ชันก่อนหน้า `9e04f5a` ที่ bundle ฟอนต์) พบว่า section 4 กระโดดไปหน้า 2 ทั้งก้อนทิ้งช่องว่างครึ่งหน้าแรก
- สาเหตุ: rule `.report-section { break-inside: avoid }` ที่ประกาศ "นอก" `@media print` ชนะ cascade ทับ override ข้างใน (specificity เท่ากัน ตัวหลังชนะ) + การวัดความสูงด้วย emulateMedia ที่ viewport กว้างกว่าความกว้างพิมพ์จริง (190mm ≈ 719px) ทำให้ประเมินเกิน
- แก้ (`app/components/MonthlyReportSheet.tsx` — เฉพาะตอนพิมพ์ หน้าจอไม่เปลี่ยน): font 16pt→12pt, line-height 1.45→1.25, `@page` margin 15mm→10mm, padding ตารางแนวตั้ง 2px, **ลบ break-inside:avoid ทั้ง section** ให้เนื้อหาไหลต่อเนื่อง (แถวตารางยังไม่ถูกตัดกลางแถว + หัวตารางซ้ำข้ามหน้าด้วย `table-header-group`)
- ผลตรวจ prod (deploy `306a7b64`): PDF 2 หน้า — หน้า 1 เต็ม (S1–S4 เริ่มต้น), หน้า 2 ตารางต่อพร้อมหัวซ้ำ + S5–S8, ฝังฟอนต์ THSarabunNew-Regular/Bold ✓ (ตัดสินใจผู้ใช้: ยอมรับ 2 หน้าเพราะข้อความยาว)
- เกณฑ์ "1 หน้า A4" เดิมถูกแทนด้วย "2 หน้าแบบไหลต่อเนื่อง" ตามคำตัดสินผู้ใช้วันที่ 12 พ.ย. 2569

### 0.00024 Bundle ฟอนต์ TH Sarabun New สำหรับงานพิมพ์ (`9e04f5a`)

- เพิ่ม `public/fonts/THSarabunNew.woff2` + `-bold.woff2` (~39KB/weight) พร้อม `@font-face` ใน `app/globals.css` — PDF ที่พิมพ์จะฝัง TH Sarabun New ทุกเครื่อง ไม่ขึ้นกับฟอนต์ที่ติดตั้งเครื่องลูกข่ายอีกต่อไป
- ที่มาไฟล์: npm `font-th-sarabun-new@1.0.0` (jsDelivr) → ตรวจ name table (© SIPA, Thai glyphs ครบ) → แปลง TTF→woff2 ด้วย fontTools; license note ที่ `public/fonts/LICENSE-THSarabunNew.md`
- ยืนยันแล้ว: `document.fonts.check` โหลด 400/700 บน prod + PDF embed `/THSarabunNew` ✓

### 0.00023 เก็บ payload LINE push ลง queue เพื่อการวินิจฉัย (`d84ea1a`)

- Migration `0009_add_line_payload_capture.sql`: เพิ่มคอลัมน์ `line_notifications.payload_json`
- `lib/line-service.ts`: chokepoint เดียว `pushLineMessage()` ครอบทั้ง 3 จุดเรียก push — เก็บ JSON body ที่ส่งจริงลง queue row (จำกัด 8,000 อักขระ, ล้างหลัง 30 วันเพื่อลด PII ค้าง)
- การ push pending สร้าง queue row แบบ lazy ครั้งแรกที่ส่งจริง (แถวเก่าสุดของ booking) ใช้ retry-key เดิมซ้ำ และบันทึกสถานะ sent/failed — ปิดช่องส่งซ้ำเมื่อถูกเรียกซ้ำ
- Test ใหม่: pending builder คง combining marks ไทยครบ (guard บั๊ก `?????`) + capture payload end-to-end; tests 105/105, typecheck, build:worker ผ่านทั้งหมด; อัปเดตรายการ migrations ใน `tests/sqlite-d1-adapter.ts`
- ข้อสรุปบั๊ก `?????` เดิม (จาก egm-brainstorm + D1 scan 2026-11-12): prod D1 สะอาด (ไม่พบ `'?'` ใน field ผู้ใช้กรอก) — สรุปว่าน่าจะเกิดจากข้อมูลตัวอย่างทดสอบที่เขียนผิวเพี้ยนและถูกลบไปแล้ว ไม่ใช่บั๊กเส้นทางโค้ด; ถ้าพบซ้ำใช้ payload_json ใน queue ตรวจได้ทันที

### งานอื่นในเซสชันนี้

- Re-verify CTA prefill บน prod: `/book?room=floor2|floor7` เลือกห้องถูกต้อง ✓ + เคส sessionStorage draft (draft ห้องอื่น + URL อีกห้อง) → URL prefill ชนะเฉพาะ `room_id` ข้อมูลอื่นใน draft คงเดิม ✓
- เอกสาร brainstorm: `concepts_brief.md` (ยังไม่ commit — ใช้เป็นแผนอ้างอิง)

---

## 🆕 งานล่าสุด (วันที่ 6 พฤศจิกายน 2569)

### 0.00022 ปรับการแจ้งเตือนอนุมัติ LINE และ Telegram ให้สอดคล้องกันสำหรับประชุมภายในองค์กร (`cdac462`)

- `lib/line-service.ts`:
  - เพิ่มฟังก์ชัน `formatFeeDisplay(totalPrice, meetingType)` จัดการแสดงผลค่าบริการ:
    - กรณี `internal` ยอดเงิน 0 บาท: `"฿0 (สิทธิ์ภายในองค์กร — ยกเว้นค่าห้อง/ประกัน)"`
    - กรณี `internal` มียอดเงิน > 0 บาท (สั่งอาหาร): `"฿X (เฉพาะค่าอาหาร — ฟรีค่าห้อง)"`
    - กรณีทั่วไป: `"฿X (รวม VAT)"`
  - นำไปใช้ใน `buildLineFlexMessage` สำหรับ LINE Flex Message เมื่ออนุมัติ
- `lib/telegram-service.ts`:
  - นำเข้า `formatFeeDisplay` และเพิ่มบรรทัด `🏷️ ประเภท:` และ `💰 ค่าบริการรวม:` ใน `approvedText`
  - ทำให้ข้อความอนุมัติของ Telegram และ LINE มีข้อมูลประเภทงานและสิทธิ์ยกเว้นค่าห้องสอดคล้องกัน 100%
- `tests/phase6-line.test.ts` & `tests/phase10-telegram.test.ts`:
  - เพิ่ม Unit test ตรวจสอบ `formatFeeDisplay`, LINE Flex Message และ Telegram message สำหรับการประชุมภายในองค์กร
- Deployed Version: `d0fc7f6c-c89d-42d4-b203-0b15eb448489` (commit `cdac462`)

---

### 0.00021 ย่อ label ประชุมภายในองค์กรให้พอดี dropdown ไม่โดนตัด (`3dbc53c`)

- `app/book/page.tsx`:
  - เปลี่ยน option text เป็น `"ประชุมภายในองค์กร (พนักงานเท่านั้น — ฟรี)"` เพื่อให้อ่านครบในความกว้าง `<select>`
  - ยังคงสื่อสารว่าเป็นสิทธิ์เฉพาะพนักงาน และไม่มีค่าใช้จ่าย

---

### 0.00019 เพิ่มประเภทงาน "ประชุมภายในองค์กร" (ฟรีค่าห้องและเงินประกัน) ทั้งชั้น 2 และ 7 พร้อมซิงค์รายงาน (/report) (`e94dcfc`)

- `lib/types.ts`:
  - ขยาย `MeetingType` union type เพิ่ม `'internal'`
  - กำหนด `ROOM_FEE_CATALOG` สำหรับ `internal` ทั้ง `floor2` และ `floor7`: `dailyRate: 0`, `deposit: 0`, `categoryLabel: 'ประชุมภายในองค์กร'`
- `migrations/0008_add_internal_meeting_type.sql`:
  - รันไมเกรชัน D1 ขยาย CHECK constraint บนคอลัมน์ `meeting_type IN ('seminar', 'small_group', 'wedding', 'internal')` พร้อมถ่ายโอนข้อมูลเดิมและสร้างดัชนีเรียบร้อย
- `app/book/page.tsx`:
  - เพิ่มตัวเลือก "ประชุมภายในองค์กร (ไม่มีค่าใช้จ่าย)" ใน dropdown ลักษณะการประชุม
  - แสดงการ์ดอัตราค่าบริการกรณีภายในองค์กร: สิทธิ์ยกเว้นค่าห้อง (0 บาท) และยกเว้นเงินประกัน (0 บาท) อย่างชัดเจน
  - ปรับปรุงการสรุปผลใน Step 5 สำหรับลักษณะงานและประมาณการค่าใช้จ่าย
- `lib/line-service.ts`:
  - เพิ่มการแมปชื่อภาษาไทย `internal: 'ประชุมภายในองค์กร'` ใน `MEETING_TYPE_NAMES` เพื่อให้แจ้งเตือน LINE/Telegram แสดงชื่อถูกต้อง
- `lib/monthly-report.ts` & `app/components/MonthlyReportSheet.tsx`:
  - แมป `PURPOSE_LABELS` สำหรับ `internal` ให้ขึ้นในสถิติประเภทการใช้งาน
  - ในตารางสรุปประมาณการรายรับ (ข้อ 4) แสดงหมายเหตุจำนวนการจองภายในองค์กรที่ได้รับสิทธิ์ไม่มีค่าใช้จ่าย
- `tests/`:
  - เพิ่ม unit test ใน `tests/phase1-security-and-atomic.test.ts` และ `tests/monthly-report.test.ts` ครอบคลุมการคำนวณและบันทึกข้อมูล `internal`
- Deployed Version: `e744ed61-a37a-4e90-a845-80478ff5adb2` (commit `e94dcfc`)

---

### 0.00018 เพิ่มหมายเลขหน้ามุมขวาบน และตารางรายละเอียดรายการจองที่อนุมัติแยกหน้า 2 (/report) (`5cc2397`)

- `lib/monthly-report.ts`:
  - เพิ่ม `ApprovedBookingDetail` interface และบรรจุลงใน `MonthlyReport`
  - ทำ SQL Query ดึงรายการคำขอสถานะ `approved` ในช่วงเดือนนั้น เรียงตาม `starts_at ASC` พร้อม JOIN ข้อมูลห้องประชุมและคำนวณยอดเงินรวมแต่ละใบงาน
- `app/components/MonthlyReportSheet.tsx`:
  - เพิ่มหมายเลขหน้ามุมขวาบน (`หน้า X / Y`) ทั้งบน Web Preview และ Print CSS
  - ปรับปรุงการจัดหน้าตารางรายละเอียดรายการจองที่อนุมัติให้ตัดขึ้นหน้าใหม่เสมอ (`page-break-before: always`) เริ่มเป็นหน้า 2
  - กำหนด Print CSS ให้ `thead` ซ้ำอัตโนมัติทุกหน้า (`table-header-group`) และแถวตาราง `tr` ไม่ถูกตัดแหว่งกลางแถว (`break-inside: avoid`)
  - จัดการกรณีไม่มีรายการอนุมัติในเดือนนั้น ให้แสดงข้อความแจ้งในหน้า 1 โดยไม่ตัดขึ้นหน้า 2
- `tests/monthly-report.test.ts`:
  - เพิ่มการตรวจสอบ `approved_bookings` ทั้งกรณีมีรายการและไม่มีรายการ
- Deployed Version: `7a3f7be8-b760-456a-944a-596591c956fe` (commit `5cc2397`)

### 0.00017 เพิ่มข้อมูลสรุปการเงินและรายการอาหารในรายงานประจำเดือน (/report) (`3cb141c`)

- `lib/monthly-report.ts`:
  - เพิ่ม `FinancialSummary` interface (ค่าห้องรวม `room_fee_thb`, ค่าอาหารรวม `catering_fee_thb`, ยอดรวมทั้งสิ้น `grand_total_thb`, เงินประกันการจอง `deposit_thb`)
  - เพิ่ม `CateringReportRow` interface (แจกแจงรายการอาหาร `item_name`, จำนวนรวม `quantity`, ยอดเงินรวม `subtotal`)
  - ปรับปรุง Query คำนวณสรุปเฉพาะคำขอที่มีสถานะ `approved` ภายในเดือนนั้น
- `app/components/MonthlyReportSheet.tsx`:
  - เพิ่มหัวข้อที่ 4: สรุปประมาณการรายรับและค่าใช้จ่าย (คำขอที่อนุมัติ) แสดง 4 ยอดเงินชัดเจน
  - เพิ่มหัวข้อที่ 5: สรุปรายการอาหารและเครื่องดื่มที่ให้บริการ (คำขอที่อนุมัติ) แสดงตารางแจกแจงเมนูและยอดรวม
  - ปรับหัวข้อเดิมเป็นหัวข้อ 6 (การยกเลิก) และหัวข้อ 7 (ข้อมูลการยืนยันระบบ)
  - เพิ่ม CSS `report-section` พร้อม `break-inside: avoid; page-break-inside: avoid;` ป้องกันเนื้อหาฉีกขาดข้ามหน้ากระดาษ A4
- `tests/monthly-report.test.ts`:
  - เพิ่ม Unit test ครอบคลุมการคำนวณรายรับและรายการอาหารเฉพาะคำขอที่อนุมัติแล้ว และทดสอบกรณีเดือนที่ไม่มีการจอง
- Deployed Version: `f8193b0d-1d18-4c7d-947e-e104bcf04915` (commit `3cb141c`)

### 0.00016 เพิ่มระบบแบ่งหน้ารายการจอง (Pagination 10 รายการต่อหน้า) ทั้ง Admin Dashboard และ Public Calendar (`cba0150`)

- `app/components/Pagination.tsx`:
  - สร้างคอมโพเนนต์ Pagination รองรับ Touch target >= 44px ตามมาตรฐาน UX
  - รองรับการแสดงผลหน้าตัวเลขแบบ Smart Ellipsis, ปุ่มก่อนหน้า/ถัดไป พร้อมข้อความสรุปจำนวนรายการที่แสดง
- `app/admin/page.tsx`:
  - ติดตั้ง Pagination ขนาด 10 รายการต่อหน้าในแผงควบคุม Admin Dashboard พร้อมรีเซ็ตหน้าเป็นหน้า 1 อัตโนมัติเมื่อเปลี่ยนตัวกรองห้อง/สถานะ หรือค้นหา
- `app/components/PublicCalendar.tsx`:
  - ติดตั้ง Pagination ขนาด 10 รายการต่อหน้าในแท็บรายการจองหน้าแรก (Public Calendar list view)
- `tests/pagination.test.ts`:
  - เพิ่ม Unit tests ตรวจสอบความถูกต้องของการคำนวณขอบเขต Slice, การ Clamp หน้า และกรณีลิสต์ว่าง (0 รายการ)
- Deployed Version: `c9e96e3d-582d-4c1d-a2a5-af229f5718e9` (commit `cba0150`)

### 0.00015 ปรับความสอดคล้องข้อความขั้นตอนการขอใช้บริการและแบบฟอร์มออนไลน์ 5 ขั้นตอน (`cbee9a8`)

- `app/page.tsx`:
  - ปรับหัวข้อกล่องคำแนะนำเป็น `"3 ขั้นตอนการขอใช้บริการ"` เพื่อสะท้อนกระบวนการภาพรวมของผู้ใช้งานอย่างชัดเจน
  - ปรับข้อความขั้นตอนที่ 2 เป็น `"กรอกข้อมูลผ่านแบบฟอร์ม 5 ส่วน (กิจกรรม, ผัง, อาหาร)"` เชื่อมโยงกับฟอร์ม Wizard จริง
  - ปรับข้อความใต้ปุ่มจองเป็น `"กรอกแบบฟอร์มออนไลน์ 5 ขั้นตอน สะดวกและรวดเร็ว"` สอดคล้องกับ Wizard 5 ขั้นตอนในหน้า `/book`
- Deployed Version: `9bfd60ce-66db-464c-a944-7a5b028d3900` (commit `cbee9a8`)

## งานก่อนหน้า (วันที่ 3 พฤศจิกายน 2569)

### 0.00014 เพิ่มช่องกรอกจำนวนอุปกรณ์ (Stepper) และฟอร์แมตแจ้งเตือน LINE & Telegram (`0126b21`)

- `lib/booking-store.ts`:
  - เพิ่ม `equipment_quantities` ใน `BookingFormData` เพื่อจัดเก็บจำนวนของอุปกรณ์แต่ละชิ้น (default = 1 เมื่อติ๊กเลือก)
  - เพิ่ม `EQUIPMENT_OPTIONS` และฟังก์ชัน `formatEquipmentItems` ฟอร์แมตรายการอุปกรณ์เป็นข้อความกระชับ เช่น `โปรเจ็คเตอร์ (5), ไมโครโฟน (2), เครื่องเสียง, Wi-Fi`
- `app/book/page.tsx`:
  - Step 2: ปรับแต่งการ์ดอุปกรณ์เป็นแบบ interactive stepper (+ / - และ input number) สำหรับโปรเจ็คเตอร์, ไมโครโฟน, คอมพิวเตอร์ ส่วนเครื่องเสียงและ Wi-Fi เป็นเช็คถูกอย่างเดียวตามความต้องการ
  - Step 5 & Submit: นำรูปแบบพร้อมจำนวนไปแสดงผลในสรุปและส่งบันทึกลง D1
- `lib/line-service.ts` & `lib/telegram-service.ts`:
  - รองรับการแสดงผลจำนวนอุปกรณ์ในข้อความแจ้งเตือนอัตโนมัติแบบไร้รอยต่อโดยไม่ต้องรัน database migration
- `tests/phase2-form-and-api.test.ts`:
  - เพิ่ม Unit test 2.10 ตรวจสอบความถูกต้องของการฟอร์แมตจำนวนอุปกรณ์และการรองรับค่าเริ่มต้น
- Deployed Version: `fcd8c6f0-220e-4131-a746-60cdf19909ae` (commit `0126b21`)

### 0.00013 ปรับข้อความป้ายปักหมุดภาพห้องประชุมเป็น สวนดุสิต ศูนย์การศึกษาลำปาง (`016b549`)

- `app/page.tsx`: แก้ไขข้อความป้ายปักหมุด (`MapPin`) บนมุมซ้ายของภาพห้องประชุมจาก `"สวนดุสิต ลำปาง"` เป็น `"สวนดุสิต ศูนย์การศึกษาลำปาง"` ครบถ้วนถูกต้องตามชื่อหน่วยงาน
- Deployed Version: `1576140d-fdb7-4f6c-862d-ea158883c4e8` (commit `016b549`)

### 0.00012 อัปเดตไอคอนระบบเป็นสัญลักษณ์จองห้องประชุมทันสมัย (Modern Booking Calendar Mark) (`437f3dc`)

- `public/images/meeting.png`:
  - ครอปเฉพาะตัวสัญลักษณ์ไอคอน (ปฏิทิน + โต๊ะประชุม + หมวกปริญญา + เครื่องหมายถูก) ขนาด 600x600px คมชัดสูง โดยตัดข้อความด้านล่างออกเพื่อไม่ให้ซ้ำซ้อนกับชื่อระบบในแถบ Header
  - สำรองไฟล์ตราเดิมไว้ที่ `public/images/meeting-original.png` ปลอดภัยสำหรับการย้อนกลับ
- `app/layout.tsx` & `app/admin/login/page.tsx`:
  - ปรับกรอบไอคอน Header และหน้า Login เป็นพื้นหลังสีขาวสะอาดตา (`bg-white border border-[#e4e2ea] shadow-2xs`) ไร้รอยต่อ กลมกลืนกับดีไซน์ระบบ
- Deployed Version: `bb971a7d-2d8c-43e1-847a-869de8a10860` (commit `437f3dc`)

### 0.00011 เพิ่มกล่อง 3 ขั้นตอนการจองออนไลน์ เติมเต็มการ์ดสถานะหน้าแรกให้สมดุลสวยงาม (`5da3f6c`)

- `app/page.tsx`:
  - เพิ่มกล่องข้อมูล "3 ขั้นตอนการจองห้องออนไลน์" ใต้กล่องไฮไลต์ 2 ห้องประชุมเดิม (1. เช็กวันว่างในปฏิทิน > 2. ระบุรายละเอียดกิจกรรม ผังที่นั่ง อาหาร > 3. รอผู้ดูแลอนุมัติ)
  - ขจัดปัญหา Dead Space / ช่องว่างสีขาวขนาดใหญ่บนจอคอมพิวเตอร์ ช่วยให้ความสูงการ์ดคอลัมน์ขวาบาลานซ์พอดีกับรูปภาพและรายละเอียดการ์ดห้องประชุมฝั่งซ้ายอย่างเป็นธรรมชาติ
  - ผู้ใช้งานได้รับข้อมูลที่ช่วยในการตัดสินใจและเข้าใจขั้นตอนได้ทันทีก่อนกดปุ่ม CTA
- Deployed Version: `798edaed-d1b2-4858-bb76-3b6d5d4614fb` (commit `5da3f6c`)

### 0.00010 แก้กล่องโล่งในการ์ดสถานะหน้าแรกบนจอคอม (`7e1d6dd`)

- `app/page.tsx`: เอา `flex-1`/`justify-center` ออกจากกล่อง "2 ห้องประชุมมาตรฐาน" (ถูกยืดตามความสูงการ์ดห้องฝั่งซ้ายจนโล่ง) และใส่ `mt-auto` ให้ปุ่ม "เริ่มจองห้องประชุมนี้" ชิดล่างการ์ด
- Deployed Version: `4a0d98da-a9cb-4b4f-b341-4aa3fb7f82ec` (commit `7e1d6dd`)

### 0.00009 ปรับปรุง UI เว้นระยะห่างและความกระชับรองรับทั้งคอมและมือถือ (Desktop & Mobile Responsive) (`e1665de`)

- `app/layout.tsx` & `app/components/Footer.tsx`:
  - ขยายความกว้างโครงสร้างหลัก Header, Main Content, และ Footer จาก `max-w-5xl` (1024px) เป็น `max-w-7xl` (1280px) ขอบซ้าย-ขวาตรงกันทุกองค์ประกอบ ลดพื้นที่ว่างโล่งด้านข้างบนจอคอมพิวเตอร์แบบ Widescreen
  - ปรับ Padding แนวตั้งของ Main Container ให้กระชับขึ้นเป็น `py-5 sm:py-6`
- `app/admin/page.tsx`:
  - **Header Card แดชบอร์ด**: ปรับลดขนาดและ Padding จาก `rounded-3xl p-5 sm:p-7` เป็น `rounded-2xl p-4 sm:p-6` กระชับสมส่วน สวยงามทันสมัย
  - **Stats Filter HUD (5 สถานะ)**: บนจอมือถือจัดแบบสมดุล ให้ปุ่ม "ทั้งหมด" กว้างเต็ม 2 คอลัมน์ (`col-span-2`) และอีก 4 สถานะแบ่งเป็น 2x2 (`col-span-1`) ขจัดปัญหาเศษติ่ง 1 ช่องบนมือถือ ส่วนบนจอคอมแสดง 5 คอลัมน์เต็มตา
  - **Search & Filter Bar**: ปรับมุมโค้งเป็น `rounded-2xl` พร้อมปรับ dropdown เลือกห้องให้ยืดเต็มจออย่างเป็นระเบียบเมื่อแสดงผลบนมือถือ
  - **Bookings Cards & Actions**: ลดขนาดความเทอะทะเป็น `rounded-2xl p-4 sm:p-5` พร้อมจัดแถวปุ่ม Action ท้ายการ์ดให้ Wrap อย่างสวยงามบนมือถือโดยไม่ล้นจอ และคง Touch Target $\ge$ 44px
- Deployed Version: `40436bd6-2252-4ebf-954f-d6050c30cf7f` (commit `e1665de`)

### 0.00008 ปรับปรุงรูปแบบข้อความแจ้งเตือน Telegram ใส่ไอคอนและเส้นคั่นให้อ่านง่าย (`ba2a114`)

- `lib/telegram-service.ts`:
  - เพิ่มไอคอนนำหน้าทุกหัวข้อ (`🔖 รหัสการจอง`, `📌 กิจกรรม`, `📁 โครงการ`, `🏢 ห้อง`, `📅 วันที่`, `⏰ เวลา`, `👥 ผู้เข้าร่วม`, `🏷️ ประเภท`, `🪑 ผังห้อง`, `👤 ผู้ประสานงาน`, `🎤 อุปกรณ์`, `🍽️ อาหาร/เครื่องดื่ม`)
  - แยกบรรทัดวันที่และเวลาชัดเจน พร้อมใส่เส้นคั่น `━━━━━━━━━━━━━━━━━━━━`
  - ครอบคลุมทั้งข้อความคำขอจองใหม่ (รออนุมัติ), ข้อความอนุมัติการจอง และข้อความทดสอบการเชื่อมต่อ
- `tests/phase11-staff-role.test.ts`: ปรับเวลาสร้างการจองทดสอบให้อยู่ในช่วง 08:30–16:30 ICT เสมอ
- Deployed Version: `a697b955-06bf-4a13-970e-abde84d9dbff` (commit `ba2a114`)

### 0.00007 ย้ายช่องเลือกสิทธิ์ Admin/Staff ไปไว้ในฟอร์มเพิ่มผู้ดูแลระบบใหม่ (`a569dd7`)

- `app/components/AdminUserManagementModal.tsx`: ย้ายบล็อกเลือกสิทธิ์ (Admin / Staff ฝ่ายอาหาร) ออกจากหน้ารีเซ็ตรหัสผ่านมาไว้ในฟอร์มเพิ่มผู้ดูแลระบบใหม่ ตั้งค่าเริ่มต้นเป็น `admin` และรีเซ็ตกลับเป็น `admin` ทุกครั้งที่เปิดฟอร์มหรือเพิ่มสำเร็จ
- Deployed Version: `85f9ab1a-8375-4cf3-b00f-b10310027cea`

### 0.00006 เพิ่มบทบาท Staff (ฝ่ายอาหาร / ดูข้อมูลอย่างเดียว) + ตัวกรองอาหารบน Dashboard (`8288d3a`)

- **สิทธิ์ Staff (เจ้าหน้าที่ฝ่ายโภชนาการ/ฝ่ายอาหาร - Read-Only)**:
  - รองรับการล็อกอินเข้าสู่ระบบ `/admin` เพื่อดูข้อมูลการจองทั้งหมด เบอร์ผู้ประสานงาน รายการอาหาร/เครื่องดื่ม และค่าใช้จ่าย
  - บล็อกสิทธิ์การอนุมัติ/ไม่อนุมัติ/ยกเลิกการจอง และการตั้งค่า LINE/Telegram (Server คืนค่า 403 Forbidden, ซ่อนปุ่มบน UI)
  - รองรับการสร้างและสลับสิทธิ์ Admin / Staff โดย Superadmin ในหน้าจัดการผู้ดูแลระบบ
- **UI & Dashboard Enhancements**:
  - แสดงกล่องสรุปรายการอาหารและจำนวนชุดบนการ์ดรายการจองโดยตรง (ไม่ต้องกดเปิด Modal ดูทีละใบ)
  - เพิ่มปุ่มตัวกรองด่วน "มีอาหาร" ในแถบค้นหาหน้าหลังบ้าน
- **Database & Verification**:
  - D1 Migration `0007_add_staff_role.sql` อัปเดต CHECK constraint รองรับ `'staff'`
  - Vitest Unit/Integration Tests 92/92 PASS (เพิ่มชุดทดสอบ `tests/phase11-staff-role.test.ts`)
  - Deployed Version: `91fc759b-10db-48e8-b413-f4e59f4ffdbf`

### 0.00005 แก้ปุ่มหัว admin ตัดบรรทัด, ตารางรายงานล้นกรอบบนมือถือ (`8f0a6a4`)

- `app/admin/page.tsx`: ปุ่ม "จัดการผู้ดูแลระบบ"/"ออกจากระบบ" และป้ายสถานะ LINE ใส่ `whitespace-nowrap` และให้แถวห่อบรรทัดได้ (`flex-wrap`)
- `app/components/MonthlyReportSheet.tsx`: ห่อตารางด้วย `overflow-x-auto`
- `app/book/success/page.tsx`: หัวข้อใส่ `text-balance`
- ผล audit ที่ตรวจแล้วไม่ใช่ปัญหา: สวิตช์ LINE/Telegram มีพื้นที่กดขยาย 48px อยู่แล้ว (`before:-inset-2.5`)

### 0.00004 แก้ stepper หน้าจองล้นจอและตัวอักษรเล็กกว่า 12px ตามผล Hallmark Audit (`ef4e1b1`)

- `app/book/page.tsx`: stepper ลด padding/gap บนมือถือ และแสดง label ตั้งแต่ `lg` (เดิม `md` ทำให้ล้นที่ 768px) — ตรวจบนเว็บจริงที่ 320px/768px ไม่มีการเลื่อนในตัวแล้ว
- เปลี่ยน `text-[11px]`/`text-[10px]` ทั้ง 41 จุดใน 12 ไฟล์ของ `app/` เป็น `text-xs` (12px)

### 0.00003 ปรับปรุง UI & Accessibility ตามผลตรวจ Hallmark Audit (`1808378`)

- **ขจัด `transition-all` ทั้ง 55 จุดทั่วทั้งระบบ (Hallmark Floor Rule 10a)**:
  - แทนที่ด้วย CSS transitions ที่ระบุ property ชัดเจน เช่น `transition-colors`, `transition-[transform,background-color]`, `transition-[border-color,box-shadow]` เพื่อแก้ปัญหา mobile layout reflow และอาการกระตุกขณะเลื่อนหน้าจอ
  - ปรับปรุง 10 ไฟล์หลัก: `app/admin/login/page.tsx`, `app/admin/page.tsx`, `app/book/page.tsx`, `app/book/success/page.tsx`, `app/components/AdminNotificationBell.tsx`, `app/components/AdminUserManagementModal.tsx`, `app/components/StatsCharts.tsx`, `app/components/ThaiDatePicker.tsx`, `app/page.tsx`, `app/stats/page.tsx`
- **ยกระดับ Accessibility (a11y) และความคมชัดของสี (WCAG AA)**:
  - ปรับค่าตัวแปร `--brand-ink-faint` ใน `app/globals.css` จาก `#a1a1aa` เป็น `#71717a` ทำให้ Contrast Ratio เพิ่มขึ้นจาก 3.5:1 เป็น 4.6:1 ผ่านเกณฑ์ WCAG 2.2 Level AA
  - กำหนด `font-size: 1rem` เป็น base บน `body` ใน `app/globals.css`
  - เพิ่ม `aria-required="true"` บนฟิลด์ที่จำเป็นในฟอร์มจอง (`app/book/page.tsx`)
  - ผูก `aria-describedby` กับข้อความคำแนะนำความจุห้องและเจ้าหน้าที่ (`#attendees-hint`, `#staff-hint`)
- **การตรวจรับ**: tests 88/88 PASS, typecheck PASS, build:worker PASS, deploy version `0b5eff29-7e6b-42cb-86ae-2205d0e06cd8`

### 0.00002 ลบข้อความ "ขั้นต่ำ 2 ชั่วโมง" ใต้ช่องระบุเวลา (`ea96c10`)

- **ลบข้อความ "ขั้นต่ำ 2 ชั่วโมง" ออกจากคำแนะนำเวลาใน Step 1 (`app/book/page.tsx`)**:
  - เปลี่ยนจาก: *"เปิดให้บริการ 08:30 – 16:30 น. (ขั้นต่ำ 2 ชั่วโมง จองล่วงหน้าได้ไม่เกิน 30 วัน)"*
  - เปลี่ยนเป็น: *"เปิดให้บริการ 08:30 – 16:30 น. (จองล่วงหน้าได้ไม่เกิน 30 วัน)"*
  - ปรับตามคำสั่ง `/ponytail` กระชับข้อความและไม่แสดงเงื่อนไขขั้นต่ำชั่วโมงบน UI หน้าฟอร์ม

### 0.00001 ปรับข้อความคำบรรยายหน้าสรุปข้อมูลการจอง (`abc5592`)

- **ปรับสำนวนคำบรรยายใต้หัวข้อหน้า 5 (Step 5) ให้เข้าใจง่ายและตรงกับการกระทำ (`abc5592`)**:
  - เปลี่ยนจาก: *"กรุณาตรวจสอบความถูกต้องของข้อมูลทั้งหมดก่อนกดส่งคำขอ (ราคาทั้งหมดคำนวณและตรวจสอบที่เซิร์ฟเวอร์)"*
  - เปลี่ยนเป็น: *"กรุณาตรวจสอบข้อมูลให้ถูกต้องครบถ้วน ก่อนกดยืนยันและส่งคำขอจอง"*
  - ตัดศัพท์เทคนิคของระบบ ("ตรวจสอบที่เซิร์ฟเวอร์") ซึ่งไม่จำเป็นสำหรับผู้ใช้ทั่วไป และปรับคำกริยาให้สอดคล้องกับปุ่ม "ยืนยันและส่งคำขอจอง" ด้านล่าง

### 0.00000 ค่าห้องจ่ายรายวัน + เงินประกัน 50% + กำหนดจองล่วงหน้าไม่เกิน 30 วัน (`07c55bb`, `3e71aca`, `20c9bc3`, `745b126`)

- **ลดความซ้ำซ้อนข้อความเงินประกันตามหลัก UI/UX (`745b126`)**:
  - ตัดข้อความเรื่องเงินประกันใต้ช่องระบุเวลาออก ให้เหลือเฉพาะเงื่อนไขเวลา: "เปิดให้บริการ 08:30 – 16:30 น. (ขั้นต่ำ 2 ชั่วโมง จองล่วงหน้าได้ไม่เกิน 30 วัน)"
  - คงข้อความหมายเหตุเรื่องเงินประกันไว้ภายในการ์ดอัตราค่าบริการจุดเดียว เพื่อลด Cognitive Load และจัดกลุ่มข้อมูลตรงบริบท (Proximity Principle)
- **ตัดตัวเลือก "ประชุมกลุ่มย่อย" ออกจากหน้าฟอร์ม (`20c9bc3`)**:

- **ตัดตัวเลือก "ประชุมกลุ่มย่อย" ออกจากหน้าฟอร์ม (`20c9bc3`)**:
  - ตัดตัวเลือก "ประชุมกลุ่มย่อย" ออกจาก Dropdown ใน `app/book/page.tsx` เหลือ 2 ตัวเลือก: "อบรมสัมมนาทั่วไป" และ "จัดเลี้ยงและงานแต่งงาน" ตรงตามภาพและความต้องการของผู้ใช้ (Ponytail)
  - ยังคง Type และเรทราคาเดิมใน Backend ไว้อย่างปลอดภัยเพื่อไม่ให้กระทบข้อมูลย้อนหลังใน D1
- **การปรับปรุงเพิ่มเติมตามผล Code Review (`3e71aca`)**:
  - เพิ่มการ์ดแสดงอัตราค่าห้องและเงินประกันแบบ Real-time ใต้ตัวเลือกห้องใน Step 1 ของแบบฟอร์ม (`app/book/page.tsx`)
  - ปรับการคำนวณจำกัดวันจองล่วงหน้าไม่เกิน 30 วันใน Server (`lib/booking-service.ts`) ให้นับเทียบสิ้นสุดวันปฏิทินที่ 30 เวลา 23:59:59 น. (เวลา กทม.) สอดคล้องกับ UI ปฏิทิน 100% ไม่ปฏิเสธรอบบ่ายของวันที่ 30
- **การตัดสินใจผ่าน /plan และ /grill-me**:

- **การปรับปรุงเพิ่มเติมตามผล Code Review (`3e71aca`)**:
  - เพิ่มการ์ดแสดงอัตราค่าห้องและเงินประกันแบบ Real-time ใต้ตัวเลือกห้องใน Step 1 ของแบบฟอร์ม (`app/book/page.tsx`)
  - ปรับการคำนวณจำกัดวันจองล่วงหน้าไม่เกิน 30 วันใน Server (`lib/booking-service.ts`) ให้นับเทียบสิ้นสุดวันปฏิทินที่ 30 เวลา 23:59:59 น. (เวลา กทม.) สอดคล้องกับ UI ปฏิทิน 100% ไม่ปฏิเสธรอบบ่ายของวันที่ 30
- **การตัดสินใจผ่าน /plan และ /grill-me**:

- **การตัดสินใจผ่าน /plan และ /grill-me**:
  1. **โครงสร้างราคาค่าห้องจ่ายรายวัน**:
     - หอประชุมชั้น 2 (`floor2`): 15,000 บาท (อบรมสัมมนาทั่วไป), 20,000 บาท (จัดเลี้ยงและงานแต่งงาน)
     - ห้องประชุมชั้น 7 (`floor7`): 30,000 บาท (อบรมสัมมนาทั่วไป), 35,000 บาท (จัดเลี้ยงและงานแต่งงาน)
     - กำหนดให้ประเภทงาน `seminar` และ `small_group` ใช้เรทอบรมสัมมนาทั่วไป และ `wedding` ใช้เรทจัดเลี้ยงและงานแต่งงาน
  2. **เงินประกันการจองห้อง**: คิด 50% ของค่าห้อง (7,500 / 10,000 / 15,000 / 17,500 บาท) เพื่อวางเงินประกันล่วงหน้า
  3. **การปรับข้อความเวลาให้บริการและจำกัดวันจอง**:
     - ปรับข้อความ: "เปิดให้บริการ 08:30 – 16:30 น. (จองล่วงหน้าได้ไม่เกิน 30 วัน) *วางเงินประกันการจองห้องครึ่งนึงของค่าห้อง"
     - ปรับ Server Validation (`validateBookingPayload`): จาก 60 วัน เหลือไม่เกิน 30 วัน
     - ปรับ `ThaiDatePicker`: จำกัด `maxDaysAhead = 30` ปิดการเลือกวันเกิน 30 วัน
  4. **ฐานข้อมูลและการคำนวณ**:
     - Migration `0006_add_room_fee_deposit.sql` เพิ่ม `room_fee_thb` และ `deposit_thb` ในตาราง `bookings`
     - Server คำนวณราคาค่าห้องและเงินประกันอัตโนมัติ ไม่เชื่อค่าจาก Client
  5. **UI/UX**:
     - เพิ่มการ์ดแสดงอัตราค่าห้องและเงินประกันในหน้าแบบฟอร์ม Step 1
     - แสดงสรุปค่าใช้จ่ายแยก (ค่าห้อง, เงินประกัน, ค่าอาหาร, รวมทั้งสิ้น) ใน Step 5, หน้าส่งคำขอสำเร็จ (`/book/success`) และหน้าจัดการผู้ดูแล (`/admin`)
- **การตรวจรับ**: tests 88/88 PASS, typecheck PASS, build:worker PASS, D1 migration 0006 applied remote, deploy version `b533f9e2-6803-42a7-9f14-8447abd38396`


### 0.0000 แยกภาพแบนเนอร์ห้องประชุมตามชั้น (38591d1)

- **การตัดสินใจผ่าน /grill-me**: สถาปัตยกรรมรูปภาพไม่ได้เก็บใน D1 (D1 เป็น SQL Database สำหรับบันทึกการจอง) และไม่ได้ใช้ Cloudflare R2 แต่ใช้ Cloudflare Workers Static Assets ผ่านโฟลเดอร์ public/images/ โดยตรง ซึ่งเป็น Best Practice ที่เหมาะสมที่สุดสำหรับระบบที่มีรูปไม่กี่ภาพ (รวดเร็วผ่าน Global CDN, ไม่มีค่าใช้จ่าย, ไม่ติดข้อจำกัด Rate Limit ของ Google Drive)
- **การปรับปรุงโค้ด UI**: เพิ่มฟิลด์ imageSrc และ imageAlt ใน ROOM_DATA ของ app/page.tsx พร้อมผูก <Image key={currentRoom.id}> เพื่อให้สลับภาพตามแท็บห้องประชุมชั้น 2 และชั้น 7 ได้ทันทีเมื่อผู้ใช้คลิกเลือก
- **ไฟล์ภาพเริ่มต้น**: สร้าง public/images/room-floor7.jpg และ public/images/room-floor2.jpg จากภาพเดิมเป็น baseline ป้องกันปัญหาภาพแตก โดยผู้ใช้สามารถนำรูปใหม่มาวางทับชื่อเดิมใน public/images/ ได้ทุกเมื่อ
- **การตรวจรับ**: tests 85/85 PASS, typecheck PASS, build:worker PASS; deploy version 9bf25edc-2ebf-42e5-bbc9-6c7724eca7ac

---

## 📅 ประวัติงานก่อนหน้า (วันที่ 1 พฤศจิกายน 2569)

### 0.000 แจ้งเตือน Telegram + หน้าตั้งค่า token/chat id (`f56128c`)

- **การตัดสินใจผ่าน `/grill-me`**: ใช้ควบคู่กับ LINE (สวิตช์แยก); กรอก token + chat id ในหน้าแอดมินเอง (การ์ด "การแจ้งเตือน Telegram Bot" ใต้การ์ด LINE); Superadmin เท่านั้นบันทึก/เปลี่ยน/ลบ, ผู้ดูแลอื่นกดสวิตช์และทดสอบส่งได้; ตรวจ token (`getMe`) + ส่งข้อความทดสอบก่อนบันทึก; ไม่มี rate limit/ประวัติแก้ไข
- **ความปลอดภัย**: token เข้ารหัส AES-GCM (กุญแจ = Cloudflare secret `TELEGRAM_ENCRYPTION_KEY`) เก็บใน `system_settings` (`telegram_token_enc`, `telegram_token_last4`, `telegram_chat_id`, `telegram_bot_username`, `telegram_notify_enabled`) ไม่มี migration; token เขียนอย่างเดียว ไม่ถูกส่งกลับหรือ log (ไม่ log `err.message` เพราะ URL ของ Telegram มี token); ไม่มีกุญแจ = ปิด (fail closed); mutation ต้องส่ง `Content-Type: application/json`
- **API ใหม่** `/api/admin/telegram`: `GET` สถานะ, `PUT` บันทึก (superadmin), `PATCH` สวิตช์, `POST` ทดสอบส่ง, `DELETE` ลบ (superadmin)
- **ข้อความ** (ตัวอักษรธรรมดา, `lib/telegram-service.ts`): pending มีอุปกรณ์/หมายเหตุ + ลิงก์ `/admin`; approved มีสรุปอาหาร/เครื่องดื่ม ไม่มีอุปกรณ์; ส่งต่อจาก LINE ใน `app/api/bookings/route.ts` และ `app/api/bookings/[id]/status/route.ts` ไม่บล็อกการจอง
- ไฟล์ใหม่: `lib/telegram-service.ts`, `app/api/admin/telegram/route.ts`, `app/components/TelegramSettingsCard.tsx`, `tests/phase10-telegram.test.ts`; `line-service.ts` export ชื่อห้อง/ผัง/ประเภทเพิ่ม
- ตรวจ: tests 85/85 (+9), typecheck, build:worker ผ่าน; prod: `/api/admin/telegram` ไม่มี session = 401, `/admin` = 200; deploy `c4439204-f132-486e-8b5d-fc0bcc5f86c7`; rollback = revert commit (ลบค่าที่เก็บ: `DELETE FROM system_settings WHERE key LIKE 'telegram_%'`)
- **ค้างให้ผู้ใช้ทำ**: (1) ตั้งกุญแจ `openssl rand -base64 32 | npx wrangler secret put TELEGRAM_ENCRYPTION_KEY` (2) เปิด /admin ล็อกอิน chookait กด "ตั้งค่า" กรอก token + chat id (3) ยังไม่ได้ตรวจภาพการ์ดบน prod (Chrome extension ไม่เชื่อมต่อ ณ ตอน deploy)

### 0.00 แจ้งเตือนจองซ้อน: แสดงวันเวลาที่ชน + ช่วงว่างให้เลือก (`d591d51`)

- **การตัดสินใจผ่าน `/grill-me`**: เช็กตั้งแต่ขั้น 1 ตอนกด "ถัดไป" (บล็อกถ้าชน) และเช็กซ้ำตอนส่ง; ข้อความระบุ "วันที่ + ช่วงเวลา + สถานะ" ไม่เปิดเผยชื่อกิจกรรม/ผู้ประสานงาน (PDPA); pending ยังบล็อก (บอกว่าอาจว่างหากถูกปฏิเสธ); ไม่เพิ่มช่วงเว้น (จองต่อกันพอดีได้); ถ้า API เช็กความว่างล่ม ปล่อยผ่านให้ server ตัดสิน (fail-open)
- **API ใหม่**: `GET /api/availability?room=&date=YYYY-MM-DD` (อ่านอย่างเดียว) คืน `{ success, busy: [{starts_at, ends_at, status}] }` เฉพาะ pending/approved ใน 08:30–16:30 ตรวจพารามิเตอร์ที่ server (400 `VALIDATION_ERROR`)
- **เปลี่ยน contract (เพิ่มฟิลด์เท่านั้น)**: 409 ของ `POST /api/bookings` มี `conflicts: [{starts_at, ends_at, status}]` เพิ่ม (`BookingConflictError.conflicts` อ่านหลัง insert ล้มเหลว; เงื่อนไขตัดสินว่าชนใน `createBookingAtomic` ไม่เปลี่ยน)
- **UI** (`app/book/page.tsx`): แผงเหลืองค้างในหน้า (`role="alert"`) แสดงสูงสุด 3 ช่วงที่ชน + "และอีก N ช่วง", ปุ่มช่วงว่างใกล้เคียงยาวเท่าเดิม ≤ 3 ช่วง และปุ่ม "เวลาเดิมในอีกห้อง" ถ้าว่างและความจุพอ; 409 หลังกดส่งพากลับขั้น 1 เก็บข้อมูลเดิม; ปุ่ม "ถัดไป" disabled ขณะเช็ก
- ไฟล์ใหม่: `lib/availability.ts` (ฟังก์ชันบริสุทธิ์ใช้ทั้งสองฝั่ง), `app/api/availability/route.ts`, `tests/phase9-availability.test.ts`
- ตรวจ: tests 76/76 (+6), typecheck, build:worker ผ่าน; prod: `/api/availability` = 200, พารามิเตอร์ผิด = 400, `/book` = 200; deploy `7f601428-88af-4915-8a9d-4ca371f17681`; ไม่มี migration (rollback = revert commit)
- **ยังไม่ได้ตรวจบน prod**: ภาพแผงแจ้งเตือนจริง เพราะ production ไม่มีรายการจองให้ชน และไม่ส่งใบจองจริงเพื่อทดสอบ ควรลองจองซ้อนเวลาเดียวกันด้วยตัวเอง 1 ครั้ง (แล้วยกเลิกใบทดสอบ)

### 0.0 ปรับ UI ตามผลตรวจ responsive บน production (`037cea1`, `1746781`)

- ตรวจ production ด้วย playwright-cli ที่ 375/768/1280px (หน้า `/`, `/book`, `/stats`) และ `/admin` ผ่าน Chrome ที่ผู้ใช้ล็อกอิน: ไม่มี horizontal overflow
- **แก้**: ปุ่มสลับห้องบนภาพหน้าแรก (`app/page.tsx`) และลิงก์โลโก้ header (`app/layout.tsx`) เติม `touch-target` ให้สูง ≥ 44px; ชื่อระบบบนมือถือลดเป็น `text-xs` ต่ำกว่า 400px จึงไม่ถูกตัดที่ 375px; กล่อง "2 ห้องประชุมมาตรฐาน" ในการ์ดสถานะ (คอม) ขยายเต็มพื้นที่แทนช่องว่างเหนือปุ่ม CTA
- ตรวจ prod หลัง deploy: ที่ 375 และ 1280px ไม่มี element ต่ำกว่า 44px, ชื่อระบบไม่ถูกตัด; tests 70/70 + typecheck + build:worker ผ่าน; deploy `88e286df-f072-4ade-8db7-d5fc7a56fffd`
- ยังตรวจไม่ได้: Modal รายละเอียดใบจอง (production ยังไม่มีรายการจอง)

### 0. ปรับความจุห้องประชุม + ระบบเลือกอุปกรณ์และหมายเหตุเพิ่มเติม (`801b1ce`)

- **การตัดสินใจผ่าน `/grill-me`**:
  1. **ความจุห้องประชุม**: หอประชุมชั้น 2 ปรับเป็น **250 คน** (เดิม 100 คน), ห้องประชุมชั้น 7 ปรับเป็น **450 คน** (เดิม 300 คน) อัปเดตทั้งหน้าแรก (`app/page.tsx`), ชิปผัง Theater 250/450, แบบฟอร์มจอง (`app/book/page.tsx`), validation การคำนวณ, และ schema ฐานข้อมูล D1 (`rooms.capacity_max`)
  2. **ตัวเลือกอุปกรณ์ (Step 2)**: Checkbox กริด 2 คอลัมน์ 5 รายการ (โปรเจ็คเตอร์, ไมโครโฟน, เครื่องเสียง, คอมพิวเตอร์, Wifi) + ช่องกรอก "ระบุอื่นๆ" + ช่องกรอก "หมายเหตุเพิ่มเติม"
  3. **โครงสร้างฐานข้อมูล**: Migration `0005_add_equipment_and_update_capacities.sql` เพิ่มคอลัมน์ `equipment_needed TEXT` ในตาราง `bookings` (เก็บ JSON) และอัปเดต `capacity_max` ของห้อง
  4. **การแจ้งเตือน LINE**: แสดงรายการอุปกรณ์และหมายเหตุใน LINE Flex Message เมื่อมีคำขอใหม่ (**Pending**) แต่**ไม่แสดง**เมื่ออนุมัติแล้ว (**Approved**) เพื่อความกระชับ
  5. **หน้าผู้ดูแล (/admin)**: แสดงรายการอุปกรณ์และหมายเหตุใน Modal รายละเอียดใบจอง
  6. **รายงานประจำเดือน (/report)**: คงไว้ตามเดิม ไม่ต้องปรับเพิ่ม เพื่อคงมาตรฐาน 1 หน้า A4
- ตรวจสอบ: tests 70/70, typecheck, build:worker ผ่าน; D1 remote migration applied; deploy `73ae92ee-fefd-4c53-b5b3-b5ea79229911`

### 0.1 ปฏิทินหน้าแรกแสดงสูงสุด 2 รายการ + ปุ่มเปิด Modal รวมวัน (`4c1ba9b`)

- **การตัดสินใจผ่าน `/grill-me`**:
  1. **ปฏิทินรายเดือนหน้าแรก (`app/components/PublicCalendar.tsx`)**: เดิมแสดงทุกรายการและมี scrollbar ในช่องวัน ปรับเป็นแสดง 2 รายการแรก และหากมีรายการที่ 3 ขึ้นไปจะแสดงปุ่ม `+อีก N รายการ` เมื่อคลิกจะเปิด Day Events Modal รวมรายการของวันนั้น พร้อมกดดูรายละเอียดรายใบได้
  2. **สถานที่อนุมัติ**: สรุปคงไว้เฉพาะในหน้าผู้ดูแล (`/admin`) เท่านั้น ไม่เปิดให้อนุมัติจากหน้าแรก เพื่อความปลอดภัย (Auth Guard & PDPA)
- ตรวจสอบ: tests 69/69, typecheck, build:worker ผ่าน; deploy `08f66546-8a9c-4a94-b7ec-2cb70daf6f28`

### 0.1 ปุ่มจองห้อง × 2 บนหน้าแรก: คงไว้ทั้งคู่ + room prefill (`4f7d4aa`)

- **ตัดสินใจ (ผู้ใช้เลือกทาง 1)**: ปุ่ม header "จองห้องประชุม" (ทุกหน้า, `app/layout.tsx:69`) และ sidebar CTA "เริ่มจองห้องประชุมนี้" (หน้าแรก, `app/page.tsx:248`) **คงไว้ทั้งสอง** — แต่เดิมทั้งคู่ชี้ `/book` เฉยๆ ไม่ส่ง context ห้อง ทำให้คำว่า "ห้องนี้" เป็นเท็จ
- **แก้แล้ว**: CTA หน้าแรกส่งห้องที่เลือก (แท็บชั้น 7/ชั้น 2) ไปเป็น `/book?room=floor7|floor2`; `/book` อ่าน `?room=` ตอน mount แล้ว prefill `room_id` (รับเฉพาะค่าที่ valid) (`app/book/page.tsx:26`)
- ปุ่ม header ยังชี้ `/book` ธรรมดา (global entry — ไม่มี context ห้องให้ส่ง)
- ตรวจ prod แล้ว: `/book?room=floor2` เลือก "หอประชุมชั้น 2" ✓, `/book?room=floor7` เลือก "ห้องประชุมชั้น 7" ✓, ลิงก์ CTA บน `/` = `/book?room=floor7` ✓; tests 69/69 + typecheck + build:worker ผ่าน; deploy `d980343f-9aa7-4054-b5a0-1ca03d5042e8`
- หมายเหตุ: ห้อง "พระเกี้ยวกลางแจ้ง" บนหน้าแรกไม่อยู่ใน `/book` (ฟอร์มรับเฉพาะ floor2/floor7) — prefill จึงครอบคลุมเฉพาะ 2 ห้องนั้น

### 0.1 รายงานประจำเดือน: จุดเข้าเดียวที่ /stats (`7fca84c`)

- **ตัดสินใจสุดท้ายของผู้ใช้**: ปุ่ม "รายงานประจำเดือน" มีจุดเดียวพอ — อยู่บนหน้า /stats (public) — และ**ลบปุ่มในแดชบอร์ดผู้ดูแลออก**
- **ลบ `/admin/report` route ทิ้ง** (orphaned หลังลบปุ่ม) — เหลือเพียง `/report` (public, no login) เป็น single source of truth; `ReportToolbar` มี props `basePath`/`backHref` ไว้ reuse
- **PDF: ไม่สร้าง** — ปุ่มพิมพ์ print dialog save เป็น PDF ได้อยู่แล้ว (A4 + TH Sarabun ตรงเทมเพลต); การสร้าง PDF ฝั่ง server บน Workers ต้องพึ่ง service ใหม่ ไม่คุ้ม
- **LINE ปฏิเสธ/ยกเลิก ไม่แจ้ง = ถูกต้องตาม design** (push immutable, โควตา LINE, staff ดูสถานะใน dashboard) — ถ้าอนาคตต้องการ แนะนำ text สั้น ไม่ใช่ flex card
- ตรวจ prod แล้ว: `/report` = 200, `/admin/report` = 404 (ลบแล้ว), ปุ่มบน /stats แสดง; tests 69/69 + typecheck + build:worker ผ่าน; deploy `c768c653-99bf-473e-aa80-90d96bd898dd`
- ประวัติการตัดสินใจ: `eea4ba7` เปิด `/report` public + ปุ่มทั้ง /stats และแดชบอร์ด → ผู้ใช้สั่ง "จุดเดียวพอ ลบในผู้ดูแลออก" → `7fca84c`

### 0.1 แก้ชื่อรายงานประจำเดือน (`e613183`)

- ลบคำว่า "และสิ่งอำนวยความสะดวก" ออกจากหัวรายงาน — เหลือ "รายงานสรุปการใช้บริการห้องประชุม" (`app/admin/report/page.tsx:89`)
- ตรวจแล้วว่า build output ไม่มีชื่อเก่าค้าง; tests 69/69 + typecheck + build:worker ผ่าน; deploy `813dc22c-2191-416b-8af6-b4b5cc41ec71`
- `03d2b69` — แก้ชื่อหน่วยงานผู้รับผิดชอบข้อมูลเป็น "งานอาคารสถานที่ ศูนย์การศึกษาลำปาง" (ตัด "และกายภาพ" ออก); deploy `e7a3d194-3cad-4383-aa05-937c535755f5`

### 1. ตรวจ Responsive ครบทุกหน้า (Desktop + Mobile) และแก้จุดที่พัง

- ตรวจด้วย Chrome DevTools (device emulation) ครบทุกหน้า: `/`, `/book` (ขั้นตอน 1–5), `/book/success`, `/stats`, `/admin/login`, `/admin` — ที่ viewport 320/360/375/1280px
- ผลตรวจ: ไม่มี horizontal overflow ทุกหน้า, touch targets ≥ 44px, console error = 0
- **Fix ที่ทำ**:
  - `bcbe9c2` / `694347b` — nav ล้นขอบขวาบนจอแคบ: ลด gap โลโก้ + เพิ่ม tier ปุ่ม "จอง" (เต็ม ≥420px / "จองห้อง" ≥375px / "จอง" ต่ำกว่านั้น) + brand truncate (`app/layout.tsx`)
  - `554300d` — toggle แจ้งเตือน LINE ขยาย hit area เป็น 64×44px ด้วย pseudo-element `before:-inset-2.5` (ภาพเดิม) (`app/admin/page.tsx`)
  - `31a1453` — หลัง login nav เคยค้าง "เข้าสู่ระบบ" จนกว่า reload: เปลี่ยน `router.push` เป็น `window.location.assign("/admin")` ให้ server layout อ่าน session สด (`app/admin/login/page.tsx`)

### 2. หน้ารายงานสรุปการใช้ห้องประชุมประจำเดือน (`acdfeb9`)

- **เส้นทางใหม่**: `/admin/report` (เฉพาะผู้ดูแล — ตรวจ `admin_session` cookie ฝั่ง server) + ปุ่ม "รายงานประจำเดือน" บน dashboard
- **ฟอร์มตามเทมเพลตราชการ**: พิมพ์ A4 แนวตั้ง 1 หน้าพอดี (`@page A4 15mm`) ฟอนต์ TH Sarabun New 16pt (มี webfont Sarabun สำรอง) — พิมพ์/บันทึก PDF ผ่าน print dialog ของเบราว์เซอร์ ไม่ใช้ PDF library
- **โครงสร้างรายงาน** (ตามเทมเพลต RTF ของผู้ใช้): ① สรุปภาพรวม ② ตารางรายห้อง (ครั้ง/ชม./%/โครงการหลัก) ③ จำแนกตามประเภทการใช้งาน ④ การยกเลิก ⑤ ยืนยันจากระบบ
- **การตัดสินใจออกแบบ (จากข้อจำกัดข้อมูล)**: หน่วยงานหลักใช้ `project_name`, วัตถุประสงค์ map จาก `meeting_type` (seminar→อบรม/สัมมนา, small_group→ประชุม, wedding→พิธีมงคล), **ตัดหัวข้อ No-Show ออก** (ระบบไม่เก็บข้อมูล), utilization = ชม.ใช้ ÷ (วันทำการ × 8 ชม. × จำนวนห้อง)
- **ไฟล์ใหม่**: `lib/monthly-report.ts` (aggregate, reuse ICT helper จาก lib/stats.ts), `app/admin/report/page.tsx`, `app/components/ReportToolbar.tsx` (เลือกย้อนหลัง 12 เดือน + ปุ่มพิมพ์)
- **ตรวจข้อมูลจริงแล้ว (1 พ.ย. 2569)**: seed demo ลง local D1 (เดือน ต.ค. 2026 = 11 approved/1 cancelled/2 pending) แล้วเปิด `/admin/report?month=2026-10` ผ่าน wrangler dev — ตัวเลขทุกช่องตรง expected 100% (รวม 11 ครั้ง/34 ชม./9.7%, ชั้น 2: 6/18/10.2%, ชั้น 7: 5/16/9.1%, top project, จำแนก 100% seminar, ยกเลิก 1) — ยังค้าง: การพิมพ์ PDF จริงจากเบราว์เซอร์ (Ctrl+P) ควรลอง 1 ครั้ง

---

## 🎨 สรุปการปรับปรุง UI/UX (Modern Tech Bento Grid Redesign)

1. **แก้ปัญหาภาพโดนตัด (Aspect Ratio Fix)**:
   - ปรับอัตราส่วนภาพเป็น `aspectRatio: "16 / 7"` เต็มความกว้าง ป้องกัน `object-cover` ตัดด้านข้างบนหน้าจอทุกขนาด
2. **เปลี่ยนจาก Dark Theme สู่ Light Tech Theme**:
   - ปลด Ambient Aurora Blobs มืดทึบ และ Gradient พื้นหลังออก
   - ใช้โทนสีหลักพื้นหลังสะอาด `#f8f8fc` ตัดกับสีม่วงอัตลักษณ์ของมหาวิทยาลัย `#582c83` และสีทองอำพัน `#b8860b`
3. **Bento Grid Hero Section & Tech Showcase**:
   - **Interactive Tab Switcher**: สลับดูข้อมูลระหว่าง *ห้องประชุมชั้น 7 (450 คน)* และ *หอประชุมชั้น 2 (250 คน)* ได้ทันที
   - **Live Availability Console**: แสดงเวลาทำการ 08:30 – 16:30 น. วันที่ไทย พ.ศ. และสถานะระบบเปิดรับจองปกติ พร้อมปุ่มเริ่มจองทันที
   - **Feature & Amenity Cards**: แสดงไอคอน Wi-Fi ความเร็วสูง, จอแสดงผล LED & โสตทัศนูปกรณ์, บริการจัดเลี้ยงอาหาร และปฏิทินตรวจสอบคิวว่างโปร่งใส
4. **LINE Messaging API Console & Notification Control**:
   - เพิ่ม UI ควบคุมการแจ้งเตือน LINE ในหน้าผู้ดูแลระบบ (`/admin`)
   - สวิตช์ Toggle เปิด/ปิดการแจ้งเตือนสด บันทึกลง D1 `system_settings`
   - ปุ่มกด "ทดสอบส่ง (Ping)" ส่งข้อความทดสอบจริงเข้ากลุ่ม LINE ทันที
   - แจ้งเตือนเข้ากลุ่ม 2 จังหวะ: เมื่อมีคำขอจองใหม่ (Pending) และเมื่ออนุมัติ (Approved)
5. **ระบบจัดการผู้ดูแลระบบและกำหนดรหัสผ่าน (Superadmin RBAC & User Management)**:
   - บัญชี `chookait` ได้รับสิทธิ์เป็น **Superadmin** มีป้ายสัญลักษณ์ `★ Superadmin`
   - ปุ่ม "👥 จัดการผู้ดูแลระบบ" บน Header เปิดหน้าต่าง User Management Modal (แสดงเฉพาะ Superadmin)
   - ฟังก์ชันกำหนด/รีเซ็ตรหัสผ่านใหม่ (Set/Reset Password) ให้กับ Admin ท่านอื่นในระบบ
   - ฟังก์ชันเพิ่มผู้ดูแลระบบใหม่ (Add Admin) และลบผู้ดูแลระบบ (Delete Admin)
   - ระบบป้องกันความปลอดภัย (Guardrails): บล็อกไม่ให้ลบบัญชีตนเอง และบล็อกไม่ให้ลบบัญชี Superadmin หลัก
6. **Accessibility & Code Quality**:
   - Touch Target $\ge$ 44px
   - กำหนด `overflow-x: clip` บน `html` และ `body`
   - ปรับแต่งการเคลื่อนไหวรองรับ `prefers-reduced-motion`

---

## 🛠️ Stack & Infrastructure

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **Runtime & Deployment**: Cloudflare Workers via `@opennextjs/cloudflare`
- **Styling**: Tailwind CSS v4 + Lucide-React
- **Database**: Cloudflare D1 (SQLite-based serverless DB)
- **Workflow Automation**: Auto-commit & auto-deploy pipeline triggered upon test passing (persisted in `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md`)
- **Admin Display Names & Roles**:
  - `chookait`: ชูเกียรติ กุศลสถิตย์ (Role: `superadmin`)
  - `pathaithep`: ไผทเทพ ตุทานนท์ (Role: `admin`)
  - `nathlada`: นาถลดา ศรียะพันธ์ (Role: `admin`)
- **Session Duration**: 8 ชั่วโมง (ตรวจจับอัตโนมัติในเบื้องหลัง พร้อมกล่องแจ้งเตือนและส่งกลับหน้า Login)
- **Latest Deployed Version**: `fcd8c6f0-220e-4131-a746-60cdf19909ae` (Commit: `0126b21`)

---

## 🚀 คำสั่งการพัฒนาและ Deploy

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. รันโหมด Development ในเครื่อง
npm run dev

# 3. ตรวจสอบ Type
npm run typecheck

# 4. ทดสอบระบบ
npm test

# 5. Build Cloudflare Worker
npm run build:worker

# 6. Deploy ขึ้น Cloudflare Workers Production
npm run deploy

# 7. Apply D1 Migrations (กรณีมีการอัปเดตสคีมาฐานข้อมูล)
npm run d1:migrate:remote
```
