import { FOOD_CATALOG, CreateBookingPayload, BookingRecord, BookingStatus, MeetingType, ROOM_FEE_CATALOG, MAX_BOOKING_DAYS, MAX_SETUP_DAYS_BEFORE, isValidThaiTaxId, isValidEmail } from './types';
export { isValidThaiTaxId, isValidEmail } from './types';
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

export function validateBookingPayload(payload: CreateBookingPayload, roomCapacity: number) {
  if (!payload.request_key || payload.request_key.trim().length === 0) {
    throw new ValidationError('จำเป็นต้องระบุ request_key');
  }
  if (!payload.activity_name?.trim()) {
    throw new ValidationError('จำเป็นต้องระบุชื่อกิจกรรม');
  }
  if (!payload.project_name?.trim()) {
    throw new ValidationError('จำเป็นต้องระบุชื่อโครงการ/กิจกรรมหลัก');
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

  // Capacity rule: compare attendees_count against roomCapacity (staff excluded)
  if (payload.attendees_count > roomCapacity) {
    throw new ValidationError(`จำนวนผู้เข้าร่วม (${payload.attendees_count} คน) เกินความจุสูงสุดของห้อง (${roomCapacity} คน)`);
  }

  // Duration: min 2 hours (7200 seconds)
  const duration = payload.ends_at - payload.starts_at;
  if (duration < 7200) {
    throw new ValidationError('เวลาจองขั้นต่ำต้องไม่น้อยกว่า 2 ชั่วโมง');
  }

  // Allowed booking window: 06:00 - 19:00 Bangkok time (UTC+7), same day.
  // Outside 08:30 - 16:30 is "นอกเวลาราชการ" (flagged, staff decide on approval).
  const startLocal = getBangkokHour(payload.starts_at);
  const endLocal = getBangkokHour(payload.ends_at);

  const startMins = startLocal.hour * 60 + startLocal.minute;
  const endMins = endLocal.hour * 60 + endLocal.minute;

  if (startMins < 6 * 60 || endMins > 19 * 60 || endMins <= startMins || duration >= 86400) {
    throw new ValidationError('เลือกเวลาได้ระหว่าง 06:00 – 19:00 น. และต้องเริ่มและสิ้นสุดภายในวันเดียวกัน');
  }

  const days = payload.days ?? 1;
  if (!Number.isInteger(days) || days < 1 || days > MAX_BOOKING_DAYS) {
    throw new ValidationError(`จองต่อเนื่องได้ไม่เกิน ${MAX_BOOKING_DAYS} วัน`);
  }

  // Advance booking check: max 30 days
  const now = Math.floor(Date.now() / 1000);
  if (payload.starts_at < now - 300) { // allow 5 mins grace for network latency
    throw new ValidationError('ไม่สามารถจองเวลาย้อนหลังได้');
  }
  // ponytail: end of 30th calendar day in Bangkok (UTC+7)
  const bkkNow = new Date((now + 7 * 3600) * 1000);
  bkkNow.setUTCHours(23, 59, 59, 0);
  const maxAdvanceSec = Math.floor(bkkNow.getTime() / 1000) - 7 * 3600 + (30 * 86400);
  if (payload.starts_at + (days - 1) * 86400 > maxAdvanceSec) {
    throw new ValidationError('สามารถจองล่วงหน้าได้ไม่เกิน 30 วัน');
  }

  // Per-day menus (multi-day only): one item list per booked day
  if (payload.items_by_day !== undefined) {
    if (days <= 1 || !Array.isArray(payload.items_by_day) || payload.items_by_day.length !== days) {
      throw new ValidationError('รายการอาหารรายวันต้องมีจำนวนเท่ากับจำนวนวันที่จอง');
    }
  }

  // Items validation (shared list + every per-day list)
  for (const list of [payload.items, ...(payload.items_by_day ?? [])]) {
    if (!list || list.length === 0) continue;
    if (!Array.isArray(list)) throw new ValidationError('รูปแบบรายการอาหารไม่ถูกต้อง');
    for (const item of list) {
      if (!FOOD_CATALOG[item.item_code]) {
        throw new ValidationError(`ไม่พบรายการอาหาร/เครื่องดื่มรหัส: ${item.item_code}`);
      }
      if (item.quantity <= 0) {
        throw new ValidationError(`จำนวนของ ${FOOD_CATALOG[item.item_code].name} ต้องมากกว่า 0`);
      }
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
    const { hour, minute } = getBangkokHour(setup);
    const setupMins = hour * 60 + minute;
    const bkkDay = (t: number) => Math.floor((t + 7 * 3600) / 86400); // Bangkok calendar day index
    const daysBefore = bkkDay(payload.starts_at) - bkkDay(setup);
    if (!Number.isInteger(setup) || lead <= 0 || daysBefore > MAX_SETUP_DAYS_BEFORE || setupMins < 6 * 60 || setupMins >= 19 * 60) {
      throw new ValidationError('เวลาเข้าจัดเตรียมต้องอยู่ก่อนเวลาเริ่ม ไม่เกิน 2 วันก่อนวันจัดงาน และอยู่ในช่วง 06:00 ถึงก่อน 19:00 น.');
    }
    if (bkkDay(setup) < bkkDay(Math.floor(Date.now() / 1000))) {
      throw new ValidationError('วันเข้าจัดเตรียมต้องไม่เป็นวันที่ผ่านมาแล้ว');
    }
  }

  const diet = payload.extra_details?.diet;
  if (diet) {
    for (const k of ['halal', 'vegetarian', 'jay'] as const) {
      const v = diet[k];
      if (v !== undefined && (!Number.isInteger(v) || v < 0)) {
        throw new ValidationError('จำนวนอาหารพิเศษต้องเป็นจำนวนเต็มไม่ติดลบ');
      }
    }
    if ((diet.allergy_note?.length ?? 0) > 500) throw new ValidationError('ข้อมูลการแพ้อาหารยาวเกินไป');
  }
  const times = payload.extra_details?.snack_times;
  if (times) {
    for (const t of [times.morning, times.afternoon]) {
      if (t && !HHMM.test(t)) throw new ValidationError('รูปแบบเวลาเสิร์ฟอาหารว่างไม่ถูกต้อง');
    }
  }
}

/** Column names + values for the organization / invoice / setup / extra fields (same order). */
const EXTRA_COLUMNS = `organization_name, coordinator_email, invoice_requested, invoice_name, invoice_address,
      invoice_tax_id, invoice_branch, setup_starts_at, extra_details, terms_accepted_at, terms_version`;
const EXTRA_PLACEHOLDERS = '?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?';

function extraColumnValues(payload: CreateBookingPayload, dayOffsetSec = 0): (string | number | null)[] {
  const inv = payload.invoice;
  const extra = payload.extra_details;
  const hasExtra = !!extra && (!!extra.diet || !!extra.snack_times);
  return [
    payload.organization_name?.trim() || null,
    payload.coordinator_email?.trim() || null,
    inv ? 1 : 0,
    inv ? inv.name.trim() : null,
    inv ? inv.address.trim() : null,
    inv ? inv.tax_id.replace(/[-\s]/g, '') : null,
    inv ? inv.branch?.trim() || null : null,
    payload.setup_starts_at ? payload.setup_starts_at + dayOffsetSec : null,
    hasExtra ? JSON.stringify(extra) : null,
    payload.terms_accepted_at ?? null,
    payload.terms_version ?? null,
  ];
}

/** SQL expression for when a booking starts holding the room (setup time, else start time). */
export const OCCUPIED_FROM_SQL = 'COALESCE(setup_starts_at, starts_at)';

export function calculateTotalPrice(items: { item_code: string; quantity: number }[]): {
  total: number;
  detailedItems: { item_code: string; item_name: string; quantity: number; unit_price: number; subtotal: number }[];
} {
  let total = 0;
  const detailedItems = [];

  for (const item of items) {
    const catalogItem = FOOD_CATALOG[item.item_code];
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

export function calculateRoomFee(roomId: string, meetingType: MeetingType): {
  roomFee: number;
  deposit: number;
  categoryLabel: string;
} {
  const roomRates = ROOM_FEE_CATALOG[roomId];
  if (!roomRates) {
    throw new ValidationError(`ไม่พบข้อมูลอัตราค่าเช่าสำหรับห้อง: ${roomId}`);
  }
  const feeInfo = roomRates[meetingType];
  if (!feeInfo) {
    throw new ValidationError(`ไม่พบข้อมูลอัตราค่าเช่าสำหรับประเภทงาน: ${meetingType}`);
  }
  return {
    roomFee: feeInfo.dailyRate,
    deposit: feeInfo.deposit,
    categoryLabel: feeInfo.categoryLabel,
  };
}

// Generate random booking code e.g. BK-202610-A1B2
export function generateBookingCode(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `BK-${year}${month}-${rand}`;
}

export async function createBookingAtomic(db: D1Database, payload: CreateBookingPayload): Promise<{ booking: BookingRecord; isExisting: boolean }> {
  // 1. Fetch room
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

  if ((payload.days ?? 1) > 1) {
    return createMultiDayBooking(db, payload, payload.days!);
  }

  // 4. Calculate prices
  const { total, detailedItems } = calculateTotalPrice(payload.items || []);
  const { roomFee, deposit } = calculateRoomFee(payload.room_id, payload.meeting_type);
  const bookingId = crypto.randomUUID();
  const bookingCode = generateBookingCode();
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
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ${EXTRA_PLACEHOLDERS}
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE room_id = ?
        AND status IN ('pending', 'approved')
        AND ${OCCUPIED_FROM_SQL} < ?
        AND ends_at > ?
    )
    ON CONFLICT(request_key) DO NOTHING;
  `;

  const insertBookingStmt = db.prepare(insertBookingQuery).bind(
    bookingId,
    payload.request_key,
    bookingCode,
    payload.room_id,
    payload.activity_name,
    payload.project_name,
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

  const res = await insertBookingStmt.run();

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

  // 6. Insert items & initial history & notification in batch
  const batchStmts = [];
  for (const item of detailedItems) {
    const itemId = crypto.randomUUID();
    batchStmts.push(
      db.prepare(`
        INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(itemId, bookingId, item.item_code, item.item_name, item.quantity, item.unit_price, item.subtotal)
    );
  }

  const historyId = crypto.randomUUID();
  batchStmts.push(
    db.prepare(`
      INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by, reason, changed_at)
      VALUES (?, ?, NULL, 'pending', NULL, 'สร้างคำขอจองใหม่', ?)
    `).bind(historyId, bookingId, now)
  );

  const notifId = crypto.randomUUID();
  batchStmts.push(
    db.prepare(`
      INSERT INTO notifications (id, booking_id, event_type, history_id, recipient_type, is_read, created_at)
      VALUES (?, ?, 'pending', ?, 'admin', 0, ?)
    `).bind(notifId, bookingId, historyId, now)
  );

  if (batchStmts.length > 0) {
    await db.batch(batchStmts);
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
  days: number
): Promise<{ booking: BookingRecord; isExisting: boolean }> {
  const DAY = 86400;
  // s = when the room is held that day (setup time if given), e = event end
  const range = (i: number) => ({ s: (payload.setup_starts_at || payload.starts_at) + i * DAY, e: payload.ends_at + i * DAY });

  const findBusy = async (): Promise<BusyRange[]> => {
    const busy: BusyRange[] = [];
    for (let i = 0; i < days; i++) {
      const { s, e } = range(i);
      const { results } = await db.prepare(`
        SELECT ${OCCUPIED_FROM_SQL} AS starts_at, ends_at, status FROM bookings
        WHERE room_id = ? AND status IN ('pending', 'approved') AND ${OCCUPIED_FROM_SQL} < ? AND ends_at > ?
        ORDER BY 1
      `).bind(payload.room_id, e, s).all<BusyRange>();
      busy.push(...(results ?? []));
    }
    return busy;
  };

  const conflictMsg = 'ห้องไม่ว่างในบางวันที่เลือก กรุณาเลือกวันหรือเวลาอื่นหรือติดต่อผู้ดูแล';
  const pre = await findBusy();
  if (pre.length > 0) throw new BookingConflictError(conflictMsg, pre);

  // Menu per day: `items_by_day[i]` when provided, otherwise the shared `items` for every day.
  const dayCalcs = Array.from({ length: days }, (_, i) =>
    calculateTotalPrice((payload.items_by_day ? payload.items_by_day[i] : payload.items) || [])
  );
  const { roomFee, deposit } = calculateRoomFee(payload.room_id, payload.meeting_type);
  const leadId = crypto.randomUUID();
  const bookingCode = generateBookingCode();
  const now = Math.floor(Date.now() / 1000);

  const insertSql = `
    INSERT INTO bookings (
      id, request_key, booking_code, room_id,
      activity_name, project_name, coordinator_name, coordinator_phone, coordinator_line_id,
      meeting_type, attendees_count, staff_count, table_layout, vvip_seats, vip_seats,
      equipment_needed,
      starts_at, ends_at, status, total_price_thb, room_fee_thb, deposit_thb, created_at, updated_at,
      booking_group_id, day_index, days_total,
      ${EXTRA_COLUMNS}
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ${EXTRA_PLACEHOLDERS}
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE room_id = ? AND status IN ('pending', 'approved') AND ${OCCUPIED_FROM_SQL} < ? AND ends_at > ?
    )
    ON CONFLICT(request_key) DO NOTHING;
  `;

  const inserts = [];
  const rowIds: string[] = [];
  for (let i = 0; i < days; i++) {
    const { s, e } = range(i);
    rowIds.push(i === 0 ? leadId : crypto.randomUUID());
    inserts.push(db.prepare(insertSql).bind(
      rowIds[i],
      i === 0 ? payload.request_key : `${payload.request_key}#${i + 1}`,
      i === 0 ? bookingCode : `${bookingCode}-D${i + 1}`,
      payload.room_id,
      payload.activity_name,
      payload.project_name,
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
      payload.starts_at + i * DAY, // event start (s may be the earlier setup time)
      e,
      dayCalcs[i].total,
      roomFee,
      i === 0 ? deposit : 0, // deposit is charged once (day 1)
      now,
      now,
      leadId,
      i + 1,
      days,
      ...extraColumnValues(payload, i * DAY),
      // WHERE NOT EXISTS params:
      payload.room_id,
      e,
      s
    ));
  }

  const results = await db.batch(inserts);
  const failed = results.some((r) => !r.meta.changes);
  if (failed) {
    // Same request_key already stored (retry) -> idempotent return of day 1
    const collided = await db.prepare('SELECT * FROM bookings WHERE request_key = ?').bind(payload.request_key).first<BookingRecord>();
    if (collided && collided.id !== leadId) {
      return { booking: collided, isExisting: true };
    }
    // Lost a race on some day: remove the rows we did insert, then report conflicts
    await db.prepare('DELETE FROM bookings WHERE booking_group_id = ?').bind(leadId).run();
    throw new BookingConflictError(conflictMsg, await findBusy());
  }

  const batchStmts = [];
  for (let d = 0; d < rowIds.length; d++) {
    const rowId = rowIds[d];
    for (const item of dayCalcs[d].detailedItems) {
      batchStmts.push(
        db.prepare(`
          INSERT INTO booking_items (id, booking_id, item_code, item_name, quantity, unit_price, subtotal)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(crypto.randomUUID(), rowId, item.item_code, item.item_name, item.quantity, item.unit_price, item.subtotal)
      );
    }
  }
  const historyId = crypto.randomUUID();
  batchStmts.push(
    db.prepare(`
      INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by, reason, changed_at)
      VALUES (?, ?, NULL, 'pending', NULL, ?, ?)
    `).bind(historyId, leadId, `สร้างคำขอจองใหม่ (${days} วันต่อเนื่อง)`, now),
    db.prepare(`
      INSERT INTO notifications (id, booking_id, event_type, history_id, recipient_type, is_read, created_at)
      VALUES (?, ?, 'pending', ?, 'admin', 0, ?)
    `).bind(crypto.randomUUID(), leadId, historyId, now)
  );
  await db.batch(batchStmts);

  const created = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(leadId).first<BookingRecord>();
  return { booking: created!, isExisting: false };
}

export async function updateBookingStatus(
  db: D1Database,
  bookingId: string,
  fromStatus: BookingStatus,
  toStatus: BookingStatus,
  changedByAdminId: string,
  reason?: string
): Promise<void> {
  // Validate allowed transitions
  if (fromStatus === 'pending') {
    if (!['approved', 'rejected', 'cancelled'].includes(toStatus)) {
      throw new StatusTransitionError(`ไม่อนุญาตให้เปลี่ยนสถานะจาก pending เป็น ${toStatus}`);
    }
  } else if (fromStatus === 'approved') {
    if (toStatus !== 'cancelled') {
      throw new StatusTransitionError(`ไม่อนุญาตให้เปลี่ยนสถานะจาก approved เป็น ${toStatus} (เปลี่ยนได้เฉพาะ cancelled)`);
    }
  } else {
    throw new StatusTransitionError(`ไม่สามารถเปลี่ยนสถานะจาก ${fromStatus} ได้ (เป็นสถานะสิ้นสุด)`);
  }

  if (toStatus === 'rejected' && (!reason || reason.trim().length === 0)) {
    throw new ValidationError('จำเป็นต้องระบุเหตุผลเมื่อไม่อนุมัติคำขอ');
  }

  const now = Math.floor(Date.now() / 1000);

  // Multi-day groups change status together; the day-1 row (group id) is the lead.
  const row = await db.prepare('SELECT booking_group_id FROM bookings WHERE id = ?').bind(bookingId).first<{ booking_group_id: string | null }>();
  if (row?.booking_group_id) bookingId = row.booking_group_id;

  // 1. Conditional status update
  const updateRes = await db.prepare(`
    UPDATE bookings
    SET status = ?, updated_at = ?
    WHERE id = ? AND status = ?
  `).bind(toStatus, now, bookingId, fromStatus).run();

  if (!updateRes.meta.changes || updateRes.meta.changes === 0) {
    throw new StatusTransitionError('ไม่สามารถเปลี่ยนสถานะได้ เนื่องจากสถานะปัจจุบันของรายการเปลี่ยนไปแล้ว');
  }

  // 2. Insert history and notifications atomically
  const historyId = crypto.randomUUID();
  const notifId = crypto.randomUUID();
  const batchStmts = [
    db.prepare(`
      INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by, reason, changed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(historyId, bookingId, fromStatus, toStatus, changedByAdminId, reason || null, now),

    db.prepare(`
      INSERT INTO notifications (id, booking_id, event_type, history_id, recipient_type, is_read, created_at)
      VALUES (?, ?, ?, ?, 'admin', 0, ?)
    `).bind(notifId, bookingId, toStatus, historyId, now),
  ];

  // Other days of the same group follow the lead's status
  batchStmts.push(
    db.prepare(`
      UPDATE bookings SET status = ?, updated_at = ?
      WHERE booking_group_id = ? AND id != ? AND status = ?
    `).bind(toStatus, now, bookingId, bookingId, fromStatus)
  );

  // If approved: insert into line_notifications queue
  if (toStatus === 'approved') {
    const lineNotifId = crypto.randomUUID();
    const retryKey = crypto.randomUUID();
    batchStmts.push(
      db.prepare(`
        INSERT INTO line_notifications (id, booking_id, history_id, retry_key, status, attempts, created_at)
        VALUES (?, ?, ?, ?, 'pending', 0, ?)
        ON CONFLICT(booking_id, history_id) DO NOTHING
      `).bind(lineNotifId, bookingId, historyId, retryKey, now)
    );
  }

  await db.batch(batchStmts);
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
    .prepare('SELECT id, room_id, meeting_type, status, booking_group_id FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<{ id: string; room_id: string; meeting_type: MeetingType; status: BookingStatus; booking_group_id: string | null }>();
  if (!row) throw new BookingNotFoundError('ไม่พบรายการจอง');

  // Multi-day groups change together; the day-1 row (group id) is the lead.
  const leadId = row.booking_group_id ?? row.id;
  const lead = row.id === leadId
    ? row
    : await db
        .prepare('SELECT id, room_id, meeting_type, status, booking_group_id FROM bookings WHERE id = ?')
        .bind(leadId)
        .first<typeof row>();
  if (!lead) throw new BookingNotFoundError('ไม่พบรายการจอง');

  if (lead.status !== 'pending') {
    throw new StatusTransitionError('เปลี่ยนประเภทงานได้เฉพาะรายการที่รออนุมัติ (pending) เท่านั้น');
  }
  if (lead.meeting_type === newType) {
    throw new ValidationError('ประเภทงานนี้ตรงกับที่เลือกไว้แล้ว');
  }

  const before = calculateRoomFee(lead.room_id, lead.meeting_type);
  const after = calculateRoomFee(lead.room_id, newType);
  const now = Math.floor(Date.now() / 1000);

  // Conditional on status = 'pending' so a concurrent approve/cancel wins safely.
  const updateRes = await db
    .prepare(`
      UPDATE bookings
      SET meeting_type = ?, room_fee_thb = ?,
          deposit_thb = CASE WHEN id = ? THEN ? ELSE 0 END,
          updated_at = ?
      WHERE (id = ? OR booking_group_id = ?) AND status = 'pending'
    `)
    .bind(newType, after.roomFee, leadId, after.deposit, now, leadId, leadId)
    .run();
  if (!updateRes.meta.changes) {
    throw new StatusTransitionError('ไม่สามารถเปลี่ยนประเภทงานได้ เนื่องจากสถานะของรายการเปลี่ยนไปแล้ว');
  }

  const reason =
    `เปลี่ยนประเภทงาน: ${before.categoryLabel} → ${after.categoryLabel} ` +
    `(ค่าห้อง ${before.roomFee.toLocaleString('en-US')} → ${after.roomFee.toLocaleString('en-US')} บาท/วัน, ` +
    `เงินประกัน ${before.deposit.toLocaleString('en-US')} → ${after.deposit.toLocaleString('en-US')} บาท)`;
  await db
    .prepare(`
      INSERT INTO booking_status_history (id, booking_id, from_status, to_status, changed_by, reason, changed_at)
      VALUES (?, ?, 'pending', 'pending', ?, ?, ?)
    `)
    .bind(crypto.randomUUID(), leadId, changedByAdminId, reason, now)
    .run();

  return { from: lead.meeting_type, to: newType, room_fee_thb: after.roomFee, deposit_thb: after.deposit };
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
  bookingId: string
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
