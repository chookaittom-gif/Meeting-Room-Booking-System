import { isMeetingTypeAllowedForRoom, MeetingType, ROOM_CATALOG, ROOM_FEE_CATALOG, RoomFeeInfo, RoomId } from './types';

export const ROOM_FEE_SETTINGS_KEY = 'room_fee_overrides';
export const MAX_ROOM_FEE = 1_000_000;
export const EDITABLE_ROOM_FEE_TYPES = ['seminar', 'wedding'] as const;
export type EditableRoomFeeType = (typeof EDITABLE_ROOM_FEE_TYPES)[number];

export type RoomFeeOverrideValue = number | { dailyRate: number; halfDayRate?: number; deposit: number };
export type RoomFeeOverrides = Record<string, Partial<Record<EditableRoomFeeType, RoomFeeOverrideValue>>>;

export class RoomFeeValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomFeeValidationError';
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Auto-compute default booking deposit as 50% of 1-day room fee (used for defaults and legacy numeric overrides). */
export function calculateDeposit(dailyRate: number): number {
  return Math.round(dailyRate / 2);
}

/** Auto-compute default half-day room fee as 50% of full-day rate when legacy overrides omit halfDayRate. */
export function calculateHalfDayRate(dailyRate: number): number {
  return Math.round(dailyRate / 2);
}

const isValidFee = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_ROOM_FEE;

function resolveRoomRate(
  patchVal: unknown,
  base: RoomFeeInfo
): { dailyRate: number; halfDayRate: number; deposit: number } {
  if (isValidFee(patchVal)) {
    return { dailyRate: patchVal, halfDayRate: calculateHalfDayRate(patchVal), deposit: calculateDeposit(patchVal) };
  }
  if (isPlainObject(patchVal) && isValidFee(patchVal.dailyRate) && isValidFee(patchVal.deposit)) {
    const halfDayRate = isValidFee(patchVal.halfDayRate)
      ? patchVal.halfDayRate
      : calculateHalfDayRate(patchVal.dailyRate);
    return { dailyRate: patchVal.dailyRate, halfDayRate, deposit: patchVal.deposit };
  }
  return { dailyRate: base.dailyRate, halfDayRate: base.halfDayRate, deposit: base.deposit };
}

/** Merge stored overrides onto default ROOM_FEE_CATALOG, syncing small_group with seminar and keeping internal at 0. */
export function mergeRoomFeeCatalog(
  overrides?: RoomFeeOverrides | null
): Record<string, Record<MeetingType, RoomFeeInfo>> {
  const result: Record<string, Record<MeetingType, RoomFeeInfo>> = {};

  for (const [roomId, baseRates] of Object.entries(ROOM_FEE_CATALOG)) {
    const patch = overrides && Object.hasOwn(overrides, roomId) ? overrides[roomId] : undefined;
    const seminar = resolveRoomRate(patch?.seminar, baseRates.seminar);
    const wedding = resolveRoomRate(patch?.wedding, baseRates.wedding);

    result[roomId] = {
      seminar: {
        ...seminar,
        categoryLabel: baseRates.seminar.categoryLabel,
      },
      small_group: {
        ...seminar,
        categoryLabel: baseRates.small_group.categoryLabel,
      },
      wedding: {
        ...wedding,
        categoryLabel: baseRates.wedding.categoryLabel,
      },
      internal: {
        dailyRate: 0,
        halfDayRate: 0,
        deposit: 0,
        categoryLabel: baseRates.internal.categoryLabel,
      },
    };
  }

  return result;
}

/** Read effective room fee catalog from system_settings, falling back to ROOM_FEE_CATALOG defaults. */
export async function getEffectiveRoomFeeCatalog(
  db: D1Database | null | undefined
): Promise<Record<string, Record<MeetingType, RoomFeeInfo>>> {
  if (!db) return mergeRoomFeeCatalog(null);
  try {
    const row = await db
      .prepare('SELECT value FROM system_settings WHERE key = ?')
      .bind(ROOM_FEE_SETTINGS_KEY)
      .first<{ value: string }>();
    if (!row?.value) return mergeRoomFeeCatalog(null);
    const parsed = JSON.parse(row.value);
    return isPlainObject(parsed) ? mergeRoomFeeCatalog(parsed as RoomFeeOverrides) : mergeRoomFeeCatalog(null);
  } catch {
    return mergeRoomFeeCatalog(null);
  }
}

