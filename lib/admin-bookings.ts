import { addDaysToDateStr, countBookingDays } from "./date-utils";
import { bangkokDateToStartEpoch, isValidDateStr, MAX_CALENDAR_RANGE_DAYS } from "./calendar-rooms";

// Admin booking list + CSV export. D1 Free allows 50 queries per request, so details are
// loaded in bulk: the query count here never grows with the number of bookings.

export const ADMIN_PAGE_SIZE = 10;

export const STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;

export type StatusCounts = Record<"all" | (typeof STATUSES)[number], number>;

/** Bangkok midnight of a YYYY-MM-DD string, or null when missing/invalid. */
function bangkokDayStart(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00+07:00`);
  return Number.isNaN(ms) ? null : ms / 1000;
}

/** WHERE clause over lead rows (`b`) from the list/export query string. */
function buildWhere(params: URLSearchParams, withStatus: boolean) {
  let sql = "b.day_index = 1";
  const bindings: (string | number)[] = [];

  const status = params.get("status");
  if (withStatus && status && status !== "all") {
    if (status === "payment_submitted") {
      sql += " AND b.status = 'approved' AND b.payment_status = 'submitted'";
    } else if (status === "cancelled") {
      sql += " AND b.status IN ('cancelled', 'rejected')";
    } else {
      sql += " AND b.status = ?";
      bindings.push(status);
    }
  }
  const roomId = params.get("room_id");
  if (roomId && roomId !== "all") {
    sql += " AND b.room_id = ?";
    bindings.push(roomId);
  }
  const search = params.get("search")?.trim();
  if (search) {
    // instr, not LIKE: D1 rejects LIKE patterns over 50 bytes (about 16 Thai characters).
    const columns = ["b.activity_name", "b.project_name", "b.coordinator_name", "b.booking_code"];
    sql += ` AND (${columns.map((c) => `instr(lower(${c}), lower(?)) > 0`).join(" OR ")})`;
    bindings.push(search, search, search, search);
  }
  // Date of room use: a multi-day group matches when any of its days is in the range.
  const from = bangkokDayStart(params.get("from"));
  const to = bangkokDayStart(params.get("to"));
  if (from !== null || to !== null) {
    sql += " AND EXISTS (SELECT 1 FROM bookings u WHERE (u.id = b.id OR u.booking_group_id = b.id)";
    if (from !== null) {
      sql += " AND u.starts_at >= ?";
      bindings.push(from);
    }
    if (to !== null) {
      sql += " AND u.starts_at < ?";
      bindings.push(to + 86400);
    }
    sql += ")";
  }
  return { sql, bindings };
}

const SELECT_LEADS = "SELECT b.*, r.name as room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE ";

function groupBy(rows: any[], key: (row: any) => string) {
  const groups = new Map<string, any[]>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}

async function allRows(db: D1Database, sql: string, bindings: unknown[]): Promise<any[]> {
  const res = await db.prepare(sql).bind(...bindings).all();
  return (res.results ?? []) as any[];
}

/**
 * Sets `items`, and for multi-day bookings `day_menus`, `group_food_total_thb` and `last_starts_at`.
 * `leads` is an SQL list for IN (...) naming the lead ids: placeholders or a subquery.
 */
async function attachDetails(db: D1Database, bookings: any[], leads: string, bindings: unknown[]) {
  const inGroup = `(d.id IN (${leads}) OR d.booking_group_id IN (${leads}))`;
  const twice = [...bindings, ...bindings];
  const items = await allRows(db, `SELECT i.* FROM booking_items i JOIN bookings d ON d.id = i.booking_id WHERE ${inGroup}`, twice);
  const days = await allRows(
    db,
    `SELECT d.id, d.booking_group_id, d.day_index, d.starts_at, d.total_price_thb FROM bookings d WHERE ${inGroup} ORDER BY d.day_index`,
    twice
  );

  const itemsByBooking = groupBy(items, (i) => i.booking_id);
  const daysByLead = groupBy(days, (d) => d.booking_group_id ?? d.id);

  for (const b of bookings) {
    b.items = itemsByBooking.get(b.id) ?? [];
    if ((b.days_total ?? 1) <= 1) continue;
    const group = daysByLead.get(b.id) ?? [];
    b.last_starts_at = group.at(-1)?.starts_at;
    b.day_menus = group.map((d) => ({
      day_index: d.day_index,
      total_price_thb: d.total_price_thb ?? 0,
      items: (itemsByBooking.get(d.id) ?? []).map(({ item_code, item_name, quantity, subtotal }) => ({ item_code, item_name, quantity, subtotal })),
    }));
    b.group_food_total_thb = b.day_menus.reduce((sum: number, m: { total_price_thb: number }) => sum + m.total_price_thb, 0);
  }
}

/** One page of the admin list, with tab counts (which ignore the selected status). 5 queries. */
export async function getAdminBookingsPage(db: D1Database, params: URLSearchParams) {
  const base = buildWhere(params, false);
  const countRows = await allRows(
    db,
    `SELECT b.status, COUNT(*) AS n, SUM(CASE WHEN b.status = 'approved' AND b.payment_status = 'submitted' THEN 1 ELSE 0 END) AS payment_submitted FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE ${base.sql} GROUP BY b.status`,
    base.bindings
  );
  const counts: StatusCounts = { all: 0, pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  let paymentSubmittedCount = 0;
  for (const row of countRows) {
    counts[row.status as (typeof STATUSES)[number]] = row.n;
    counts.all += row.n;
    paymentSubmittedCount += Number(row.payment_submitted ?? 0);
  }

  // No separate "rejected" status anymore: old rows count as cancelled
  counts.cancelled += counts.rejected;
  counts.rejected = 0;

  const status = params.get("status");
  const total =
    status && status !== "all"
      ? status === "payment_submitted"
        ? paymentSubmittedCount
        : counts[status as (typeof STATUSES)[number]] ?? 0
      : counts.all;
  const requested = Math.floor(Number(params.get("page"))) || 1;
  const page = Math.min(Math.max(requested, 1), Math.max(Math.ceil(total / ADMIN_PAGE_SIZE), 1));

  const where = buildWhere(params, true);
  // Date of use: unfinished bookings first (nearest first), then finished ones (latest first).
  // A multi-day booking is finished only when its last day is.
  const endsAt = "(CASE WHEN b.days_total > 1 THEN (SELECT MAX(u.ends_at) FROM bookings u WHERE u.id = b.id OR u.booking_group_id = b.id) ELSE b.ends_at END)";
  const now = Math.floor(Date.now() / 1000);
  const bookings = await allRows(
    db,
    `${SELECT_LEADS}${where.sql} ORDER BY ${endsAt} <= ?, CASE WHEN ${endsAt} <= ? THEN -${endsAt} ELSE b.starts_at END, b.id LIMIT ? OFFSET ?`,
    [...where.bindings, now, now, ADMIN_PAGE_SIZE, (page - 1) * ADMIN_PAGE_SIZE]
  );

  if (bookings.length > 0) {
    const ids = bookings.map((b) => b.id);
    const marks = ids.map(() => "?").join(",");
    await attachDetails(db, bookings, marks, ids);
    const history = await allRows(
      db,
      `SELECT h.*, a.display_name AS changed_by_name FROM booking_status_history h LEFT JOIN admins a ON a.id = h.changed_by WHERE h.booking_id IN (${marks}) ORDER BY h.changed_at ASC`,
      ids
    );
    const historyByBooking = groupBy(history, (h) => h.booking_id);
    for (const b of bookings) b.history = historyByBooking.get(b.id) ?? [];
  }

  return { bookings, total, page, page_size: ADMIN_PAGE_SIZE, counts, payment_submitted_count: paymentSubmittedCount };
}

/** Single lead booking with room_name, items, day_menus and history (for PATCH response). */
export async function getAdminBookingById(db: D1Database, bookingId: string) {
  const row = await db
    .prepare("SELECT id, booking_group_id FROM bookings WHERE id = ?")
    .bind(bookingId)
    .first<{ id: string; booking_group_id: string | null }>();
  if (!row) return null;
  const leadId = row.booking_group_id ?? row.id;
  const bookings = await allRows(db, `${SELECT_LEADS}b.id = ?`, [leadId]);
  if (bookings.length === 0) return null;
  await attachDetails(db, bookings, "?", [leadId]);
  const history = await allRows(
    db,
    "SELECT h.*, a.display_name AS changed_by_name FROM booking_status_history h LEFT JOIN admins a ON a.id = h.changed_by WHERE h.booking_id = ? ORDER BY h.changed_at ASC",
    [leadId]
  );
  bookings[0].history = history;
  return bookings[0];
}

/** Every booking matching the filters, ordered by date of use. 3 queries. */
export async function getAdminBookingsForExport(db: D1Database, params: URLSearchParams) {
  const where = buildWhere(params, true);
  const bookings = await allRows(db, `${SELECT_LEADS}${where.sql} ORDER BY b.starts_at ASC, b.id ASC`, where.bindings);
  if (bookings.length > 0) {
    await attachDetails(db, bookings, `SELECT b.id FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE ${where.sql}`, where.bindings);
  }
  return bookings;
}

/** Admin calendar day rows within [from, to] (Bangkok, max 93 days inclusive). 1 query. */
export async function getAdminCalendarBookings(
  db: D1Database,
  params: URLSearchParams
): Promise<{ bookings: any[] } | { error: string; status: 400 }> {
  const fromParam = params.get("from");
  const toParam = params.get("to");
  if (!isValidDateStr(fromParam) || !isValidDateStr(toParam)) {
    return { error: "รูปแบบวันที่ from/to ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)", status: 400 };
  }
  const spanDays = countBookingDays(fromParam, toParam);
  if (spanDays === 0) {
    return { error: "วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด", status: 400 };
  }
  if (spanDays > MAX_CALENDAR_RANGE_DAYS) {
    return { error: `ช่วงวันที่ต้องไม่เกิน ${MAX_CALENDAR_RANGE_DAYS} วัน`, status: 400 };
  }

  let sql = `
    SELECT b.id, b.booking_group_id, b.booking_code, b.room_id, r.name as room_name,
           b.activity_name, b.project_name, b.organization_name,
           b.coordinator_name, b.coordinator_phone, b.meeting_type,
           b.attendees_count, b.staff_count, b.starts_at, b.ends_at,
           b.status, b.day_index, b.days_total,
           b.room_fee_thb, b.deposit_thb, b.total_price_thb, b.payment_status
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    WHERE b.starts_at < ? AND b.ends_at > ?
  `;
  const bindings: (string | number)[] = [
    bangkokDateToStartEpoch(addDaysToDateStr(toParam, 1)),
    bangkokDateToStartEpoch(fromParam),
  ];

  const status = params.get("status");
  if (status && status !== "all") {
    if (status === "payment_submitted") {
      sql += " AND b.status = 'approved' AND b.payment_status = 'submitted'";
    } else if (status === "cancelled") {
      sql += " AND b.status IN ('cancelled', 'rejected')";
    } else {
      sql += " AND b.status = ?";
      bindings.push(status);
    }
  }
  const roomId = params.get("room_id");
  if (roomId && roomId !== "all") {
    sql += " AND b.room_id = ?";
    bindings.push(roomId);
  }
  const search = params.get("search")?.trim();
  if (search) {
    const columns = ["b.activity_name", "b.project_name", "b.coordinator_name", "b.organization_name", "b.booking_code"];
    sql += ` AND (${columns.map((c) => `instr(lower(COALESCE(${c}, '')), lower(?)) > 0`).join(" OR ")})`;
    bindings.push(search, search, search, search, search);
  }

  sql += " ORDER BY b.starts_at ASC, b.id ASC LIMIT 1000";
  const rows = await allRows(db, sql, bindings);
  return {
    bookings: rows.map((row) => ({
      ...row,
      lead_id: row.booking_group_id ?? row.id,
    })),
  };
}
