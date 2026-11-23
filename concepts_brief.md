# แก้/ยืนยัน 3 จุดค้าง UI: CTA prefill · LINE ????? · รายงาน print-to-PDF

* **Author:** chookaittom-gif
* **Date:** 2026-11-12
* **ที่มา:** คำถาม "UI ฟีเจอร์มีส่วนไหนต้องปรับปรุงไหม" → ยูสเซอร์ยืนยัน scope = 3 จุดค้างจาก memory → ผ่านการรีวิว 7 lens (EGM Goldfish, BRAINSTORM mode)

## Overview

ระบบจองห้องประชุม (Next.js 15 App Router + React 19, Cloudflare Workers + D1, prod commit `cdac462`) มี 3 จุดค้างที่ยูสเซอร์เลือกเป็น scope หลัก ผลการสอดส่องหลักฐานก่อนรีวิวพบว่า **ลักษณะงานของทั้ง 3 จุดไม่ใช่ "แก้บั๊ก" แบบเดียวกัน**:

1. **CTA prefill `?room=`** — implement ไปแล้วและ prod-verified ที่ระดับ URL มาก่อน (`handoff.md:340`); เหลือ re-verify บน deploy ปัจจุบัน + scenario ที่ไม่เคยทดสอบคือ user เก่าที่มี draft ค้างใน sessionStorage
2. **LINE `?????` encoding bug** — field ที่เพี้ยนคือ `activity_name`/`coordinator_name` (input ผู้ใช้เก็บใน D1) ขณะที่ข้อความ static แสดงไทยได้ปกติ; ยืนยันแล้ว 2026-11-12 ว่า prod D1 ปัจจุบันสะอาด (ไม่พบ `'?'` ใน field ที่ผู้ใช้กรอก) และ root cause สอดคล้องการบันทึกของยูสเซอร์ว่าน่าจะเป็นข้อมูลตัวอย่างทดสอบที่เขียนผิด — เหลือ hardening: pending-builder test + queue-row capture
3. **print-to-PDF รายงานรายเดือน** — หน้าอยู่ที่ `/report` **public ไม่ต้องล็อกอิน** (ไม่มี session check, ไม่มี middleware.ts; `/admin/report` ถูกลบ = 404 บน prod); ตัดสินแล้ว 2026-11-12 ให้ bundle ฟอนต์ TH Sarabun New ก่อนทดสอบ print จริง

ผู้ใช้ปลายทาง: เจ้าหน้าที่/บุคลากรที่จองห้อง + งานอาคารสถานที่ (ผู้ดูแล)

## Analysis

รีวิวโดย 7 lens (design, codebase-details, zoom-out, comprehension, implementation-readiness, structural, inventive-catalyst) — ค้นหา dedup แล้ว

**ข้อจำกัดของรอบรีวิวนี้ (ต้องเปิดเผย):** harness ไม่รองรับ subagent ซ้อน จึงใช้ fallback ที่ skill กำหนดไว้ = direct dispatch (อ่าน persona 7 ฉบับครบแล้วรีวิวใน context เดียว ไม่ใช่ 7 context แยกอิสระกัน) ทุก citation ในรายงานผ่าน spot-check จริงแล้วในเซสชันหลัก

### ข้อค้นพบหลัก

