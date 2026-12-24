import { speakerCount, foodGroupsOf, foodAudienceLabel, formatSnackTimes } from './booking-extras';
import { FOOD_CATALOG, FoodItemCatalog, SNACK_SET_CODES, MAX_LAYOUT_IMAGES, lunchHeadcountForItem, CreateBookingPayload, BookingRecord, BookingStatus, MeetingType, TableLayout, ROOM_FEE_CATALOG, RoomFeeInfo, RoomRateTier, resolveRoomRateTier, isMeetingTypeAllowedForRoom, MAX_BOOKING_DAYS, MAX_SETUP_DAYS_BEFORE, isValidThaiTaxId, isValidEmail, ONLINE_MEETING_PLATFORMS, MAX_ONLINE_PLATFORM_OTHER, isValidMeetingUrl, getRoomFixedLayout, getRoomName, FOOD_GROUPS, FoodAudience } from './types';
import { formatThaiEpochDate, formatThaiEpochTime } from './date-utils';
import { getEffectiveFoodCatalog } from './food-catalog';
import { getEffectiveRoomFeeCatalog } from './room-fees';
export { isValidThaiTaxId, isValidEmail, isSduEmail } from './types';
import type { BusyRange } from './availability';

export class BookingConflictError extends Error {
  constructor(
    message = 'ห้องไม่ว่างในช่วงเวลาที่เลือก กรุณาเลือกเวลาอื่นหรือติดต่อผู้ดูแล',
    public conflicts: BusyRange[] = []
  ) {
    super(message);
    this.name = 'BookingConflictError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class StatusTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatusTransitionError';
  }
}

// Convert UTC seconds to Bangkok hour (0-23)
export function getBangkokHour(epochSec: number): { hour: number; minute: number } {
  const date = new Date(epochSec * 1000);
  // UTC+7
  const bangkokDate = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return {
    hour: bangkokDate.getUTCHours(),
    minute: bangkokDate.getUTCMinutes(),
  };
}

export const MAX_ITEM_QUANTITY = 2000;
const MAX_NOTES = 1000;
const MAX_REASON = 500;
const TABLE_LAYOUTS: readonly TableLayout[] = ['theater', 'classroom', 'cluster', 'ushape', 'boardroom', 'hollow_square'];

const MEETING_TYPES: readonly MeetingType[] = ['seminar', 'small_group', 'wedding', 'internal'];

/** Own-key lookup: untrusted keys like 'constructor' must not hit Object.prototype. */
const has = (obj: object, key: unknown): boolean => typeof key === 'string' && Object.hasOwn(obj, key);

const isCount = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** The public API takes any JSON, so types and sizes are checked before anything reads them. */
function validateShape(payload: CreateBookingPayload) {
  const text: [unknown, string, number][] = [
    [payload.request_key, 'request_key', 100],
    [payload.activity_name, 'ชื่อกิจกรรม', 200],
    [payload.project_name, 'ชื่อโครงการ', 200],
    [payload.coordinator_name, 'ชื่อผู้ประสานงาน', 200],
    [payload.coordinator_phone, 'เบอร์โทรศัพท์', 20],
    [payload.coordinator_line_id, 'LINE ID', 100],
    [payload.organization_name, 'ชื่อหน่วยงาน', 200],
    [payload.coordinator_email, 'อีเมล', 200],
    [payload.equipment_needed, 'ข้อมูลอุปกรณ์', 4000],
  ];
  for (const [value, label, max] of text) {
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') throw new ValidationError(`รูปแบบ${label}ไม่ถูกต้อง`);
    if (value.length > max) throw new ValidationError(`${label}ยาวเกินไป (ไม่เกิน ${max} ตัวอักษร)`);
  }
  if (payload.equipment_needed) {
    let parsed: { other?: unknown; notes?: unknown } | null = null;
    try {
      parsed = JSON.parse(payload.equipment_needed);
    } catch {
      // plain text is allowed; the overall length is already capped
    }
    for (const note of [parsed?.other, parsed?.notes]) {
      if (typeof note === 'string' && note.length > MAX_NOTES) {
        throw new ValidationError(`หมายเหตุยาวเกินไป (ไม่เกิน ${MAX_NOTES} ตัวอักษร)`);
      }
    }
  }
  if (!Number.isSafeInteger(payload.starts_at) || !Number.isSafeInteger(payload.ends_at)) {
    throw new ValidationError('วันและเวลาที่จองไม่ถูกต้อง');
  }
  if (!Number.isInteger(payload.attendees_count)) {
    throw new ValidationError('จำนวนผู้เข้าร่วมต้องเป็นจำนวนเต็ม');
  }
  if (!isCount(payload.staff_count, 0, 1000)) {
    throw new ValidationError('จำนวนเจ้าหน้าที่ต้องเป็นจำนวนเต็ม 0 – 1,000');
  }
  for (const seats of [payload.vvip_seats, payload.vip_seats]) {
    if (seats !== undefined && seats !== null && !isCount(seats, 0, 1000)) {
      throw new ValidationError('จำนวนที่นั่ง VIP ต้องเป็นจำนวนเต็ม 0 – 1,000');
    }
  }
  if (!TABLE_LAYOUTS.includes(payload.table_layout)) {
    throw new ValidationError('รูปแบบผังโต๊ะไม่ถูกต้อง');
  }
  const fixedLayout = getRoomFixedLayout(payload.room_id);
  if (fixedLayout && payload.table_layout !== fixedLayout) {
    throw new ValidationError('ห้องนี้จัดได้เฉพาะรูปแบบ Boardroom เท่านั้น');
  }
  if (!MEETING_TYPES.includes(payload.meeting_type)) {
    throw new ValidationError('ประเภทงานไม่ถูกต้อง');
  }
  const inv = payload.invoice;
  if (inv !== undefined && inv !== null) {
    if (typeof inv !== 'object') throw new ValidationError('รูปแบบข้อมูลใบเสร็จไม่ถูกต้อง');
    const fields: [unknown, number, boolean][] = [[inv.name, 200, true], [inv.address, 500, true], [inv.tax_id, 20, true], [inv.branch, 100, false]];
    for (const [value, max, required] of fields) {
      if (!required && (value === undefined || value === null)) continue;
      if (typeof value !== 'string' || value.length > max) throw new ValidationError('รูปแบบข้อมูลใบเสร็จไม่ถูกต้อง');
    }
  }
  const extra = payload.extra_details;
  if (extra !== undefined && extra !== null) {
    const isObj = (v: unknown) => v === undefined || v === null || (typeof v === 'object' && !Array.isArray(v));
    if (!isObj(extra) || !isObj(extra.diet) || !isObj(extra.snack_times) || !isObj(extra.online_meeting)) {
      throw new ValidationError('รูปแบบข้อมูลเพิ่มเติมไม่ถูกต้อง');
    }
    const note = extra.diet?.allergy_note;
    const times = [extra.snack_times?.morning, extra.snack_times?.afternoon];
    if ((note !== undefined && note !== null && typeof note !== 'string') || times.some((t) => t !== undefined && t !== null && typeof t !== 'string')) {
      throw new ValidationError('รูปแบบข้อมูลเพิ่มเติมไม่ถูกต้อง');
    }
    const om = extra.online_meeting;
    if (om && [om.platform, om.platform_other, om.url].some((v) => v !== undefined && v !== null && typeof v !== 'string')) {
      throw new ValidationError('รูปแบบข้อมูลการประชุมออนไลน์ไม่ถูกต้อง');
    }
    if (extra.layout_images !== undefined && extra.layout_images !== null) {
      if (!Array.isArray(extra.layout_images) || extra.layout_images.length > MAX_LAYOUT_IMAGES) {
        throw new ValidationError(`แนบรูปภาพตัวอย่างการจัดโต๊ะได้สูงสุด ${MAX_LAYOUT_IMAGES} รูป`);
      }
      for (const img of extra.layout_images) {
        if (
          !img ||
          typeof img !== 'object' ||
          typeof img.file_id !== 'string' ||
          typeof img.file_url !== 'string' ||
          typeof img.name !== 'string'
        ) {
          throw new ValidationError('รูปแบบข้อมูลภาพตัวอย่างการจัดโต๊ะไม่ถูกต้อง');
        }
      }
    }
  }
}

