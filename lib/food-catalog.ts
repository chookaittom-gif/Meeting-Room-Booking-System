import { FOOD_CATALOG, FoodItemCatalog } from './types';

export const FOOD_CATALOG_SETTINGS_KEY = 'food_catalog_overrides';
export const MAX_FOOD_PRICE = 100_000;
export const MAX_FOOD_NAME_LENGTH = 160;

export type FoodCatalogOverrides = Record<string, { name?: string; unitPrice?: number }>;

export class FoodCatalogValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FoodCatalogValidationError';
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Merge stored overrides onto the default FOOD_CATALOG safely, ignoring invalid or unknown entries. */
export function mergeFoodCatalog(overrides?: FoodCatalogOverrides | null): Record<string, FoodItemCatalog> {
  const result: Record<string, FoodItemCatalog> = {};
  for (const [code, base] of Object.entries(FOOD_CATALOG)) {
    const patch = overrides && Object.hasOwn(overrides, code) ? overrides[code] : undefined;
    const rawName = typeof patch?.name === 'string' ? patch.name.trim() : '';
    const name = rawName.length > 0 && rawName.length <= MAX_FOOD_NAME_LENGTH ? rawName : base.name;
    const rawPrice = patch?.unitPrice;
    const unitPrice =
      typeof rawPrice === 'number' && Number.isInteger(rawPrice) && rawPrice >= 0 && rawPrice <= MAX_FOOD_PRICE
        ? rawPrice
        : base.unitPrice;
    result[code] = { ...base, name, unitPrice };
  }
  return result;
}

/** Read effective food catalog from system_settings, falling back to FOOD_CATALOG defaults. */
export async function getEffectiveFoodCatalog(
  db: D1Database | null | undefined
): Promise<Record<string, FoodItemCatalog>> {
  if (!db) return mergeFoodCatalog(null);
  try {
    const row = await db
      .prepare('SELECT value FROM system_settings WHERE key = ?')
      .bind(FOOD_CATALOG_SETTINGS_KEY)
      .first<{ value: string }>();
    if (!row?.value) return mergeFoodCatalog(null);
    const parsed = JSON.parse(row.value);
    return isPlainObject(parsed) ? mergeFoodCatalog(parsed as FoodCatalogOverrides) : mergeFoodCatalog(null);
  } catch {
    return mergeFoodCatalog(null);
  }
}

/** Validate an update payload and return normalized overrides containing only entries differing from defaults. */
export function validateFoodCatalogUpdate(items: unknown): FoodCatalogOverrides {
  if (!isPlainObject(items)) {
    throw new FoodCatalogValidationError('รูปแบบข้อมูลรายการอาหารไม่ถูกต้อง');
  }

  const overrides: FoodCatalogOverrides = {};
  for (const [code, entry] of Object.entries(items)) {
    if (!Object.hasOwn(FOOD_CATALOG, code)) {
      throw new FoodCatalogValidationError(`ไม่พบรหัสรายการอาหาร: ${code}`);
    }
    if (!isPlainObject(entry)) {
      throw new FoodCatalogValidationError(`ข้อมูลของ ${FOOD_CATALOG[code].name} ไม่ถูกต้อง`);
    }

    const base = FOOD_CATALOG[code];
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!name || name.length > MAX_FOOD_NAME_LENGTH) {
      throw new FoodCatalogValidationError(
        `กรุณาระบุชื่อเมนูของ "${base.name}" (ไม่เกิน ${MAX_FOOD_NAME_LENGTH} ตัวอักษร)`
      );
    }

    const price = entry.unitPrice;
    if (typeof price !== 'number' || !Number.isInteger(price) || price < 0 || price > MAX_FOOD_PRICE) {
      throw new FoodCatalogValidationError(
        `ราคาของ "${name}" ต้องเป็นจำนวนเต็ม 0 – ${MAX_FOOD_PRICE.toLocaleString('en-US')} บาท`
      );
    }

    const diff: { name?: string; unitPrice?: number } = {};
    if (name !== base.name) diff.name = name;
    if (price !== base.unitPrice) diff.unitPrice = price;
    if (diff.name !== undefined || diff.unitPrice !== undefined) {
      overrides[code] = diff;
    }
  }

  return overrides;
}

/** Validate and persist food catalog overrides into system_settings. */
export async function saveFoodCatalogOverrides(
  db: D1Database,
  items: unknown
): Promise<Record<string, FoodItemCatalog>> {
  const overrides = validateFoodCatalogUpdate(items);
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(FOOD_CATALOG_SETTINGS_KEY, JSON.stringify(overrides), now)
    .run();
  return mergeFoodCatalog(overrides);
}

/** Remove stored food catalog overrides and return default catalog. */
export async function resetFoodCatalogOverrides(db: D1Database): Promise<Record<string, FoodItemCatalog>> {
  await db
    .prepare('DELETE FROM system_settings WHERE key = ?')
    .bind(FOOD_CATALOG_SETTINGS_KEY)
    .run();
  return mergeFoodCatalog(null);
}
