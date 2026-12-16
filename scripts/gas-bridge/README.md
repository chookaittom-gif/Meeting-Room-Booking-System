# คู่มือเชื่อมต่อ Google Apps Script Bridge (Google Drive + ส่งอีเมลฟรี)

สคริปต์ใน [Code.gs](./Code.gs) ทำหน้าที่เป็นตัวกลางเชื่อมต่อกับ:
1. **Google Drive โฟลเดอร์ `1HEWe7rFte4NFopKH2YnhbAvewZljWyNP`** (สร้างโฟลเดอร์ย่อย `slips/` และ `layouts/` ให้อัตโนมัติ)
2. **Gmail / Google Workspace MailApp** สำหรับส่งอีเมลแจ้งรายละเอียดการจอง (รอบที่ 1) และอีเมลแนบสลิป + ข้อมูลใบเสร็จหลังอนุมัติ (รอบที่ 2)

---

## ขั้นตอนติดตั้ง (ทำครั้งเดียว ~3 นาที)

### 1. สร้างโปรเจกต์ Google Apps Script
1. เปิด https://script.google.com ด้วยบัญชี Google ที่มีสิทธิ์เขียนในโฟลเดอร์ Drive `1HEWe7rFte4NFopKH2YnhbAvewZljWyNP`
2. กด **New project** และคัดลอกโค้ดทั้งหมดจากไฟล์ `scripts/gas-bridge/Code.gs` ไปวางทับใน `Code.gs`

### 2. ตั้งค่า `BRIDGE_SECRET`
1. กดไอคอนรูปเฟือง **Project Settings** ด้านซ้าย
2. เลื่อนลงไปที่ **Script Properties** → กด **Add script property**
   - Property: `BRIDGE_SECRET`
   - Value: ตั้งรหัสสุ่มยาว ๆ (เช่น `sdu_lp_bridge_2026_xxxx` เก็บไว้ใช้ในขั้นที่ 4)
3. *(ไม่บังคับ)* ถ้าอยากเปลี่ยนโฟลเดอร์ Drive ปลายทางในอนาคต เพิ่ม `DRIVE_ROOT_FOLDER_ID` ได้เลย (ค่าเริ่มต้นคือ `1HEWe7rFte4NFopKH2YnhbAvewZljWyNP`)

### 3. Deploy เป็น Web App
1. กดปุ่ม **Deploy** → **New deployment**
2. ช่อง Select type เลือก **Web app**
3. ตั้งค่า:
   - **Execute as:** `Me` (บัญชี Google ของคุณ)
   - **Who has access:** `Anyone` *(ปลอดภัยเพราะโค้ดตรวจสอบ `BRIDGE_SECRET` ทุกครั้งก่อนทำงาน)*
4. กด **Deploy** → กด **Authorize access** เพื่ออนุญาตสิทธิ์ Drive และ MailApp → คัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`)

### 4. ตั้งค่า Secrets ใน Cloudflare Workers (และใน `.dev.vars` สำหรับรันทดสอบในเครื่อง)
รันคำสั่งในโฟลเดอร์โปรเจกต์:
```powershell
npx wrangler secret put GAS_BRIDGE_URL
# วาง Web app URL จากขั้นที่ 3

npx wrangler secret put GAS_BRIDGE_SECRET
# วางค่า BRIDGE_SECRET เดียวกับขั้นที่ 2
```

หากต้องการทดสอบในเครื่อง (`.dev.vars`):
```env
GAS_BRIDGE_URL=https://script.google.com/macros/s/.../exec
GAS_BRIDGE_SECRET=ค่า_BRIDGE_SECRET_ของคุณ
```

> **หมายเหตุเรื่องการย้ายไป MariaDB ในอนาคต:** ตาราง `bookings` เก็บเฉพาะ `payment_slip_file_id` และ `payment_slip_url` (ไม่เก็บ binary ภาพในฐานข้อมูล) จึงสามารถย้ายข้อมูลหรือเปลี่ยนปลายทางเก็บไฟล์ได้ทันทีโดยไม่ต้องแก้โครงสร้างข้อมูลหลัก
