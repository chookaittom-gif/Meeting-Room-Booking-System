import { isValidMeetingUrl, TableLayout } from "./types";

export const TABLE_LAYOUT_IMAGES_KEY = "table_layout_images";
export const VALID_TABLE_LAYOUTS: readonly TableLayout[] = [
  "theater",
  "classroom",
  "cluster",
  "ushape",
  "boardroom",
  "hollow_square",
];

export interface TableLayoutImage {
  file_id: string;
  file_url: string;
  name: string;
  updated_at: number;
}

export type TableLayoutImageMap = Partial<Record<TableLayout, TableLayoutImage>>;

function sanitizeMap(raw: unknown): TableLayoutImageMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: TableLayoutImageMap = {};
  for (const layout of VALID_TABLE_LAYOUTS) {
    if (!Object.hasOwn(raw, layout)) continue;
    const entry = (raw as Record<string, unknown>)[layout];
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.file_id === "string" &&
      e.file_id.trim() &&
      typeof e.file_url === "string" &&
      isValidMeetingUrl(e.file_url.trim()) &&
      typeof e.name === "string" &&
      e.name.trim()
    ) {
      result[layout] = {
        file_id: e.file_id.trim(),
        file_url: e.file_url.trim(),
        name: e.name.trim(),
        updated_at: typeof e.updated_at === "number" ? e.updated_at : 0,
      };
    }
  }
  return result;
}

export async function getTableLayoutImages(
  db: D1Database | null | undefined
): Promise<TableLayoutImageMap> {
  if (!db) return {};
  try {
    const row = await db
      .prepare("SELECT value FROM system_settings WHERE key = ?")
      .bind(TABLE_LAYOUT_IMAGES_KEY)
      .first<{ value: string }>();
    if (!row?.value) return {};
    return sanitizeMap(JSON.parse(row.value));
  } catch {
    return {};
  }
}

async function persistMap(db: D1Database, map: TableLayoutImageMap): Promise<TableLayoutImageMap> {
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(TABLE_LAYOUT_IMAGES_KEY, JSON.stringify(map), now)
    .run();
  return map;
}

export async function setTableLayoutImage(
  db: D1Database,
  layout: TableLayout,
  image: Omit<TableLayoutImage, "updated_at">
): Promise<TableLayoutImageMap> {
  const current = await getTableLayoutImages(db);
  current[layout] = {
    ...image,
    updated_at: Math.floor(Date.now() / 1000),
  };
  return persistMap(db, current);
}

export async function deleteTableLayoutImage(
  db: D1Database,
  layout: TableLayout
): Promise<TableLayoutImageMap> {
  const current = await getTableLayoutImages(db);
  delete current[layout];
  return persistMap(db, current);
}