/** Validate a room fee update payload and return normalized overrides containing only entries differing from defaults. */
export function validateRoomFeeUpdate(rooms: unknown): RoomFeeOverrides {
  if (!isPlainObject(rooms)) {
    throw new RoomFeeValidationError('รูปแบบข้อมูลอัตราค่าห้องไม่ถูกต้อง');
  }

  const overrides: RoomFeeOverrides = {};
  for (const [roomId, entry] of Object.entries(rooms)) {
    if (!Object.hasOwn(ROOM_FEE_CATALOG, roomId)) {
      throw new RoomFeeValidationError(`ไม่พบรหัสห้องประชุม: ${roomId}`);
    }
    const roomName = ROOM_CATALOG[roomId as RoomId]?.name ?? roomId;
    if (!isPlainObject(entry)) {
      throw new RoomFeeValidationError(`ข้อมูลอัตราค่าห้องของ ${roomName} ไม่ถูกต้อง`);
    }

    const roomDiff: Partial<Record<EditableRoomFeeType, RoomFeeOverrideValue>> = {};
    for (const [typeKey, entryVal] of Object.entries(entry)) {
      if (typeKey !== 'seminar' && typeKey !== 'wedding') {
        throw new RoomFeeValidationError(`ไม่สามารถแก้ไขราคาสำหรับประเภทงาน: ${typeKey}`);
      }
      if (typeKey === 'wedding' && !isMeetingTypeAllowedForRoom(roomId, 'wedding')) {
        continue;
      }
      const base = ROOM_FEE_CATALOG[roomId][typeKey];
      const rangeMsg = `ต้องเป็นจำนวนเต็ม 0 – ${MAX_ROOM_FEE.toLocaleString('en-US')} บาท`;
      if (typeof entryVal === 'number') {
        if (!isValidFee(entryVal)) {
          throw new RoomFeeValidationError(`ค่าห้อง "${roomName} (${base.categoryLabel})" ${rangeMsg}`);
        }
        if (entryVal !== base.dailyRate) {
          roomDiff[typeKey] = entryVal;
        }
      } else if (isPlainObject(entryVal)) {
        if (!isValidFee(entryVal.dailyRate)) {
          throw new RoomFeeValidationError(`ค่าห้องเต็มวัน "${roomName} (${base.categoryLabel})" ${rangeMsg}`);
        }
        const halfDayRate =
          entryVal.halfDayRate === undefined ? calculateHalfDayRate(entryVal.dailyRate) : entryVal.halfDayRate;
        if (!isValidFee(halfDayRate)) {
          throw new RoomFeeValidationError(`ค่าห้องครึ่งวัน "${roomName} (${base.categoryLabel})" ${rangeMsg}`);
        }
        if (!isValidFee(entryVal.deposit)) {
          throw new RoomFeeValidationError(`เงินมัดจำ "${roomName} (${base.categoryLabel})" ${rangeMsg}`);
        }
        if (
          entryVal.dailyRate !== base.dailyRate ||
          halfDayRate !== base.halfDayRate ||
          entryVal.deposit !== base.deposit
        ) {
          roomDiff[typeKey] = { dailyRate: entryVal.dailyRate, halfDayRate, deposit: entryVal.deposit };
        }
      } else {
        throw new RoomFeeValidationError(`ข้อมูลอัตราค่าห้อง "${roomName} (${base.categoryLabel})" ไม่ถูกต้อง`);
      }
    }

    if (roomDiff.seminar !== undefined || roomDiff.wedding !== undefined) {
      overrides[roomId] = roomDiff;
    }
  }

  return overrides;
}

/** Validate and persist room fee overrides into system_settings. */
export async function saveRoomFeeOverrides(
  db: D1Database,
  rooms: unknown
): Promise<Record<string, Record<MeetingType, RoomFeeInfo>>> {
  const overrides = validateRoomFeeUpdate(rooms);
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(ROOM_FEE_SETTINGS_KEY, JSON.stringify(overrides), now)
    .run();
  return mergeRoomFeeCatalog(overrides);
}

/** Remove stored room fee overrides and return default catalog. */
export async function resetRoomFeeOverrides(
  db: D1Database
): Promise<Record<string, Record<MeetingType, RoomFeeInfo>>> {
  await db
    .prepare('DELETE FROM system_settings WHERE key = ?')
    .bind(ROOM_FEE_SETTINGS_KEY)
    .run();
  return mergeRoomFeeCatalog(null);
}