**[blocker] แผน diagnose ????? ตามลำดับเดิมทำไม่ได้จริง และ 2 จาก 4 สมมติฐานถูกโค้ดคัดทิ้งไปแล้ว** (design, codebase-details, zoom-out, implementation-readiness)
- ส่ง LINE แบบ blind: `lib/line-service.ts:739` เรียก `api.line.me/v2/bot/message/push` แล้วคืน `{success:true}` โดยไม่เก็บ payload/message-id อะไรเลย — "จับ payload จริง" จึงเป็นการเปลี่ยนโค้ดที่ต้องผ่านเกตโปรเจกต์และ deploy ก่อน จึงไม่ใช่ step แรกที่ทำได้
- ไม่มี truncation/slicing เนื้อหาใน send path เลย (grep ทั้ง 2 service — มีแค่ `errorText.slice(0,500)` ตอนเก็บ error ลง queue ที่ `line-service.ts:699`) → สมมติฐาน "ตัดคำขาด combining mark" ไม่มีร่องรอยในโค้ด
- Intl มีแค่บรรทัดค่าธรรมเนียม `totalPrice.toLocaleString("th-TH")` (`line-service.ts:78-80`) ซึ่งใช้เฉพาะ approved card + Telegram ไม่ได้อยู่ใน pending card; dateStr/timeStr สร้างจาก array ภาษาไทย hardcode (`line-service.ts:52-68`)
- ลำดับใหม่ที่ถูกต้อง (zero-deploy ก่อน): (a) scan D1 field ที่ผู้ใช้กรอก (`activity_name`, `coordinator_name`, equipment notes) หา literal `'?'` (b) เทียบการ์ด LINE vs Telegram ของ **booking เดียวกัน** (ทั้งคู่ assemble จาก field D1 ชุดเดียวกัน ผ่าน `lib/booking-service.ts:199` เส้นทางเขียนเดียว) — ถ้า 2 ช่องทางเพี้ยนเหมือนกัน = data-side; ถ้าเฉพาะ LINE = channel-side; เพิ่งค่อย deploy instrumentation จับ payload ทั้ง 3 จุด push (`line-service.ts:672, 739, 839`) เฉพาะเมื่อ data-side สะอาด
- **ผลตรวจจริง 2026-11-12:** prod D1 scan (`meeting_db` remote) — bookings เหลือ 1 row, **ไม่พบ `'?'`** ใน activity_name/project_name/coordinator_name/coordinator_phone/coordinator_line_id/equipment_needed; `scripts/seed-demo-stats.mjs` literals ไทยสะอาด; booking ที่เพี้ยน (BK-202610-XX97) ถูกลบไปพร้อมการเคลียร์ test data → ยูสเซอร์ยืนยันน่าจะเป็น test data เขียนผิด — สรุป root cause เป็น data-side แบบ "probable" (ยืนยันย้อนหลังไม่ได้ 100% เพราะ rows เดิมถูกลบ), ไม่มี code change ที่จำเป็นต่อ encoding path, ขั้นเทียบ LINE-vs-Telegram ข้ามได้ (ไม่มีข้อมูลเพี้ยนเหลือให้เทียบ)

**[major] Item 1 แคบกว่าที่คิด — ระดับ URL ผ่าน prod มาแล้ว** (zoom-out, comprehension, implementation-readiness)
- `handoff.md:340` บันทึก: `/book?room=floor2` ✓, `/book?room=floor7` ✓, CTA บน `/` ส่ง `?room=floor7` ✓ (deploy `d980343f…`); โค้ด type-correct ทั้งสาย: `activeRoom` เป็น `useState<"floor2"|"floor7">` (`app/page.tsx:77`) → href (`:278`) → whitelist (`app/book/page.tsx:31`)
- scenario ที่ยังไม่มีใครทดสอบ: user เก่ามี draft ใน sessionStorage (`suan_dusit_booking_draft_v1`, `lib/booking-store.ts:40`) — hydration (`booking-store.ts:83-101`) กับ prefill effect (`book/page.tsx:29-33`) ตัดสินกันด้วยลำดับการ register effect เฉย ๆ ไม่มีอะไรเอกสารหรือกันไว้ → re-verify ต้องรวมเคสนี้ ไม่ใช่แค่ browser profile สะอาด

**[major] /report เป็น public — เงื่อนไข "ต้องขอ admin credential" เป็นเท็จ** (implementation-readiness, zoom-out, comprehension)
- `app/report/page.tsx:22-49` ไม่มี session check; ไม่มี `middleware.ts` ใน repo; `handoff.md:346,349` ยืนยัน `/report` = 200 ไม่ต้องล็อกอิน, `/admin/report` = 404 (ลบแล้ว) → ทดสอบ print ได้ทันที
- stale record เหลือเฉพาะใน log เก่าของ handoff (`handoff.md:354, 369-374`) — แก้ด้วยหมายเหตุ ไม่ rewrite history

**[major] เกณฑ์ "verify A4 + TH Sarabun" ตรวจสอบไม่ได้ตามที่เขียนอยู่** (design, implementation-readiness, inventive-catalyst)
- ฟอนต์โหลดจาก Google Fonts ตอน render (`app/components/MonthlyReportSheet.tsx:46-50`) และ stack คือ `'TH Sarabun New','TH SarabunPSK','TH Sarabun',Sarabun` (`:59`) → เครื่องที่มี TH Sarabun New ติดตั้งจะได้ PDF embed ฟอนต์ตัวนั้น เครื่องที่ไม่มีจะได้ Google Sarabun (ตัวอักษรใกล้กันแต่คนละตัว) และผลขึ้นกับ remote font fetch เสร็จก่อน print หรือไม่ → ต้องนิยามก่อนทดสอบ: ชื่อฟอนต์ที่ต้องขึ้นใน embedded fonts + วิธีตรวจ