export function validateBookingPayload(payload: CreateBookingPayload, roomCapacity: number) {
  validateShape(payload);
  if (!payload.request_key || payload.request_key.trim().length === 0) {
    throw new ValidationError('จำเป็นต้องระบุ request_key');
  }
  if (!payload.activity_name?.trim()) {
    throw new ValidationError('จำเป็นต้องระบุชื่อกิจกรรม');
  }
  if (!payload.coordinator_name?.trim()) {
    throw new ValidationError('จำเป็นต้องระบุชื่อผู้ประสานงาน');
  }
  
  // Phone: 10 digits starting with 0
  const phoneClean = payload.coordinator_phone?.replace(/[-\s]/g, '') || '';
  if (!/^0\d{9}$/.test(phoneClean)) {
    throw new ValidationError('เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลักและขึ้นต้นด้วย 0 (เช่น 0812345678)');
  }

  if (payload.attendees_count <= 0) {
    throw new ValidationError('จำนวนผู้เข้าร่วมต้องมากกว่า 0');
  }

  if (payload.staff_count < 0) {
    throw new ValidationError('จำนวนเจ้าหน้าที่ต้องไม่ติดลบ');
  }

  // Meeting type restriction: wedding only allowed in floor7 & floor2
  if (!isMeetingTypeAllowedForRoom(payload.room_id, payload.meeting_type)) {
    throw new ValidationError('การจัดเลี้ยงและงานแต่งงานรองรับเฉพาะห้องประชุมอาคารประถมศึกษา ชั้น 7 และห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2 เท่านั้น');
  }

  // Capacity rule: everyone (attendees + staff, speakers inside staff) against roomCapacity
  if (payload.attendees_count + payload.staff_count > roomCapacity) {
    throw new ValidationError(`จำนวนคนรวม (${payload.attendees_count + payload.staff_count} คน) เกินความจุสูงสุดของห้อง (${roomCapacity} คน)`);
  }

  // Duration: min 2 hours (7200 seconds)
  const duration = payload.ends_at - payload.starts_at;
  if (duration < 7200) {
    throw new ValidationError('เวลาจองขั้นต่ำต้องไม่น้อยกว่า 2 ชั่วโมง');
  }

  // Allowed booking window: same day Bangkok time (UTC+7), no 06:00-19:00 cutoff.
  // Outside 08:30 - 16:30 is "นอกเวลาราชการ" (flagged, staff decide on approval).
  const startLocal = getBangkokHour(payload.starts_at);
  const endLocal = getBangkokHour(payload.ends_at);

  const startMins = startLocal.hour * 60 + startLocal.minute;
  const endMins = endLocal.hour * 60 + endLocal.minute;

  if (endMins <= startMins || duration >= 86400) {
    throw new ValidationError('เวลาเริ่มและสิ้นสุดต้องอยู่ภายในวันเดียวกัน และเวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น');
  }

  const days = payload.days ?? 1;
  if (!Number.isInteger(days) || days < 1 || days > MAX_BOOKING_DAYS) {
    throw new ValidationError(`จองต่อเนื่องได้ไม่เกิน ${MAX_BOOKING_DAYS} วัน`);
  }

  // Advance booking check: max 365 days
  const now = Math.floor(Date.now() / 1000);
  if (payload.starts_at < now - 300) { // allow 5 mins grace for network latency
    throw new ValidationError('ไม่สามารถจองเวลาย้อนหลังได้');
  }
  // ponytail: end of 365th calendar day in Bangkok (UTC+7)
  const bkkNow = new Date((now + 7 * 3600) * 1000);
  bkkNow.setUTCHours(23, 59, 59, 0);
  const maxAdvanceSec = Math.floor(bkkNow.getTime() / 1000) - 7 * 3600 + (365 * 86400);
  if (payload.starts_at + (days - 1) * 86400 > maxAdvanceSec) {
    throw new ValidationError('สามารถจองล่วงหน้าได้ไม่เกิน 365 วัน');
  }

  // Per-day menus (multi-day only): one item list per booked day
  if (payload.items_by_day !== undefined) {
    if (days <= 1 || !Array.isArray(payload.items_by_day) || payload.items_by_day.length !== days) {
      throw new ValidationError('รายการอาหารรายวันต้องมีจำนวนเท่ากับจำนวนวันที่จอง');
    }
  }

  // Items validation (shared list + every per-day list)
  for (const list of [payload.items, ...(payload.items_by_day ?? [])]) {
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list) || list.length > 50) throw new ValidationError('รูปแบบรายการอาหารไม่ถูกต้อง');
    const lunchCodes = new Set<string>();
    const snackSetCodes = new Set<string>();
    for (const item of list) {
      if (!item || !has(FOOD_CATALOG, item.item_code)) {
        throw new ValidationError(`ไม่พบรายการอาหาร/เครื่องดื่มรหัส: ${item?.item_code}`);
      }
      if (!isCount(item.quantity, 1, MAX_ITEM_QUANTITY)) {
        throw new ValidationError(`จำนวนของ ${FOOD_CATALOG[item.item_code].name} ต้องเป็นจำนวนเต็ม 1 – ${MAX_ITEM_QUANTITY.toLocaleString('en-US')}`);
      }
      if (FOOD_CATALOG[item.item_code].category === 'lunch') {
        lunchCodes.add(item.item_code);
      }
      if ((SNACK_SET_CODES as readonly string[]).includes(item.item_code)) {
        snackSetCodes.add(item.item_code);
      }
    }
    if (lunchCodes.size > 1) {
      throw new ValidationError('สามารถเลือกอาหารกลางวันได้เพียง 1 ประเภทต่อวันเท่านั้น');
    }
    if (snackSetCodes.size > 1) {
      throw new ValidationError('สามารถเลือกชุดอาหารว่างได้เพียง 1 แบบต่อวันเท่านั้น (สามารถสั่งเครื่องดื่มเสริมเพิ่มได้)');
    }
  }

  validateOrgAndExtraFields(payload);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Optional organization / invoice / setup / extra-details fields. Only validated when provided. */
function validateOrgAndExtraFields(payload: CreateBookingPayload) {
  if (payload.organization_name !== undefined && payload.organization_name.trim().length > 200) {
    throw new ValidationError('ชื่อหน่วยงานยาวเกินไป');
  }
  const email = payload.coordinator_email?.trim();
  if (email && !isValidEmail(email)) {
    throw new ValidationError('รูปแบบอีเมลไม่ถูกต้อง');
  }

  const inv = payload.invoice;
  if (inv) {
    if (!inv.name?.trim() || !inv.address?.trim()) {
      throw new ValidationError('กรุณากรอกชื่อและที่อยู่ สำหรับออกใบเสร็จ/ใบแจ้งหนี้ให้ครบ');
    }
    if (!isValidThaiTaxId((inv.tax_id || '').replace(/[-\s]/g, ''))) {
      throw new ValidationError('เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง (13 หลัก)');
    }
  }

  if (payload.setup_starts_at !== undefined && payload.setup_starts_at !== null) {
    const setup = payload.setup_starts_at;
    const lead = payload.starts_at - setup;
    const bkkDay = (t: number) => Math.floor((t + 7 * 3600) / 86400); // Bangkok calendar day index
    const daysBefore = bkkDay(payload.starts_at) - bkkDay(setup);
    if (!Number.isInteger(setup) || lead <= 0 || daysBefore > MAX_SETUP_DAYS_BEFORE) {
      throw new ValidationError('เวลาเข้าจัดเตรียมต้องอยู่ก่อนเวลาเริ่ม และไม่เกิน 2 วันก่อนวันจัดงาน');
    }
    // Same 5-min grace as starts_at: a past setup time would block against bookings already over.
    if (setup < Math.floor(Date.now() / 1000) - 300) {
      throw new ValidationError('เวลาเข้าจัดเตรียมต้องไม่เป็นเวลาที่ผ่านมาแล้ว');
    }
  }

  if (payload.payment_method != null && payload.payment_method !== 'transfer' && payload.payment_method !== 'cash') {
    throw new ValidationError('ช่องทางชำระเงินไม่ถูกต้อง');
  }

  const audience = payload.extra_details?.food_audience;
  if (audience && Object.values(audience).some((v) => v !== undefined && !isFoodAudience(v))) {
    throw new ValidationError('ข้อมูลกลุ่มผู้รับอาหารไม่ถูกต้อง');
  }
  const speakers = payload.extra_details?.speaker_count;
  if (speakers !== undefined && !isCount(speakers, 0, 1000)) {
    throw new ValidationError('จำนวนวิทยากรต้องเป็นจำนวนเต็ม 0 – 1,000');
  }
  if (Number(speakers ?? 0) > payload.staff_count) {
    throw new ValidationError('จำนวนวิทยากรต้องไม่เกินจำนวนผู้จัดงาน/เจ้าหน้าที่ (รวมวิทยากรแล้ว)');
  }

  const diet = payload.extra_details?.diet;
  if (diet) {
    for (const k of ['halal', 'vegetarian', 'jay', 'allergy'] as const) {
      const v = diet[k];
      if (v !== undefined && !isCount(v, 0, MAX_ITEM_QUANTITY)) {
        throw new ValidationError(`จำนวนอาหารพิเศษต้องเป็นจำนวนเต็ม 0 – ${MAX_ITEM_QUANTITY.toLocaleString('en-US')}`);
      }
    }
    if ((diet.allergy_note?.length ?? 0) > 500) throw new ValidationError('ข้อมูลการแพ้อาหารยาวเกินไป');
    const dietTotal = (diet.halal || 0) + (diet.vegetarian || 0) + (diet.jay || 0) + (diet.allergy || 0);
    if (dietTotal > 0) {
      const itemLists = payload.items_by_day ?? [payload.items];
      for (const list of itemLists) {
        if (!Array.isArray(list)) continue;
        const lunchHeadcount = list.reduce(
          (sum, it) => sum + lunchHeadcountForItem(it.item_code, it.quantity),
          0
        );
        if (lunchHeadcount > 0 && dietTotal > lunchHeadcount) {
          throw new ValidationError(`จำนวนอาหารพิเศษและแพ้อาหารรวม (${dietTotal} คน) ต้องไม่เกินจำนวนอาหารกลางวันที่สั่ง (${lunchHeadcount} คน)`);
        }
      }
    }
  }
  const times = payload.extra_details?.snack_times;
  if (times) {
    for (const t of [times.morning, times.afternoon]) {
      if (t && !HHMM.test(t)) throw new ValidationError('รูปแบบเวลาเสิร์ฟอาหารว่างไม่ถูกต้อง');
    }
  }
  const om = payload.extra_details?.online_meeting;
  if (om) {
    if (!Object.prototype.hasOwnProperty.call(ONLINE_MEETING_PLATFORMS, om.platform)) {
      throw new ValidationError('กรุณาเลือกแพลตฟอร์มการประชุมออนไลน์ให้ถูกต้อง');
    }
    if (om.platform === 'other') {
      const name = (om.platform_other ?? '').trim();
      if (!name) throw new ValidationError('กรุณาระบุชื่อแพลตฟอร์มการประชุมออนไลน์');
      if (name.length > MAX_ONLINE_PLATFORM_OTHER) throw new ValidationError('ชื่อแพลตฟอร์มการประชุมออนไลน์ยาวเกินไป');
    }
    const url = (om.url ?? '').trim();
    if (!url) throw new ValidationError('กรุณากรอกลิงก์ประชุมออนไลน์ (หรือเลือก "ไม่มี")');
    if (!isValidMeetingUrl(url)) {
      throw new ValidationError('ลิงก์ประชุมต้องเป็น https:// ที่ถูกต้อง');
    }
  }
  const layoutImages = payload.extra_details?.layout_images;
  if (layoutImages && layoutImages.length > 0) {
    for (const img of layoutImages) {
      const fid = img.file_id.trim();
      const furl = img.file_url.trim();
      const name = img.name.trim();
      if (!fid || fid.length > 160 || !name || name.length > 200 || !isValidMeetingUrl(furl)) {
        throw new ValidationError('ข้อมูลภาพตัวอย่างการจัดโต๊ะไม่ถูกต้อง');
      }
    }
  }
}

/** Column names + values for the organization / invoice / setup / extra fields (same order). */
const EXTRA_COLUMNS = `organization_name, coordinator_email, invoice_requested, invoice_name, invoice_address,
      invoice_tax_id, invoice_branch, setup_starts_at, extra_details, terms_accepted_at, terms_version, payment_method`;
const EXTRA_PLACEHOLDERS = '?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?';

