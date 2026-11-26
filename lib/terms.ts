/**
 * Booking terms & PDPA notice shown at step 5 of the booking form.
 * Edit the text here; bump TERMS_VERSION whenever the wording changes so each booking
 * records which version the booker accepted (bookings.terms_version).
 *
 * v2 (2026-11): cancellation must be reported to staff, deposit deadline, internal-unit
 * verification, disclosure of LINE/Telegram staff notifications, "acknowledge" instead of "consent".
 * v3 (2026-11): staff contact (booking coordinator name + phone) added to the cancellation, PDPA-rights and weekend notices.
 * Still needed from the university: legal review and privacy-notice link.
 */
export const TERMS_VERSION = '2026-11-v5';

/** Staff contact shown wherever the booker must reach the officer. */
export const TERMS_CONTACT = 'เจ้าหน้าที่ประสานงานจองห้องประชุม คุณนาถลดา ศรียะพันธ์ โทร 0850328101';

export const TERMS_BOOKING_TITLE = 'เงื่อนไขการจองและการใช้ห้อง';
export const TERMS_BOOKING_ITEMS: string[] = [
  'ยกเลิกการจองล่วงหน้าไม่น้อยกว่า 7 วันก่อนวันใช้งาน คืนเงินประกันเต็มจำนวน',
  'ยกเลิกการจองน้อยกว่า 7 วันก่อนวันใช้งาน ไม่คืนเงินประกัน',
  `การยกเลิกต้องแจ้งเจ้าหน้าที่พร้อมรหัสอ้างอิงการจอง (${TERMS_CONTACT}) โดยนับวันจากวันที่เจ้าหน้าที่ได้รับแจ้ง`,
  'คำขอจองจะสมบูรณ์เมื่อเจ้าหน้าที่อนุมัติและได้รับเงินประกันตามที่แจ้ง โดยต้องชำระภายในกำหนดที่เจ้าหน้าที่แจ้ง หากไม่ชำระตามกำหนด เจ้าหน้าที่อาจยกเลิกคำขอและคืนช่วงเวลาให้ผู้อื่น',
  'หากเกิดความเสียหายต่อห้อง อุปกรณ์ หรือทรัพย์สินของมหาวิทยาลัย ผู้จองต้องรับผิดชอบ โดยหักจากเงินประกันก่อน และชำระส่วนที่เกินเอง',
  'หน่วยงานภายในมหาวิทยาลัยที่เลือกใช้ฟรีจะได้รับการยกเว้นค่าห้องและเงินประกันภายหลังการตรวจสอบ หากพบว่าไม่ใช่หน่วยงานภายใน เจ้าหน้าที่จะปรับเป็นอัตราปกติ',
];
export const TERMS_BOOKING_CHECKBOX = 'ข้าพเจ้ายอมรับเงื่อนไขการจองและการใช้ห้องข้างต้น';

export const TERMS_PDPA_TITLE = 'ประกาศการคุ้มครองข้อมูลส่วนบุคคล (PDPA)';
export const TERMS_PDPA_TEXT =
  'มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง เป็นผู้เก็บและใช้ข้อมูลที่ท่านกรอก (ชื่อ เบอร์โทร อีเมล LINE ข้อมูลหน่วยงาน และข้อมูลออกใบเสร็จ) เพื่อพิจารณาคำขอจอง ติดต่อประสานงาน เตรียมห้องและอาหาร และออกเอกสารทางการเงินเท่านั้น ' +
  'เมื่อมีคำขอจองและเมื่ออนุมัติ ระบบจะแจ้งเตือนเจ้าหน้าที่ผ่านกลุ่มแชท LINE และ Telegram ซึ่งเป็นแพลตฟอร์มภายนอก โดยแสดงชื่อ เบอร์โทร LINE ID และรายละเอียดการจอง แต่ไม่ส่งอีเมล ที่อยู่ และเลขประจำตัวผู้เสียภาษี ' +
  'เมื่อคำขอไม่ได้รับอนุมัติ ถูกยกเลิก หรือเจ้าหน้าที่เปลี่ยนประเภทงาน จะแจ้งเฉพาะกลุ่ม Telegram โดยแสดงรายละเอียดการจองและเหตุผลที่ไม่อนุมัติ โดยไม่แสดงข้อมูลติดต่อของผู้จอง ' +
  'ข้อมูลจะถูกเก็บรักษาตามระยะเวลาที่กฎหมายและระเบียบของมหาวิทยาลัยกำหนด ท่านขอเข้าถึง แก้ไข หรือขอให้ลบข้อมูลของท่านได้ตามสิทธิที่กฎหมายกำหนด โดยติดต่อ' + TERMS_CONTACT + ' พร้อมรหัสอ้างอิงการจอง';
export const TERMS_PDPA_CHECKBOX = 'ข้าพเจ้ารับทราบประกาศการคุ้มครองข้อมูลส่วนบุคคลข้างต้น';