**[major] ความเสี่ยง channel-drift ตอนแก้ ?????** (structural, zoom-out)
- LINE กับ Telegram สร้าง field ซ้ำกันคนละฝั่ง (catering summary `line-service.ts:332-334` vs `telegram-service.ts:223`; บรรทัดค่าธรรมเนียม `:531` vs `:231`) — deploy commit `cdac462` ตัวปัจจุบันมีไว้เพื่อ align สองช่องทางนี้แล้วรอบหนึ่ง → แผนแก้ต้องระบุทั้งสอง channel เสมอ; ถ้า root cause เป็น data-side ก็ไม่ต้องแก้ builder เลย (จึงต้อง bisect ก่อนแก้)

**[major] การ์ด pending — การ์ดที่แสดง ????? — เป็น builder เดียวที่ไม่มี test** (codebase-details, implementation-readiness)
- `tests/phase6-line.test.ts` ครอบคลุมเฉพาะ `buildLineFlexMessage` (approved) ที่ `:78, :379`; ไม่มี test แตะ `buildLinePendingFlexMessage` เลย → PR ที่แก้ต้องเพิ่ม test พร้อม fixture ไทยที่มี combining marks

**[minor] อื่น ๆ:** observability อ่อน (catch default-enabled `line-service.ts:93-95`, silent catch `:126-128`, send catch แค่ console.error `:760-761`); catalog ห้องซ้ำ 4+ จุด (`ROOM_NAMES` `line-service.ts:24`, `ROOM_DATA` `page.tsx:37`, whitelist `book/page.tsx:31`, ตาราง `rooms`); copy ขัดกัน "3 ขั้นตอน" (`page.tsx:256`) vs "5 ขั้นตอน" (`page.tsx:285`) — จดไว้ ห้ามให้กลายเป็น scope creep; header CTA generic เป็นพฤติกรรมที่ควรประกาศเป็น non-goal เพื่อไม่ต้องมาถกใหม่

### ผลจาก inventive-catalyst (ทางแก้ที่กำจัด trade-off)

1. **Self-evidencing notifications** — เขียน payload JSON ลง notification queue row ที่มีอยู่แล้ว (`line-service.ts:699` เก็บ errorText ได้) ที่ chokepoint เดียวครอบ 3 จุด push → ทุกแจ้งเตือนเอกสารตัวเอง, diagnose ครั้งหน้าไม่ต้อง deploy ใหม่; trade-off ที่ต้องประกาศ: storage เพิ่ม + PII (ชื่อ/เบอร์ผู้ประสานงาน) ซ้ำใน queue copy → ต้องมี retention rule
2. **Deterministic print font** — ถ้าต้องการ TH Sarabun New จริงทุกเครื่อง: bundle เป็น @font-face woff2 (~100-300KB/weight + ตรวจ license — TH Sarabun New เป็นฟอนต์ฟรีของ SIPA/NECTEC แต่ต้องยืนยันก่อนแถมไฟล์); ถ้ายอมรับ Google Sarabun ก็ไม่ต้องทำอะไร แต่ต้องเขียนยอมรับลงรายการ
3. **Prefill merge ใน store hydration** — ทางแก้เชิงโครงสร้างของเคส draft-vs-prefill แต่ **ไม่แนะนำให้ทำตอนนี้** (ผูก store เข้ากับ URL ประเด็นเดียวกัน) → จด dependency ไว้ในแผนพอ

## Goals vs. Non-Goals

**In-Scope Goals**
1. Re-verify CTA prefill บน prod deploy ปัจจุบัน (`cdac462`) รวมเคส returning user ที่มี sessionStorage draft — ถ้าเจอ draft ชนะ prefill ถือเป็นบั๊กใหม่ ไม่ใช่ verification miss
2. Harden การ์ด pending ต่อ ????? — เพิ่ม pending-builder test (fixture ไทย combining marks) + queue-row payload capture ตามที่ตัดสินแล้ว (root cause สรุป = test data เขียนผิด, D1 scan สะอาดแล้ว; ถ้า `?????` กลับมาบน booking จริง ใช้ recipe diagnose ในหัวข้อ Analysis)
3. Bundle TH Sarabun New เป็น @font-face woff2 (ตรวจ license ก่อนแถมไฟล์) แล้วทดสอบ print-to-PDF จริงบนเบราว์เซอร์ (chrome-devtools-cli) — เกณฑ์ผ่าน = embedded font ในไฟล์ PDF เป็น TH Sarabun New ทุกเครื่อง
4. แก้ stale records: memory 3 ไฟล์ (ทำแล้วระหว่างเซสชันนี้) + หมายเหตุใน handoff log เก่า