function extraColumnValues(payload: CreateBookingPayload): (string | number | null)[] {
  const inv = payload.invoice;
  // Only the known fields are stored, never whatever else the client sent.
  const diet = payload.extra_details?.diet;
  const snacks = payload.extra_details?.snack_times;
  const om = payload.extra_details?.online_meeting;
  const online = om
    ? {
        platform: om.platform,
        ...(om.platform === 'other' && om.platform_other?.trim() ? { platform_other: om.platform_other.trim() } : {}),
        ...(om.url?.trim() ? { url: om.url.trim() } : {}),
      }
    : null;
  const audience = payload.extra_details?.food_audience;
  const speakers = payload.extra_details?.speaker_count;
  const layoutImages = payload.extra_details?.layout_images;
  const cleanLayoutImages =
    layoutImages && layoutImages.length > 0
      ? layoutImages.map((img) => ({
          file_id: img.file_id.trim(),
          file_url: img.file_url.trim(),
          name: img.name.trim(),
        }))
      : null;
  const extra = {
    ...(diet ? { diet: { halal: diet.halal, vegetarian: diet.vegetarian, jay: diet.jay, allergy: diet.allergy, allergy_note: diet.allergy_note } } : {}),
    ...(snacks ? { snack_times: { morning: snacks.morning, afternoon: snacks.afternoon } } : {}),
    ...(online ? { online_meeting: online } : {}),
    ...(cleanLayoutImages ? { layout_images: cleanLayoutImages } : {}),
    ...(audience ? { food_audience: { lunch: audience.lunch, snack: audience.snack } } : {}),
    ...(speakers ? { speaker_count: speakers } : {}),
  };
  const hasExtra = !!audience || !!speakers || !!diet || !!snacks || !!online || !!cleanLayoutImages;
  return [
    payload.organization_name?.trim() || null,
    payload.coordinator_email?.trim() || null,
    inv ? 1 : 0,
    inv ? inv.name.trim() : null,
    inv ? inv.address.trim() : null,
    inv ? inv.tax_id.replace(/[-\s]/g, '') : null,
    inv ? inv.branch?.trim() || null : null,
    payload.setup_starts_at || null,
    hasExtra ? JSON.stringify(extra) : null,
    payload.terms_accepted_at ?? null,
    payload.terms_version ?? null,
    payload.payment_method ?? null,
  ];
}

/**
 * Child rows are inserted in the same batch as their booking, guarded by `guard` (an SQL condition),
 * so they exist exactly when the booking write they belong to does.
 */
function insertIf(db: D1Database, table: string, values: Record<string, string | number | null>, guard: string, guardBindings: (string | number)[]) {
  const columns = Object.keys(values);
  return db
    .prepare(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map(() => '?').join(', ')} WHERE ${guard}`)
    .bind(...Object.values(values), ...guardBindings);
}

type DetailedItem = ReturnType<typeof calculateTotalPrice>['detailedItems'][number];

// D1 allows 100 bound parameters per statement: 13 rows x 7 columns + up to 2 guard parameters.
const ITEMS_PER_STATEMENT = 13;

/**
 * Food rows as a few multi-row INSERTs (not one statement per item): D1 Free allows 50 queries per
 * request and every statement in a batch counts. Guarded like insertIf.
 */
function insertItemsIf(db: D1Database, rows: { bookingId: string; item: DetailedItem }[], guard: string, guardBindings: (string | number)[]) {
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += ITEMS_PER_STATEMENT) {
    const chunk = rows.slice(i, i + ITEMS_PER_STATEMENT);
    statements.push(
      db
        .prepare(
          `INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
           SELECT * FROM (VALUES ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}) WHERE ${guard}`
        )
        .bind(
          ...chunk.flatMap(({ bookingId, item }) => [
            crypto.randomUUID(), bookingId, item.item_code, item.item_name, item.quantity, item.unit_price, item.subtotal,
          ]),
          ...guardBindings
        )
    );
  }
  return statements;
}

/** SQL expression for when a booking starts holding the room (setup time, else start time). */
export const OCCUPIED_FROM_SQL = 'COALESCE(setup_starts_at, starts_at)';

export function calculateTotalPrice(
  items: { item_code: string; quantity: number }[],
  catalog: Record<string, FoodItemCatalog> = FOOD_CATALOG
): {
  total: number;
  detailedItems: { item_code: string; item_name: string; quantity: number; unit_price: number; subtotal: number }[];
} {
  let total = 0;
  const detailedItems = [];

  for (const item of items) {
    const catalogItem = has(catalog, item.item_code) ? catalog[item.item_code] : undefined;
    if (catalogItem) {
      const subtotal = catalogItem.unitPrice * item.quantity;
      total += subtotal;
      detailedItems.push({
        item_code: item.item_code,
        item_name: catalogItem.name,
        quantity: item.quantity,
        unit_price: catalogItem.unitPrice,
        subtotal,
      });
    }
  }

  return { total, detailedItems };
}

export function calculateRoomFee(
  roomId: string,
  meetingType: MeetingType,
  roomFeeCatalog: Record<string, Record<MeetingType, RoomFeeInfo>> = ROOM_FEE_CATALOG,
  rateTier: RoomRateTier = 'full_day'
): {
  roomFee: number;
  deposit: number;
  categoryLabel: string;
} {
  const roomRates = has(roomFeeCatalog, roomId) ? roomFeeCatalog[roomId] : undefined;
  if (!roomRates) {
    throw new ValidationError(`ไม่พบข้อมูลอัตราค่าเช่าสำหรับห้อง: ${roomId}`);
  }
  const feeInfo = has(roomRates, meetingType) ? roomRates[meetingType] : undefined;
  if (!feeInfo) {
    throw new ValidationError(`ไม่พบข้อมูลอัตราค่าเช่าสำหรับประเภทงาน: ${meetingType}`);
  }
  return {
    roomFee: rateTier === 'half_day' ? feeInfo.halfDayRate : feeInfo.dailyRate,
    deposit: feeInfo.deposit,
    categoryLabel: feeInfo.categoryLabel,
  };
}

// Generate random booking code e.g. BK-202610-A1B2
export function generateBookingCode(now: Date = new Date()): string {
  // The month in the code must follow Bangkok time (ICT, UTC+7) so it matches
  // the booking date users see, even when the server runs UTC (Workers).
  const d = new Date(now.getTime() + 7 * 3600 * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars: 256 % 32 == 0, no modulo bias
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => chars[b % chars.length]).join('');
  return `BK-${year}${month}-${rand}`;
}

const MAX_CODE_ATTEMPTS = 5;

/**
 * booking_code is UNIQUE but has only 4 random characters per month, so a write can hit an
 * existing code. The batch is one transaction (nothing was written), so retry with a new code.
 */
async function withFreshBookingCode<T>(write: (bookingCode: string) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write(generateBookingCode());
    } catch (err) {
      const message = String((err as Error)?.message ?? err);
      if (attempt >= MAX_CODE_ATTEMPTS || !/UNIQUE constraint failed: bookings\.booking_code/.test(message)) throw err;
    }
  }
}

export async function createBookingAtomic(db: D1Database, payload: CreateBookingPayload): Promise<{ booking: BookingRecord; isExisting: boolean }> {
  // 1. Fetch room
  if (typeof payload?.room_id !== 'string' || !payload.room_id) {
    throw new ValidationError('กรุณาเลือกห้องประชุม');
  }
  const room = await db.prepare('SELECT id, name, capacity_max FROM rooms WHERE id = ?').bind(payload.room_id).first<{ id: string; name: string; capacity_max: number }>();
  if (!room) {
    throw new ValidationError(`ไม่พบห้องประชุมรหัส: ${payload.room_id}`);
  }

  // 2. Validate
  validateBookingPayload(payload, room.capacity_max);

  // 3. Check for existing request_key (Idempotency)
  const existing = await db.prepare('SELECT * FROM bookings WHERE request_key = ?').bind(payload.request_key).first<BookingRecord>();
  if (existing) {
    return { booking: existing, isExisting: true };
  }

  // 4. Load effective catalogs & calculate prices
  const [catalog, roomFeeCatalog] = await Promise.all([
    getEffectiveFoodCatalog(db),
    getEffectiveRoomFeeCatalog(db),
  ]);

  if ((payload.days ?? 1) > 1) {
    return createMultiDayBooking(db, payload, payload.days!, catalog, roomFeeCatalog);
  }

  const { total, detailedItems } = calculateTotalPrice(payload.items || [], catalog);
  const rateTier = resolveRoomRateTier(payload.ends_at - payload.starts_at);
  const { roomFee, deposit } = calculateRoomFee(payload.room_id, payload.meeting_type, roomFeeCatalog, rateTier);
  const bookingId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const occupiedFrom = payload.setup_starts_at || payload.starts_at;

  // 5. Atomic INSERT with Conflict Detection (WHERE NOT EXISTS)
  // Strict inequality: ends_at = existing.starts_at OR starts_at = existing.ends_at does NOT conflict
  const insertBookingQuery = `
    INSERT INTO bookings (
      id, request_key, booking_code, room_id,
      activity_name, project_name, coordinator_name, coordinator_phone, coordinator_line_id,
      meeting_type, attendees_count, staff_count, table_layout, vvip_seats, vip_seats,
      equipment_needed,
      starts_at, ends_at, status, total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at,
      ${EXTRA_COLUMNS}
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ${EXTRA_PLACEHOLDERS}
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE room_id = ?
        AND status IN ('pending', 'approved')
        AND ${OCCUPIED_FROM_SQL} < ?
        AND ends_at > ?
    )
    ON CONFLICT(request_key) DO NOTHING;
  `;

  // Booking, items, history and notification are written in one transaction
  const bookingExists = 'EXISTS (SELECT 1 FROM bookings WHERE id = ?)';
  const historyId = crypto.randomUUID();
  const [res] = await withFreshBookingCode((bookingCode) => {
    const insertBookingStmt = db.prepare(insertBookingQuery).bind(
      bookingId,
      payload.request_key,
      bookingCode,
      payload.room_id,
      payload.activity_name,
      payload.project_name || null,
      payload.coordinator_name,
      payload.coordinator_phone.replace(/[-\s]/g, ''),
      payload.coordinator_line_id || null,
      payload.meeting_type,
      payload.attendees_count,
      payload.staff_count,
      payload.table_layout,
      payload.vvip_seats || 0,
      payload.vip_seats || 0,
      payload.equipment_needed || null,
      payload.starts_at,
      payload.ends_at,
      total,
      roomFee,
      deposit,
      now,
      now,
      ...extraColumnValues(payload),
      // WHERE NOT EXISTS params:
      payload.room_id,
      payload.ends_at,   // existing occupied-from < new ends_at
      occupiedFrom       // existing ends_at > new occupied-from (setup time or start)
    );

    return db.batch([
      insertBookingStmt,
      ...insertItemsIf(db, detailedItems.map((item) => ({ bookingId, item })), bookingExists, [bookingId]),
      insertIf(db, 'booking_status_history', {
        id: historyId, booking_id: bookingId, from_status: null, to_status: 'approved',
        changed_by: null, reason: 'จองห้องประชุม (อนุมัติอัตโนมัติ)', changed_at: now,
      }, bookingExists, [bookingId]),
      insertIf(db, 'notifications', {
        id: crypto.randomUUID(), booking_id: bookingId, event_type: 'approved', history_id: historyId,
        recipient_type: 'admin', is_read: 0, created_at: now,
      }, bookingExists, [bookingId]),
    ]);
  });

  // If changes == 0, either conflict or request_key collided
  if (!res.meta.changes || res.meta.changes === 0) {
    // Check if it was idempotency collision
    const collided = await db.prepare('SELECT * FROM bookings WHERE request_key = ?').bind(payload.request_key).first<BookingRecord>();
    if (collided) {
      return { booking: collided, isExisting: true };
    }
    // Otherwise it was a room time collision! Read the clashing ranges (times + status only) for the message.
    const { results } = await db.prepare(`
      SELECT ${OCCUPIED_FROM_SQL} AS starts_at, ends_at, status FROM bookings
      WHERE room_id = ? AND status IN ('pending', 'approved') AND ${OCCUPIED_FROM_SQL} < ? AND ends_at > ?
      ORDER BY 1
    `).bind(payload.room_id, payload.ends_at, occupiedFrom).all<BusyRange>();
    throw new BookingConflictError(undefined, results ?? []);
  }

  const created = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(bookingId).first<BookingRecord>();
  return { booking: created!, isExisting: false };
}

/**
 * Multi-day booking: one row per day (same time window), linked by booking_group_id
 * (= id of the day-1 row). Day 1 keeps request_key/booking_code; later days get
 * `${key}#N` / `${code}-DN` to satisfy the UNIQUE columns. Every day row carries its own
 * food items, total_price_thb and room fee (food quantity is per day), so reports sum
 * naturally; the group total is the day-1 amounts x days. The deposit is charged once and
 * stored on day 1 only (other days 0). All-or-nothing: if any day
 * conflicts, the whole group is rejected (rows inserted by a racing request are removed).
 */
