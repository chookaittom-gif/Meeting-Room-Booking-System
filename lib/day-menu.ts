// Client-safe helpers for multi-day bookings where each day can have its own food menu.
// (No server imports: also used by the admin dashboard.)

/** Food of one booked day in a multi-day group (each day is its own booking row). */
export interface DayMenu {
  day_index: number;
  total_price_thb: number;
  items: { item_code: string; item_name: string; quantity: number; subtotal: number }[];
}

/** True when the per-day menus are not all identical (same codes and quantities every day). */
export function menusDiffer(menus: DayMenu[] | undefined | null): boolean {
  if (!menus || menus.length < 2) return false;
  const sig = (m: DayMenu) =>
    JSON.stringify(
      [...m.items]
        .map((i) => [i.item_code, i.quantity])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    );
  const first = sig(menus[0]);
  return menus.some((m) => sig(m) !== first);
}

/** Group food total: sum of every day's own total when loaded, else day-1 total × days (legacy shape). */
export function groupFoodTotal(b: { total_price_thb: number; days_total?: number; group_food_total_thb?: number }): number {
  if (typeof b.group_food_total_thb === "number") return b.group_food_total_thb;
  return (b.total_price_thb || 0) * (b.days_total && b.days_total > 1 ? b.days_total : 1);
}