**Out-of-Scope Non-Goals**
- Header CTA ไม่ prefill ห้อง (generic อย่างมีเจตนา — ห้องไม่มี context ร่วมทุกหน้า)
- ไม่ refactor room catalog ที่ซ้ำ 4+ จุด (แต่จดว่าเพิ่มห้องที่ 3 ต้องแตะทุกจุด)
- ไม่ refactor store hydration สำหรับ prefill (จด dependency พอ)
- ไม่ทำ server-side PDF generation (ตัดสินใจไปแล้ว — print dialog เซฟ PDF ได้)
- ไม่ rewrite handoff history (แก้เฉพาะหมายเหตุ)

## Alternatives Weighed

- **จับ payload เป็น step แรกของ diagnose ?????** — Rejected: send path blind (`line-service.ts:739`), ต้อง deploy ก่อน; bisect zero-deploy ถูกกว่าและตัดสินได้ก่อน
- **Truncation/combining-mark เป็น suspect หลัก** — Rejected ด้วยหลักฐาน: ไม่มี slicing เนื้อหาใน send path
- **Intl/workerd เป็น suspect หลัก** — Rejected: Intl มีเฉพาะบรรทัดค่าธรรมเนียม (`line-service.ts:78-80`) ซึ่งไม่อยู่ใน pending card
- **เตรียม admin credential สำหรับ /report** — Rejected: หน้า public ไม่มี middleware
- **ทำ server-side PDF generation** — Rejected มาก่อนโดยยูสเซอร์ (print dialog พอ; Workers รัน headless browser ไม่ได้)
- **ยอมรับ Google Sarabun ใน PDF เป็นเกณฑ์ผ่าน** — Rejected by user decision (2026-11-12): ต้องการผลฟอนต์เดียวกันทุกเครื่องตามแบบเอกสารราชการ → เลือก bundle TH Sarabun New
- **ย้าย prefill เข้า store hydration merge** — Deferred: ผูก store กับ URL; จด dependency แทน
- **ครอบ 3 push sites ด้วย log เฉพาะกิจ** — Rejected by user decision (2026-11-12): เลือก chokepoint เดียวแบบ queue-row pattern แทน (self-evidencing, diagnose ครั้งหน้าไม่ต้อง deploy ใหม่)

## Key Decisions & Staging for Next Steps

1. **ลำดับ diagnose ????? (ตาม blocker) — ดำเนินการแล้ว 2026-11-12:** D1 `'?'` scan เสร็จ (สะอาด, เหลือ 1 row), seed literals สะอาด, ขั้นเทียบ channels ข้าม (ไม่มีข้อมูลเพี้ยนเหลือ) — การเพิ่ม instrumentation (queue-row capture ตามข้อ 3) เป็น code change ต้องผ่านเกตเต็ม (npm test + typecheck + build:worker → deploy → handoff.md)
2. **ตัดสินแล้ว 2026-11-12 — font acceptance = bundle TH Sarabun New** (ยูสเซอร์เลือก): เพิ่ม @font-face woff2 (~100-300KB/weight) ให้ชนะ font stack เดิม (`MonthlyReportSheet.tsx:59`), ตรวจ license (SIPA/NECTEC) ก่อนแถมไฟล์, ผ่านเกตเต็ม; เกณฑ์ผ่าน print test = PDF embed TH Sarabun New ทุกเครื่อง (Rejected by user: ยอมรับ Google Sarabun)
3. **ตัดสินแล้ว 2026-11-12 — capture design = เก็บ payload JSON ลง notification queue row** (ยูสเซอร์เลือก): chokepoint เดียวครอบทั้ง 3 จุด push (`line-service.ts:672/739/839`), ใช้เฉพาะเมื่อ bisect พบ data-side สะอาด; ต้องกำหนด retention/trim rule สำหรับ PII (ชื่อ/เบอร์ผู้ประสานงาน) ใน queue copy (Rejected: temp log เฉพาะกิจ)
4. **Item 1 rescope** เป็น regression re-check บน deploy ปัจจุบัน + draft scenario (ไม่ใช่งาน implement)
5. **Item 3 rescope** — ทิ้ง credential step; เพิ่มงาน bundle ฟอนต์ตามข้อ 2 ก่อนทดสอบ
6. **ยูสเซอร์ตอบ (ค) แล้ว 2026-11-12:** น่าจะเป็นข้อมูลตัวอย่างทดสอบที่เขียนผิด — สอดคล้องหลักฐานทั้งหมด (เพี้ยนเฉพาะ field ผู้ใช้กรอกบนบาง card, ปัจจุบัน D1 สะอาด, seed scripts สะอาด) — บันทึกเป็น root cause "probable, data-side" เพราะ rows เดิมถูกลบ ยืนยันย้อนหลัง 100% ไม่ได้
7. ทุก PR ผ่านเกตมาตรฐาน (npm test / typecheck / build:worker) → commit → deploy → อัปเดต handoff.md ตาม standing rule