async function createMultiDayBooking(
  db: D1Database,
  payload: CreateBookingPayload,
  days: number,
  catalog: Record<string, FoodItemCatalog> = FOOD_CATALOG,
  roomFeeCatalog: Record<string, Record<MeetingType, RoomFeeInfo>> = ROOM_FEE_CATALOG
): Promise<{ booking: BookingRecord; isExisting: boolean }> {
  const DAY = 86400;
  // s = when the room is held that day, e = event end. Setup happens once, before day 1 only.
  const range = (i: number) => ({
    s: i === 0 ? payload.setup_starts_at || payload.starts_at : payload.starts_at + i * DAY,
    e: payload.ends_at + i * DAY,
  });

  // Every day's window in one query (one query per day would eat into D1's 50-query budget).
  const findBusy = async (): Promise<BusyRange[]> => {
    const windows = Array.from({ length: days }, (_, i) => range(i));
    const { results } = await db.prepare(`
      SELECT ${OCCUPIED_FROM_SQL} AS starts_at, ends_at, status FROM bookings
      WHERE room_id = ? AND status IN ('pending', 'approved')
        AND (${windows.map(() => `(${OCCUPIED_FROM_SQL} < ? AND ends_at > ?)`).join(' OR ')})
      ORDER BY 1
    `).bind(payload.room_id, ...windows.flatMap(({ s, e }) => [e, s])).all<BusyRange>();
    return results ?? [];
  };

  const conflictMsg = 'ห้องไม่ว่างในบางวันที่เลือก กรุณาเลือกวันหรือเวลาอื่นหรือติดต่อผู้ดูแล';
  const pre = await findBusy();
  if (pre.length > 0) throw new BookingConflictError(conflictMsg, pre);

  // Menu per day: `items_by_day[i]` when provided, otherwise the shared `items` for every day.
  const dayCalcs = Array.from({ length: days }, (_, i) =>
    calculateTotalPrice((payload.items_by_day ? payload.items_by_day[i] : payload.items) || [], catalog)
  );
  const rateTier = resolveRoomRateTier(payload.ends_at - payload.starts_at);
  const { roomFee, deposit } = calculateRoomFee(payload.room_id, payload.meeting_type, roomFeeCatalog, rateTier);
  const leadId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);

  const extraVals = extraColumnValues(payload);
  // Index 7 in extraColumnValues is setup_starts_at (per-day: day 1 only); keep the other 11 shared columns.
  const sharedExtraVals = [...extraVals.slice(0, 7), ...extraVals.slice(8)];
  const DAYS_PER_BOOKING_INSERT = 7;

  const insertDayChunkSql = (chunkLen: number) => `
    WITH shared(
      room_id, activity_name, project_name, coordinator_name, coordinator_phone, coordinator_line_id,
      meeting_type, attendees_count, staff_count, table_layout, vvip_seats, vip_seats,
      equipment_needed, room_fee_thb, created_at, updated_at, booking_group_id, days_total,
      organization_name, coordinator_email, invoice_requested, invoice_name, invoice_address,
      invoice_tax_id, invoice_branch, extra_details, terms_accepted_at, terms_version, payment_method
    ) AS (
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    ),
    day_rows(id, request_key, booking_code, starts_at, ends_at, total_price_thb, deposit_thb, day_index, setup_starts_at) AS (
      VALUES ${Array.from({ length: chunkLen }, () => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}
    )
    INSERT INTO bookings (
      id, request_key, booking_code, room_id,
      activity_name, project_name, coordinator_name, coordinator_phone, coordinator_line_id,
      meeting_type, attendees_count, staff_count, table_layout, vvip_seats, vip_seats,
      equipment_needed,
      starts_at, ends_at, status, total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at,
      booking_group_id, day_index, days_total,
      organization_name, coordinator_email, invoice_requested, invoice_name, invoice_address,
      invoice_tax_id, invoice_branch, setup_starts_at, extra_details, terms_accepted_at, terms_version, payment_method
    )
    SELECT
      d.id, d.request_key, d.booking_code, s.room_id,
      s.activity_name, s.project_name, s.coordinator_name, s.coordinator_phone, s.coordinator_line_id,
      s.meeting_type, s.attendees_count, s.staff_count, s.table_layout, s.vvip_seats, s.vip_seats,
      s.equipment_needed,
      d.starts_at, d.ends_at, 'approved', d.total_price_thb, s.room_fee_thb, d.deposit_thb, s.created_at, s.updated_at,
      s.booking_group_id, d.day_index, s.days_total,
      s.organization_name, s.coordinator_email, s.invoice_requested, s.invoice_name, s.invoice_address,
      s.invoice_tax_id, s.invoice_branch, d.setup_starts_at, s.extra_details, s.terms_accepted_at, s.terms_version, s.payment_method
    FROM day_rows d
    CROSS JOIN shared s
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.room_id = s.room_id
        AND b.status IN ('pending', 'approved')
        AND COALESCE(b.setup_starts_at, b.starts_at) < d.ends_at
        AND b.ends_at > COALESCE(d.setup_starts_at, d.starts_at)
    )
    ON CONFLICT(request_key) DO NOTHING;
  `;

  const sharedBindings = [
    payload.room_id,
    payload.activity_name,
    payload.project_name || null,
    payload.coordinator_name,
    payload.coordinator_phone.replace(/[-\s]/g, ''),
    payload.coordinator_line_id || null,
    payload.meeting_type,
    payload.attendees_count,
    payload.staff_count,
    payload.table_layout,
    payload.vvip_seats || 0,
    payload.vip_seats || 0,
    payload.equipment_needed || null,
    roomFee,
    now,
    now,
    leadId,
    days,
    ...sharedExtraVals,
  ];

  let insertStmtCount = 0;
  const results = await withFreshBookingCode((bookingCode) => {
    const rowIds = Array.from({ length: days }, (_, i) => (i === 0 ? leadId : crypto.randomUUID()));
    const inserts: D1PreparedStatement[] = [];
    for (let start = 0; start < days; start += DAYS_PER_BOOKING_INSERT) {
      const end = Math.min(days, start + DAYS_PER_BOOKING_INSERT);
      const dayBindings: (string | number | null)[] = [];
      for (let i = start; i < end; i++) {
        const { e } = range(i);
        dayBindings.push(
          rowIds[i],
          i === 0 ? payload.request_key : `${payload.request_key}#${i + 1}`,
          i === 0 ? bookingCode : `${bookingCode}-D${i + 1}`,
          payload.starts_at + i * DAY,
          e,
          dayCalcs[i].total,
          i === 0 ? deposit : 0,
          i + 1,
          i === 0 ? payload.setup_starts_at || null : null
        );
      }
      inserts.push(db.prepare(insertDayChunkSql(end - start)).bind(...sharedBindings, ...dayBindings));
    }
    insertStmtCount = inserts.length;

    // All or nothing, in one transaction: children only when every day was inserted, otherwise
    // the days that did get in (a racing request took the others) are removed again.
    const complete = '(SELECT COUNT(*) FROM bookings WHERE booking_group_id = ?) = ?';
    const historyId = crypto.randomUUID();
    return db.batch([
      ...inserts,
      ...insertItemsIf(
        db,
        rowIds.flatMap((bookingId, d) => dayCalcs[d].detailedItems.map((item) => ({ bookingId, item }))),
        complete,
        [leadId, days]
      ),
      insertIf(db, 'booking_status_history', {
        id: historyId, booking_id: leadId, from_status: null, to_status: 'approved',
        changed_by: null, reason: `จองห้องประชุม (${days} วันต่อเนื่อง, อนุมัติอัตโนมัติ)`, changed_at: now,
      }, complete, [leadId, days]),
      insertIf(db, 'notifications', {
        id: crypto.randomUUID(), booking_id: leadId, event_type: 'approved', history_id: historyId,
        recipient_type: 'admin', is_read: 0, created_at: now,
      }, complete, [leadId, days]),
      db.prepare(`DELETE FROM bookings WHERE booking_group_id = ? AND NOT ${complete}`).bind(leadId, leadId, days),
    ]);
  });
  const insertedRows = results.slice(0, insertStmtCount).reduce((sum, r) => sum + (r.meta.changes ?? 0), 0);
  const failed = insertedRows !== days;
  if (failed) {
    // Same request_key already stored (retry) -> idempotent return of day 1
    const collided = await db.prepare('SELECT * FROM bookings WHERE request_key = ?').bind(payload.request_key).first<BookingRecord>();
    if (collided) {
      return { booking: collided, isExisting: true };
    }
    throw new BookingConflictError(conflictMsg, await findBusy());
  }

  const created = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(leadId).first<BookingRecord>();
  return { booking: created!, isExisting: false };
}

