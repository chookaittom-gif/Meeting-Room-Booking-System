/**
 * Booking terms & PDPA notice shown at step 5 of the booking form.
 * Edit the text here; bump TERMS_VERSION whenever the wording changes so each booking
 * records which version the booker accepted (bookings.terms_version).
 */
export const TERMS_VERSION = '2026-11-v1';

export const TERMS_BOOKING_TITLE = 'เงื่อนไขการจองและการใช้ห้อง';
export const TERMS_BOOKING_ITEMS: string[] = [
  'ยกเลิกการจองล่วงหน้าไม่น้อยกว่า 7 วันก่อนวันใช้งาน คืนเงินประกันเต็มจำนวน',
  'ยกเลิกการจองน้อยกว่า 7 วันก่อนวันใช้งาน ไม่คืนเงินประกัน',
  'หากเกิดความเสียหายต่อห้อง อุปกรณ์ หรือทรัพย์สินของมหาวิทยาลัย ผู้จองต้องรับผิดชอบ โดยหักจากเงินประกันก่อน และชำระส่วนที่เกินเอง',
  'คำขอจองจะสมบูรณ์เมื่อเจ้าหน้าที่อนุมัติและได้รับเงินประกันตามที่แจ้ง',
];
export const TERMS_BOOKING_CHECKBOX = 'ข้าพเจ้ายอมรับเงื่อนไขการจองและการใช้ห้องข้างต้น';

export const TERMS_PDPA_TITLE = 'การคุ้มครองข้อมูลส่วนบุคคล (PDPA)';
export const TERMS_PDPA_TEXT =
  'มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง เก็บและใช้ข้อมูลที่ท่านกรอก (ชื่อ เบอร์โทร อีเมล ข้อมูลหน่วยงาน และข้อมูลออกใบเสร็จ) เพื่อพิจารณาคำขอจอง ติดต่อประสานงาน เตรียมห้องและอาหาร และออกเอกสารทางการเงินเท่านั้น โดยเปิดเผยเฉพาะเจ้าหน้าที่ที่เกี่ยวข้อง และเก็บรักษาตามระยะเวลาที่กฎหมายกำหนด';
export const TERMS_PDPA_CHECKBOX = 'ข้าพเจ้ารับทราบและยินยอมให้เก็บ ใช้ ข้อมูลส่วนบุคคลตามวัตถุประสงค์ข้างต้น';