export async function updateBookingStatus(
  db: D1Database,
  bookingId: string,
  fromStatus: BookingStatus,
  toStatus: BookingStatus,
  changedByAdminId: string,
  reason?: string,
  { allowRejectApproved = false }: { allowRejectApproved?: boolean } = {}
): Promise<void> {
  let requireUnpaid = false;
  // Validate allowed transitions
  if (fromStatus === 'pending') {
    if (!['approved', 'rejected', 'cancelled'].includes(toStatus)) {
      throw new StatusTransitionError(`ไม่อนุญาตให้เปลี่ยนสถานะจาก pending เป็น ${toStatus}`);
    }
  } else if (fromStatus === 'approved') {
    // Superadmin only (checked by the route). Money already received blocks it.
    if (toStatus === 'rejected' && allowRejectApproved) {
      requireUnpaid = true;
    } else if (toStatus !== 'cancelled') {
      throw new StatusTransitionError(`ไม่อนุญาตให้เปลี่ยนสถานะจาก approved เป็น ${toStatus} (เปลี่ยนได้เฉพาะ cancelled)`);
    }
  } else {
    throw new StatusTransitionError(`ไม่สามารถเปลี่ยนสถานะจาก ${fromStatus} ได้ (เป็นสถานะสิ้นสุด)`);
  }

  if (toStatus === 'rejected' && (!reason || reason.trim().length === 0)) {
    throw new ValidationError('จำเป็นต้องระบุเหตุผลเมื่อไม่อนุมัติคำขอ');
  }
  if (toStatus === 'cancelled' && !reason?.trim()) {
    throw new ValidationError('จำเป็นต้องระบุเหตุผลการยกเลิก');
  }
  if (reason && reason.length > MAX_REASON) {
    throw new ValidationError(`เหตุผลยาวเกินไป (ไม่เกิน ${MAX_REASON} ตัวอักษร)`);
  }

  const now = Math.floor(Date.now() / 1000);

  // Multi-day groups change status together; the day-1 row (group id) is the lead.
  const row = await db.prepare('SELECT booking_group_id FROM bookings WHERE id = ?').bind(bookingId).first<{ booking_group_id: string | null }>();
  if (row?.booking_group_id) bookingId = row.booking_group_id;

  // One transaction. Every statement is guarded by the lead still being in `fromStatus`,
  // so the lead is updated last.
  // Checked inside the transaction so money recorded at the same moment blocks the reject.
  const unpaid = requireUnpaid
    ? " AND payment_slip_uploaded_at IS NULL AND IFNULL(payment_status, 'unpaid') != 'verified'"
    : '';
  const stillThere = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status = ?${unpaid})`;
  const guard = [bookingId, fromStatus];
  const historyId = crypto.randomUUID();
  const results = await db.batch([
    insertIf(db, 'booking_status_history', {
      id: historyId, booking_id: bookingId, from_status: fromStatus, to_status: toStatus,
      changed_by: changedByAdminId, reason: reason || null, changed_at: now,
    }, stillThere, guard),
    insertIf(db, 'notifications', {
      id: crypto.randomUUID(), booking_id: bookingId, event_type: toStatus, history_id: historyId,
      recipient_type: 'admin', is_read: 0, created_at: now,
    }, stillThere, guard),
    // If approved: insert into line_notifications queue
    ...(toStatus === 'approved'
      ? [insertIf(db, 'line_notifications', {
          id: crypto.randomUUID(), booking_id: bookingId, history_id: historyId,
          retry_key: crypto.randomUUID(), status: 'pending', attempts: 0, created_at: now,
        }, stillThere, guard)]
      : []),
    // Other days of the same group follow the lead's status
    db.prepare(`UPDATE bookings SET status = ?, updated_at = ? WHERE booking_group_id = ? AND id != ? AND status = ? AND ${stillThere}`)
      .bind(toStatus, now, bookingId, bookingId, fromStatus, ...guard),
    db.prepare(`UPDATE bookings SET status = ?, updated_at = ? WHERE id = ? AND status = ?${unpaid}`)
      .bind(toStatus, now, bookingId, fromStatus),
  ]);
  if (!results[results.length - 1].meta.changes) {
    if (requireUnpaid) {
      const paid = await db
        .prepare("SELECT 1 FROM bookings WHERE id = ? AND status = ? AND (payment_slip_uploaded_at IS NOT NULL OR payment_status = 'verified')")
        .bind(bookingId, fromStatus)
        .first();
      if (paid) throw new StatusTransitionError('เปลี่ยนสถานะไม่ได้ เนื่องจากมีการรับชำระเงินแล้ว');
    }
    throw new StatusTransitionError('ไม่สามารถเปลี่ยนสถานะได้ เนื่องจากสถานะปัจจุบันของรายการเปลี่ยนไปแล้ว');
  }
}

const SWITCHABLE_MEETING_TYPES: MeetingType[] = ['seminar', 'wedding', 'internal'];

/**
 * Admin correction of the event type while the request is still pending (e.g. an outsider who
 * picked "internal / free"). Recomputes the room fee + deposit for every day of the group
 * (deposit stays on day 1 only) and records the change in booking_status_history.
 * Food totals are unaffected (priced per item).
 */
export async function updateBookingMeetingType(
  db: D1Database,
  bookingId: string,
  newType: MeetingType,
  changedByAdminId: string
): Promise<{ from: MeetingType; to: MeetingType; room_fee_thb: number; deposit_thb: number }> {
  if (!SWITCHABLE_MEETING_TYPES.includes(newType)) {
    throw new ValidationError('ประเภทงานไม่ถูกต้อง');
  }

  const row = await db
    .prepare('SELECT id, room_id, meeting_type, status, booking_group_id, starts_at, ends_at FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<{ id: string; room_id: string; meeting_type: MeetingType; status: BookingStatus; booking_group_id: string | null; starts_at: number; ends_at: number }>();
  if (!row) throw new BookingNotFoundError('ไม่พบรายการจอง');

  // Multi-day groups change together; the day-1 row (group id) is the lead.
  const leadId = row.booking_group_id ?? row.id;
  const lead = row.id === leadId
    ? row
    : await db
        .prepare('SELECT id, room_id, meeting_type, status, booking_group_id, starts_at, ends_at FROM bookings WHERE id = ?')
        .bind(leadId)
        .first<typeof row>();
  if (!lead) throw new BookingNotFoundError('ไม่พบรายการจอง');

  if (lead.status !== 'pending') {
    throw new StatusTransitionError('เปลี่ยนประเภทงานได้เฉพาะรายการที่รออนุมัติ (pending) เท่านั้น');
  }
  if (!isMeetingTypeAllowedForRoom(lead.room_id, newType)) {
    throw new ValidationError('การจัดเลี้ยงและงานแต่งงานรองรับเฉพาะห้องประชุมอาคารประถมศึกษา ชั้น 7 และห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2 เท่านั้น');
  }
  if (lead.meeting_type === newType) {
    throw new ValidationError('ประเภทงานนี้ตรงกับที่เลือกไว้แล้ว');
  }

  const roomFeeCatalog = await getEffectiveRoomFeeCatalog(db);
  const rateTier = resolveRoomRateTier(lead.ends_at - lead.starts_at);
  const before = calculateRoomFee(lead.room_id, lead.meeting_type, roomFeeCatalog, rateTier);
  const after = calculateRoomFee(lead.room_id, newType, roomFeeCatalog, rateTier);
  const now = Math.floor(Date.now() / 1000);
  const tierLabel = rateTier === 'half_day' ? 'ครึ่งวัน' : 'เต็มวัน';

  const reason =
    `เปลี่ยนประเภทงาน: ${before.categoryLabel} → ${after.categoryLabel} ` +
    `(ค่าห้อง${tierLabel} ${before.roomFee.toLocaleString('en-US')} → ${after.roomFee.toLocaleString('en-US')} บาท/วัน, ` +
    `เงินมัดจำ ${before.deposit.toLocaleString('en-US')} → ${after.deposit.toLocaleString('en-US')} บาท)`;

  // One transaction, conditional on status = 'pending' so a concurrent approve/cancel wins safely.
  const [, updateRes] = await db.batch([
    insertIf(db, 'booking_status_history', {
      id: crypto.randomUUID(), booking_id: leadId, from_status: 'pending', to_status: 'pending',
      changed_by: changedByAdminId, reason, changed_at: now,
    }, "EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status = 'pending' AND meeting_type = ?)", [leadId, lead.meeting_type]),
    db.prepare(`
      UPDATE bookings
      SET meeting_type = ?, room_fee_thb = ?,
          deposit_thb = CASE WHEN id = ? THEN ? ELSE 0 END,
          updated_at = ?
      WHERE (id = ? OR booking_group_id = ?) AND status = 'pending' AND meeting_type = ?
    `).bind(newType, after.roomFee, leadId, after.deposit, now, leadId, leadId, lead.meeting_type),
  ]);
  if (!updateRes.meta.changes) {
    throw new StatusTransitionError('ไม่สามารถเปลี่ยนประเภทงานได้ เนื่องจากสถานะของรายการเปลี่ยนไปแล้ว');
  }

  return { from: lead.meeting_type, to: newType, room_fee_thb: after.roomFee, deposit_thb: after.deposit };
}

export interface UpdatePendingBookingPayload {
  room_id: string;
  meeting_type: MeetingType;
  starts_at: number;
  ends_at: number;
  activity_name: string;
  project_name?: string;
  organization_name?: string;
  coordinator_name: string;
  coordinator_phone: string;
  coordinator_email?: string;
  coordinator_line_id?: string;
  attendees_count: number;
  staff_count: number;
  table_layout: TableLayout;
  vvip_seats?: number;
  vip_seats?: number;
  equipment_needed?: string;
  items?: { item_code: string; quantity: number }[];
  /** Omitted = keep the stored value (both stay in extra_details). */
  speaker_count?: number;
  food_audience?: { lunch?: FoodAudience; snack?: FoodAudience };
  /** Both rounds are sent together; an empty string clears that round. */
  snack_times?: { morning?: string; afternoon?: string };
}

function isFoodAudience(v: unknown): boolean {
  const isGroup = (g: unknown) => (FOOD_GROUPS as readonly unknown[]).includes(g);
  return v === 'all' || isGroup(v) || (Array.isArray(v) && v.length > 0 && v.every(isGroup) && new Set(v).size === v.length);
}

const MEETING_TYPE_SHORT: Record<MeetingType, string> = {
  seminar: 'อบรมสัมมนาทั่วไป',
  small_group: 'อบรมสัมมนาทั่วไป',
  wedding: 'จัดเลี้ยงและงานแต่งงาน',
  internal: 'หน่วยงานภายใน',
};

export type RoomChange = { from: string; to: string; feeFrom: number; feeTo: number; deposit: number };

/**
 * Admin/superadmin full edit of a pending booking (single-day or multi-day, keeping days_total).
 * Recomputes room fee, deposit (day 1 only), and food totals server-side, checks room conflicts
 * excluding the booking's own group, and logs the summary in booking_status_history without
 * sending external notifications until approval.
 */
/** What the kitchen and setup staff work from, besides room and time. */
export type DetailChanges = { people?: boolean; layout?: boolean; equipment?: boolean; food?: boolean; snack?: boolean };

/** Compares what the messages show: items and other. Empty JSON, "" and notes-only edits are not changes. */
function equipmentKey(raw: string | null | undefined): string {
  if (!raw) return '';
  let items = '';
  let other = raw;
  try {
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      items = Array.isArray(p.items) ? p.items.join(', ') : '';
      other = p.other || '';
    }
  } catch {
    // plain text
  }
  return items || other ? `${items}|${other}` : '';
}

export async function updatePendingBooking(
  db: D1Database,
  bookingId: string,
  payload: UpdatePendingBookingPayload,
  changedByAdminId: string,
  { allowApproved = false }: { allowApproved?: boolean } = {}
): Promise<{ leadId: string; room_fee_thb: number; deposit_thb: number; total_price_thb: number; status: BookingStatus; summary: string; roomChange?: RoomChange; timeChange?: string; detailChanges?: DetailChanges; todayAffected: boolean; setupCleared: boolean; snackWarning?: string }> {
  if (!payload || typeof payload !== 'object') {
    throw new ValidationError('ข้อมูลการแก้ไขไม่ถูกต้อง');
  }
  const ref = await db
    .prepare('SELECT id, booking_group_id FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<{ id: string; booking_group_id: string | null }>();
  if (!ref) throw new BookingNotFoundError('ไม่พบรายการจอง');

  const leadId = ref.booking_group_id ?? ref.id;
  const { results: groupRows } = await db
    .prepare('SELECT * FROM bookings WHERE id = ? OR booking_group_id = ? ORDER BY day_index ASC')
    .bind(leadId, leadId)
    .all<BookingRecord>();
  const lead = groupRows?.find((r) => r.id === leadId) ?? groupRows?.[0];
  if (!lead) throw new BookingNotFoundError('ไม่พบรายการจอง');
  const fromStatus = lead.status;
  if (fromStatus !== 'pending' && !(allowApproved && fromStatus === 'approved')) {
    throw new StatusTransitionError('แก้ไขข้อมูลได้เฉพาะรายการที่รออนุมัติ (pending) เท่านั้น (รายการที่อนุมัติแล้วแก้ได้เฉพาะ Admin)');
  }

  // Validate string fields before trimming/replacing so non-string JSON returns 400, not 500
  const reqStr = (v: unknown, label: string, max: number): string => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) {
      throw new ValidationError(`กรุณาระบุ${label} (ไม่เกิน ${max} ตัวอักษร)`);
    }
    return v.trim();
  };
  const optStr = (v: unknown, label: string, max: number): string => {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string') throw new ValidationError(`รูปแบบ${label}ไม่ถูกต้อง`);
    if (v.length > max) throw new ValidationError(`${label}ยาวเกินไป (ไม่เกิน ${max} ตัวอักษร)`);
    return v.trim();
  };

  if (typeof payload.room_id !== 'string' || !payload.room_id) {
    throw new ValidationError('กรุณาเลือกห้องประชุม');
  }
  const room = await db
    .prepare('SELECT id, name, capacity_max FROM rooms WHERE id = ?')
    .bind(payload.room_id)
    .first<{ id: string; name: string; capacity_max: number }>();
  if (!room) throw new ValidationError(`ไม่พบห้องประชุมรหัส: ${payload.room_id}`);

  const activityName = reqStr(payload.activity_name, 'ชื่อกิจกรรม', 200);
  const coordinatorName = reqStr(payload.coordinator_name, 'ชื่อผู้ประสานงาน', 200);
  if (typeof payload.coordinator_phone !== 'string') {
    throw new ValidationError('รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง');
  }
  const phoneClean = payload.coordinator_phone.replace(/[-\s]/g, '');
  if (!/^0\d{9}$/.test(phoneClean)) {
    throw new ValidationError('เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลักและขึ้นต้นด้วย 0 (เช่น 0812345678)');
  }
  const email = optStr(payload.coordinator_email, 'อีเมล', 200);
  if (email && !isValidEmail(email)) {
    throw new ValidationError('รูปแบบอีเมลไม่ถูกต้อง');
  }
  const projectName = optStr(payload.project_name, 'ชื่อโครงการ', 200);
  const orgName = optStr(payload.organization_name, 'ชื่อหน่วยงาน', 200);
  const lineId = optStr(payload.coordinator_line_id, 'LINE ID', 100);
  const equipmentRaw = optStr(payload.equipment_needed, 'ข้อมูลอุปกรณ์', 4000);

  if (!SWITCHABLE_MEETING_TYPES.includes(payload.meeting_type)) {
    throw new ValidationError('ประเภทงานไม่ถูกต้อง');
  }
  if (!isMeetingTypeAllowedForRoom(payload.room_id, payload.meeting_type)) {
    throw new ValidationError('การจัดเลี้ยงและงานแต่งงานรองรับเฉพาะห้องประชุมอาคารประถมศึกษา ชั้น 7 และห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2 เท่านั้น');
  }
  if (!Number.isInteger(payload.attendees_count) || payload.attendees_count <= 0) {
    throw new ValidationError('จำนวนผู้เข้าร่วมต้องเป็นจำนวนเต็มมากกว่า 0');
  }
  if (!isCount(payload.staff_count, 0, 1000)) {
    throw new ValidationError('จำนวนเจ้าหน้าที่ต้องเป็นจำนวนเต็ม 0 – 1,000');
  }
  if (payload.speaker_count !== undefined && !isCount(payload.speaker_count, 0, 1000)) {
    throw new ValidationError('จำนวนวิทยากรต้องเป็นจำนวนเต็ม 0 – 1,000');
  }
  const newAudience = payload.food_audience;
  if (
    newAudience !== undefined &&
    (!newAudience || typeof newAudience !== 'object' || Object.values(newAudience).some((v) => v !== undefined && !isFoodAudience(v)))
  ) {
    throw new ValidationError('ข้อมูลกลุ่มผู้รับอาหารไม่ถูกต้อง');
  }
  const newSnackTimes = payload.snack_times;
  if (
    newSnackTimes !== undefined &&
    (!newSnackTimes || typeof newSnackTimes !== 'object' ||
      [newSnackTimes.morning, newSnackTimes.afternoon].some((t) => t && (typeof t !== 'string' || !HHMM.test(t))))
  ) {
    throw new ValidationError('รูปแบบเวลาเสิร์ฟอาหารว่างไม่ถูกต้อง');
  }
  const speakersBefore = speakerCount(lead);
  const speakersAfter = payload.speaker_count ?? speakersBefore;
  if (speakersAfter > payload.staff_count) {
    throw new ValidationError('จำนวนวิทยากรต้องไม่เกินจำนวนผู้จัดงาน/เจ้าหน้าที่ (รวมวิทยากรแล้ว)');
  }
  if (payload.attendees_count + payload.staff_count > room.capacity_max) {
    throw new ValidationError(`จำนวนคนรวม (${payload.attendees_count + payload.staff_count} คน) เกินความจุสูงสุดของห้อง (${room.capacity_max} คน)`);
  }
  const vvipSeats = payload.vvip_seats ?? 0;
  const vipSeats = payload.vip_seats ?? 0;
  if (!isCount(vvipSeats, 0, 1000) || !isCount(vipSeats, 0, 1000)) {
    throw new ValidationError('จำนวนที่นั่ง VIP ต้องเป็นจำนวนเต็ม 0 – 1,000');
  }
  if (!TABLE_LAYOUTS.includes(payload.table_layout)) {
    throw new ValidationError('รูปแบบผังโต๊ะไม่ถูกต้อง');
  }
  const fixedLayout = getRoomFixedLayout(payload.room_id);
  if (fixedLayout && payload.table_layout !== fixedLayout) {
    throw new ValidationError('ห้องนี้จัดได้เฉพาะรูปแบบ Boardroom เท่านั้น');
  }

  if (!Number.isSafeInteger(payload.starts_at) || !Number.isSafeInteger(payload.ends_at)) {
    throw new ValidationError('วันและเวลาที่จองไม่ถูกต้อง');
  }
  const duration = payload.ends_at - payload.starts_at;
  if (duration < 7200) {
    throw new ValidationError('เวลาจองขั้นต่ำต้องไม่น้อยกว่า 2 ชั่วโมง');
  }
  const startLocal = getBangkokHour(payload.starts_at);
  const endLocal = getBangkokHour(payload.ends_at);
  if (endLocal.hour * 60 + endLocal.minute <= startLocal.hour * 60 + startLocal.minute || duration >= 86400) {
    throw new ValidationError('เวลาเริ่มและสิ้นสุดต้องอยู่ภายในวันเดียวกัน และเวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น');
  }

  // Load effective catalogs; only validate/replace items when payload.items is explicitly supplied
  const updateItems = payload.items !== undefined;
  const [foodCatalog, roomFeeCatalog] = await Promise.all([
    updateItems ? getEffectiveFoodCatalog(db) : Promise.resolve({} as Record<string, FoodItemCatalog>),
    getEffectiveRoomFeeCatalog(db),
  ]);

  let detailedItems: DetailedItem[] = [];
  let foodTotal = lead.total_price_thb ?? 0;
  let updateExtraDetails = false;
  let dietCleared = false;
  let nextExtraDetails: string | null = null;
  let checkedItems: { item_code: string; quantity: number }[] = [];
  let audienceTrimmed = false;
  const extraChanges: string[] = [];
  if (updateItems) {
    const rawItems = payload.items;
    if (!Array.isArray(rawItems) || rawItems.length > 50) {
      throw new ValidationError('รูปแบบรายการอาหารไม่ถูกต้อง');
    }
    const seenCodes = new Set<string>();
    const lunchCodes = new Set<string>();
    const snackSetCodes = new Set<string>();
    const cleanItems: { item_code: string; quantity: number }[] = [];
    for (const item of rawItems) {
      if (!item || !has(foodCatalog, item.item_code)) {
        throw new ValidationError(`ไม่พบรายการอาหาร/เครื่องดื่มรหัส: ${item?.item_code}`);
      }
      if (seenCodes.has(item.item_code)) {
        throw new ValidationError(`รายการอาหารซ้ำกัน: ${foodCatalog[item.item_code].name}`);
      }
      seenCodes.add(item.item_code);
      if (!isCount(item.quantity, 1, MAX_ITEM_QUANTITY)) {
        throw new ValidationError(`จำนวนของ ${foodCatalog[item.item_code].name} ต้องเป็นจำนวนเต็ม 1 – ${MAX_ITEM_QUANTITY.toLocaleString('en-US')}`);
      }
      if (foodCatalog[item.item_code].category === 'lunch') lunchCodes.add(item.item_code);
      if ((SNACK_SET_CODES as readonly string[]).includes(item.item_code)) snackSetCodes.add(item.item_code);
      cleanItems.push({ item_code: item.item_code, quantity: item.quantity });
    }
    if (lunchCodes.size > 1) {
      throw new ValidationError('สามารถเลือกอาหารกลางวันได้เพียง 1 ประเภทต่อวันเท่านั้น');
    }
    if (snackSetCodes.size > 1) {
      throw new ValidationError('สามารถเลือกชุดอาหารว่างได้เพียง 1 แบบต่อวันเท่านั้น (สามารถสั่งเครื่องดื่มเสริมเพิ่มได้)');
    }
    checkedItems = cleanItems;
    const priced = calculateTotalPrice(cleanItems, foodCatalog);
    foodTotal = priced.total;
    detailedItems = priced.detailedItems;
  }

  // extra_details: apply the speaker / meal group edit, then drop what a changed item list no longer serves.
  // Unreadable JSON is left alone.
  let extra: Record<string, any> | null = {};
  if (lead.extra_details) {
    try {
      const v = JSON.parse(lead.extra_details);
      extra = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch {
      extra = null;
    }
  }
  if (extra) {
    if (speakersAfter !== speakersBefore) {
      if (speakersAfter > 0) extra.speaker_count = speakersAfter;
      else delete extra.speaker_count;
      updateExtraDetails = true;
      extraChanges.push(`วิทยากร: ${speakersBefore} → ${speakersAfter}`);
    }
    for (const [meal, name] of [['lunch', 'อาหารกลางวัน'], ['snack', 'อาหารว่าง']] as const) {
      const next = newAudience?.[meal];
      const stored: FoodAudience | undefined = extra.food_audience?.[meal];
      // No stored choice means everyone, so saving an older booking is not a change
      if (next === undefined || foodGroupsOf(next).join() === foodGroupsOf(stored).join()) continue;
      extra.food_audience = { ...extra.food_audience, [meal]: next };
      updateExtraDetails = true;
      extraChanges.push(`ผู้รับ${name}: ${foodAudienceLabel(stored)} → ${foodAudienceLabel(next)}`);
    }
    if (newSnackTimes !== undefined) {
      const { morning, afternoon } = newSnackTimes;
      const before = formatSnackTimes({ extra_details: lead.extra_details });
      if (morning || afternoon) extra.snack_times = { ...(morning && { morning }), ...(afternoon && { afternoon }) };
      else delete extra.snack_times;
      const after = formatSnackTimes({ extra_details: JSON.stringify(extra) });
      if (before !== after) {
        updateExtraDetails = true;
        extraChanges.push(`เวลาเสิร์ฟอาหารว่าง: ${before ?? '-'} → ${after ?? '-'}`);
      }
    }
    if (updateItems) {
      const served = new Set(checkedItems.map((it) => foodCatalog[it.item_code].category));
      // A serving time without snacks would still be announced in the morning summary
      if (extra.snack_times && !served.has('snack')) {
        delete extra.snack_times;
        updateExtraDetails = true;
        extraChanges.push('ล้างเวลาเสิร์ฟอาหารว่าง (ไม่มีอาหารว่าง)');
      }
      // Drop the audience of a meal that was removed, so messages do not announce it
      const audience = extra.food_audience;
      if (audience) {
        for (const meal of ['lunch', 'snack'] as const) {
          if (audience[meal] && !served.has(meal)) {
            delete audience[meal];
            updateExtraDetails = true;
            audienceTrimmed = true;
          }
        }
        if (!audience.lunch && !audience.snack) delete extra.food_audience;
      }
      // Keep extra_details.diet consistent with updated lunch headcount
      const diet = extra.diet;
      if (diet && typeof diet === 'object') {
        const dietTotal = (diet.halal || 0) + (diet.vegetarian || 0) + (diet.jay || 0) + (diet.allergy || 0);
        const lunchHeadcount = checkedItems.reduce(
          (sum, it) => sum + lunchHeadcountForItem(it.item_code, it.quantity),
          0
        );
        if (dietTotal > 0 && lunchHeadcount > 0 && dietTotal > lunchHeadcount) {
          throw new ValidationError(`จำนวนอาหารพิเศษและแพ้อาหารรวม (${dietTotal} คน) ต้องไม่เกินจำนวนอาหารกลางวันที่สั่ง (${lunchHeadcount} คน)`);
        }
        if (lunchHeadcount === 0) {
          delete extra.diet;
          updateExtraDetails = true;
          dietCleared = true;
        }
      }
    }
    if (updateExtraDetails) nextExtraDetails = Object.keys(extra).length > 0 ? JSON.stringify(extra) : null;
  }

  const rateTier = resolveRoomRateTier(duration);
  const { roomFee, deposit } = calculateRoomFee(payload.room_id, payload.meeting_type, roomFeeCatalog, rateTier);

  // Clear setup_starts_at if start time moved so a stale setup window cannot collide or invert.
  const startsChanged = payload.starts_at !== lead.starts_at;
  const startsChangedFlag = startsChanged ? 1 : 0;

  // Single O(1) conflict query independent of days_total (safe for up to 30-day groups on D1).
  const findConflicts = async () => {
    const { results } = await db
      .prepare(`
        SELECT COALESCE(other.setup_starts_at, other.starts_at) AS starts_at,
               other.ends_at AS ends_at,
               other.status AS status
        FROM bookings g
        JOIN bookings other
          ON other.room_id = ?
         AND other.status IN ('pending', 'approved')
         AND other.id != ?
         AND COALESCE(other.booking_group_id, '') != ?
         AND COALESCE(other.setup_starts_at, other.starts_at) < (? + (g.day_index - 1) * 86400)
         AND other.ends_at > (CASE WHEN ? = 1 THEN (? + (g.day_index - 1) * 86400) ELSE COALESCE(g.setup_starts_at, ? + (g.day_index - 1) * 86400) END)
        WHERE (g.id = ? OR g.booking_group_id = ?)
        ORDER BY 1
      `)
      .bind(payload.room_id, leadId, leadId, payload.ends_at, startsChangedFlag, payload.starts_at, payload.starts_at, leadId, leadId)
      .all<BusyRange>();
    return results ?? [];
  };
  const conflicts = await findConflicts();
  if (conflicts.length > 0) {
    throw new BookingConflictError(undefined, conflicts);
  }

  // Build concise audit diff summary
  const changes: string[] = [];
  // Identity edits first, so the length cap can never cut them off
  if (lead.coordinator_name !== coordinatorName) changes.push(`ผู้ประสานงาน: ${lead.coordinator_name} → ${coordinatorName}`);
  if (lead.coordinator_phone !== phoneClean) changes.push(`เบอร์โทร: ${lead.coordinator_phone} → ${phoneClean}`);
  const otherFields = (
    [
      ['อีเมล', lead.coordinator_email, email],
      ['ชื่อโครงการ', lead.project_name, projectName],
      ['ผังห้อง', lead.table_layout, payload.table_layout],
      ['อุปกรณ์', lead.equipment_needed, equipmentRaw],
      ['ที่นั่ง VVIP', lead.vvip_seats || '', payload.vvip_seats || ''],
      ['ที่นั่ง VIP', lead.vip_seats || '', payload.vip_seats || ''],
    ] as const
  ).filter(([, before, after]) => after !== undefined && (before ?? '') !== (after ?? ''));
  if (otherFields.length > 0) changes.push(`แก้ไข: ${otherFields.map(([label]) => label).join(', ')}`);
  if (lead.room_id !== payload.room_id) changes.push(`ห้อง: ${getRoomName(lead.room_id)} → ${getRoomName(payload.room_id)}`);
  const timeChange =
    lead.starts_at !== payload.starts_at || lead.ends_at !== payload.ends_at
      ? `${formatThaiEpochDate(lead.starts_at, false)} ${formatThaiEpochTime(lead.starts_at)}–${formatThaiEpochTime(lead.ends_at)} → ` +
        `${formatThaiEpochDate(payload.starts_at, false)} ${formatThaiEpochTime(payload.starts_at)}–${formatThaiEpochTime(payload.ends_at)}`
      : undefined;
  if (timeChange) changes.push(`วันเวลา: ${timeChange}`);
  if (startsChanged && lead.setup_starts_at) changes.push('ล้างเวลาเข้าจัดเตรียมเดิม');
  if (lead.meeting_type !== payload.meeting_type) {
    changes.push(`ประเภท: ${MEETING_TYPE_SHORT[lead.meeting_type]} → ${MEETING_TYPE_SHORT[payload.meeting_type]}`);
  }
  if (lead.attendees_count !== payload.attendees_count || lead.staff_count !== payload.staff_count) {
    changes.push(`จำนวนคน: ${lead.attendees_count}+${lead.staff_count} → ${payload.attendees_count}+${payload.staff_count}`);
  }
  if ((lead.organization_name ?? '') !== orgName) changes.push(`หน่วยงาน: ${lead.organization_name || '-'} → ${orgName || '-'}`);
  if (lead.activity_name !== activityName) changes.push(`ชื่อกิจกรรม: ${lead.activity_name} → ${activityName}`);
  if (updateItems && (lead.total_price_thb ?? 0) !== foodTotal) {
    changes.push(`ค่าอาหาร/วัน: ${(lead.total_price_thb ?? 0).toLocaleString('en-US')} → ${foodTotal.toLocaleString('en-US')} บาท`);
  }
  if (dietCleared) changes.push('ล้างข้อมูลอาหารพิเศษ (ไม่มีอาหารกลางวัน)');
  else if (audienceTrimmed) changes.push('ปรับผู้รับอาหารตามรายการใหม่');
  changes.push(...extraChanges);
  if ((lead.room_fee_thb ?? 0) !== roomFee || (lead.deposit_thb ?? 0) !== deposit) {
    changes.push(
      `ค่าห้อง/วัน: ${(lead.room_fee_thb ?? 0).toLocaleString('en-US')} → ${roomFee.toLocaleString('en-US')} บาท (มัดจำ ${deposit.toLocaleString('en-US')} บาท)`
    );
  }
  const reason = `แก้ไขข้อมูลใบจองโดยผู้ดูแล: ${changes.length > 0 ? changes.join(' | ') : 'อัปเดตรายละเอียดใบจอง'}`.slice(0, MAX_REASON);

  // Menus may differ per day, so compare every day's items before they are replaced
  let itemsChanged = false;
  if (updateItems && fromStatus === 'approved') {
    const { results: oldItems } = await db
      .prepare('SELECT booking_id, item_code, quantity FROM booking_items WHERE booking_id IN (SELECT id FROM bookings WHERE id = ? OR booking_group_id = ?)')
      .bind(leadId, leadId)
      .all<{ booking_id: string; item_code: string; quantity: number }>();
    const key = (list: { item_code: string; quantity: number }[]) => list.map((i) => `${i.item_code}:${i.quantity}`).sort().join();
    itemsChanged = (groupRows ?? []).some((r) => key((oldItems ?? []).filter((i) => i.booking_id === r.id)) !== key(checkedItems));
  }
  const detail: DetailChanges = {
    ...((lead.attendees_count !== payload.attendees_count || lead.staff_count !== payload.staff_count || speakersBefore !== speakersAfter) && { people: true }),
    ...(lead.table_layout !== payload.table_layout && { layout: true }),
    ...(equipmentKey(lead.equipment_needed) !== equipmentKey(equipmentRaw) && { equipment: true }),
    ...((itemsChanged || dietCleared || audienceTrimmed || extraChanges.some((c) => c.startsWith('ผู้รับ'))) && { food: true }),
    ...(extraChanges.some((c) => c.startsWith('เวลาเสิร์ฟ')) && { snack: true }),
  };

  // The 05:00 summary has already gone out for a day that is today, so its readers need telling
  const nowSec = Math.floor(Date.now() / 1000);
  const bangkokDay = (t: number) => Math.floor((t + 7 * 3600) / 86400);
  const isToday = (t: number) => bangkokDay(t) === bangkokDay(nowSec);
  const todayAffected =
    (nowSec + 7 * 3600) % 86400 >= 5 * 3600 &&
    (groupRows ?? []).some((r) => {
      const offset = ((r.day_index ?? 1) - 1) * 86400;
      const meetingAhead = isToday(payload.starts_at + offset) && payload.ends_at + offset > nowSec;
      return meetingAhead || (!startsChanged && !!r.setup_starts_at && isToday(r.setup_starts_at));
    });
  const setupCleared = startsChanged && (groupRows ?? []).some((r) => !!r.setup_starts_at);

  // When the clock time moves and the serving times were left alone, ask the admin to check them
  const clock = (t: number) => (t + 7 * 3600) % 86400;
  const snackText =
    newSnackTimes === undefined && (clock(lead.starts_at) !== clock(payload.starts_at) || clock(lead.ends_at) !== clock(payload.ends_at))
      ? formatSnackTimes({ extra_details: nextExtraDetails ?? (updateExtraDetails ? null : lead.extra_details) })
      : null;

  // Single O(1) guard (10 bound params regardless of days_total)
  const guard =
    `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status = '${fromStatus}') AND NOT EXISTS (` +
    "SELECT 1 FROM bookings g JOIN bookings other " +
    "ON other.room_id = ? AND other.status IN ('pending', 'approved') " +
    "AND other.id != ? AND COALESCE(other.booking_group_id, '') != ? " +
    "AND COALESCE(other.setup_starts_at, other.starts_at) < (? + (g.day_index - 1) * 86400) " +
    "AND other.ends_at > (CASE WHEN ? = 1 THEN (? + (g.day_index - 1) * 86400) ELSE COALESCE(g.setup_starts_at, ? + (g.day_index - 1) * 86400) END) " +
    "WHERE (g.id = ? OR g.booking_group_id = ?))";
  const guardBindings: (string | number)[] = [
    leadId,
    payload.room_id, leadId, leadId, payload.ends_at,
    startsChangedFlag, payload.starts_at, payload.starts_at,
    leadId, leadId,
  ];

  const now = Math.floor(Date.now() / 1000);
  const stmts: D1PreparedStatement[] = [];

  if (updateItems) {
    stmts.push(
      db
        .prepare(`DELETE FROM booking_items WHERE booking_id IN (SELECT id FROM bookings WHERE id = ? OR booking_group_id = ?) AND ${guard}`)
        .bind(leadId, leadId, ...guardBindings)
    );
    // Insert via UNION ALL joined to group rows: O(1) statements per unique item chunk, independent of days_total
    const UNIQUE_ITEMS_PER_STMT = 15;
    for (let i = 0; i < detailedItems.length; i += UNIQUE_ITEMS_PER_STMT) {
      const chunk = detailedItems.slice(i, i + UNIQUE_ITEMS_PER_STMT);
      const itemSelects = chunk
        .map((_, idx) =>
          idx === 0
            ? 'SELECT ? AS item_code, ? AS item_name, ? AS quantity, ? AS unit_price, ? AS subtotal'
            : 'UNION ALL SELECT ?, ?, ?, ?, ?'
        )
        .join(' ');
      stmts.push(
        db
          .prepare(
            `INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
             SELECT lower(hex(randomblob(16))), d.id, v.item_code, v.item_name, v.quantity, v.unit_price, v.subtotal
             FROM bookings d JOIN (${itemSelects}) v
             WHERE (d.id = ? OR d.booking_group_id = ?) AND ${guard}`
          )
          .bind(
            ...chunk.flatMap((item) => [item.item_code, item.item_name, item.quantity, item.unit_price, item.subtotal]),
            leadId, leadId,
            ...guardBindings
          )
      );
    }
  }

  stmts.push(
    insertIf(
      db,
      'booking_status_history',
      {
        id: crypto.randomUUID(),
        booking_id: leadId,
        from_status: fromStatus,
        to_status: fromStatus,
        changed_by: changedByAdminId,
        reason,
        changed_at: now,
      },
      guard,
      guardBindings
    )
  );

  // Single UPDATE for the entire group (O(1) params and queries independent of days_total)
  stmts.push(
    db
      .prepare(`
        UPDATE bookings SET
          room_id = ?, meeting_type = ?,
          activity_name = ?, project_name = ?, organization_name = ?,
          coordinator_name = ?, coordinator_phone = ?, coordinator_email = ?, coordinator_line_id = ?,
          attendees_count = ?, staff_count = ?, table_layout = ?, vvip_seats = ?, vip_seats = ?,
          equipment_needed = ?,
          starts_at = ? + (day_index - 1) * 86400,
          ends_at = ? + (day_index - 1) * 86400,
          setup_starts_at = CASE WHEN ? = 1 THEN NULL ELSE setup_starts_at END,
          total_price_thb = CASE WHEN ? = 1 THEN ? ELSE total_price_thb END,
          extra_details = CASE WHEN ? = 1 THEN ? ELSE extra_details END,
          room_fee_thb = ?,
          deposit_thb = CASE WHEN id = ? THEN ? ELSE 0 END,
          updated_at = ?
        WHERE (id = ? OR booking_group_id = ?) AND status = '${fromStatus}' AND ${guard}
      `)
      .bind(
        payload.room_id, payload.meeting_type,
        activityName, projectName, orgName || null,
        coordinatorName, phoneClean, email || null, lineId || null,
        payload.attendees_count, payload.staff_count, payload.table_layout, vvipSeats, vipSeats,
        equipmentRaw || null,
        payload.starts_at, payload.ends_at,
        startsChangedFlag,
        updateItems ? 1 : 0, foodTotal,
        updateExtraDetails ? 1 : 0, nextExtraDetails,
        roomFee,
        leadId, deposit,
        now,
        leadId, leadId,
        ...guardBindings
      )
  );

  const batchRes = await db.batch(stmts);
  const updateRes = batchRes[batchRes.length - 1];
  if (!updateRes?.meta?.changes) {
    const current = await db.prepare('SELECT status FROM bookings WHERE id = ?').bind(leadId).first<{ status: BookingStatus }>();
    if (!current || current.status !== fromStatus) {
      throw new StatusTransitionError('ไม่สามารถแก้ไขได้ เนื่องจากสถานะของรายการเปลี่ยนไปแล้ว');
    }
    const latestConflicts = await findConflicts();
    if (latestConflicts.length > 0) {
      throw new BookingConflictError(undefined, latestConflicts);
    }
    throw new StatusTransitionError('ไม่สามารถแก้ไขข้อมูลใบจองได้ กรุณาลองใหม่อีกครั้ง');
  }

  return { leadId, room_fee_thb: roomFee, deposit_thb: deposit, total_price_thb: foodTotal, status: fromStatus, summary: reason, ...(lead.room_id !== payload.room_id && { roomChange: { from: lead.room_id, to: payload.room_id, feeFrom: lead.room_fee_thb ?? 0, feeTo: roomFee, deposit } }), ...(timeChange && { timeChange }), ...(Object.keys(detail).length > 0 && { detailChanges: detail }), todayAffected, setupCleared, ...(snackText && { snackWarning: `เวลาเสิร์ฟอาหารว่างยังเป็น ${snackText} กรุณาตรวจสอบกับผู้จอง` }) };
}

export class BookingNotFoundError extends Error {
  constructor(message = 'ไม่พบรายการจองที่ต้องการลบ') {
    super(message);
    this.name = 'BookingNotFoundError';
  }
}

const DELETABLE_STATUSES: BookingStatus[] = ['cancelled', 'rejected'];

/**
 * Permanently deletes a booking and its dependent rows.
 * Only cancelled/rejected bookings may be deleted. All deletes run in one
 * D1 batch (transaction) and are guarded by the status so a concurrent status
 * change cannot cause an approved/pending booking to be removed.
 */
export async function deleteBooking(
  db: D1Database,
  bookingId: string,
  actorName = 'ผู้ดูแล'
): Promise<{ booking_code: string; activity_name: string; status: BookingStatus }> {
  const booking = await db
    .prepare('SELECT id, booking_code, activity_name, status, booking_group_id FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<{ id: string; booking_code: string; activity_name: string; status: BookingStatus; booking_group_id: string | null }>();

  if (!booking) {
    throw new BookingNotFoundError();
  }
  if (booking.booking_group_id) bookingId = booking.booking_group_id;
  if (!DELETABLE_STATUSES.includes(booking.status)) {
    throw new StatusTransitionError(
      `ลบได้เฉพาะรายการที่ยกเลิกหรือไม่อนุมัติแล้วเท่านั้น (สถานะปัจจุบัน: ${booking.status})`
    );
  }

  // Multi-day: delete every day of the group (id = lead OR booking_group_id = lead)
  const deletable = `SELECT id FROM bookings WHERE (id = ? OR booking_group_id = ?) AND status IN ('cancelled', 'rejected')`;
  const results = await db.batch([
    db.prepare(
      `INSERT INTO booking_audit (booking_id, booking_code, from_status, to_status, actor, detail, at)
       SELECT id, booking_code, status, 'deleted', ?, activity_name, ? FROM bookings WHERE id = ? AND status IN ('cancelled', 'rejected')`
    ).bind(actorName, Math.floor(Date.now() / 1000), bookingId),
    db.prepare(`DELETE FROM line_notifications WHERE booking_id IN (${deletable})`).bind(bookingId, bookingId),
    db.prepare(`DELETE FROM notifications WHERE booking_id IN (${deletable})`).bind(bookingId, bookingId),
    db.prepare(`DELETE FROM booking_status_history WHERE booking_id IN (${deletable})`).bind(bookingId, bookingId),
    db.prepare(`DELETE FROM booking_items WHERE booking_id IN (${deletable})`).bind(bookingId, bookingId),
    db.prepare(`DELETE FROM bookings WHERE (id = ? OR booking_group_id = ?) AND status IN ('cancelled', 'rejected')`).bind(bookingId, bookingId),
  ]);

  const bookingDeleted = results[results.length - 1]?.meta?.changes ?? 0;
  if (bookingDeleted === 0) {
    throw new StatusTransitionError('ไม่สามารถลบได้ เนื่องจากสถานะของรายการเปลี่ยนไปแล้ว');
  }

  return { booking_code: booking.booking_code, activity_name: booking.activity_name, status: booking.status };
}
