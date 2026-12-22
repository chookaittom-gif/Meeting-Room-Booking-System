import { expect, test } from "@playwright/test";

// Local-only E2E admin (seeded into wrangler local D1 by tests/e2e/seed.sql).
// These credentials are never valid in production.
const E2E_USER = "e2e-admin";
const E2E_PASS = "E2eTest#2026";

// Tomorrow 09:00-12:00 Bangkok time (= 02:00-05:00 UTC), same contract as tests/phase2.
function bookingPayload() {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  tomorrow.setUTCHours(2, 0, 0, 0);
  const startsAt = Math.floor(tomorrow.getTime() / 1000);
  return {
    request_key: crypto.randomUUID(),
    room_id: "floor2",
    activity_name: "E2E Smoke Test อบรมพัฒนาทักษะดิจิทัล",
    coordinator_name: "ผู้ประสานงานทดสอบ E2E",
    organization_name: "หน่วยงานทดสอบ E2E",
    accept_terms: true,
    coordinator_phone: "0891234567",
    coordinator_email: "e2e@example.com",
    coordinator_line_id: "e2e_test_line",
    meeting_type: "seminar",
    attendees_count: 60,
    staff_count: 5,
    table_layout: "classroom",
    vvip_seats: 2,
    vip_seats: 5,
    starts_at: startsAt,
    ends_at: startsAt + 3 * 3600,
    items: [{ item_code: "lunch_set", quantity: 60 }],
  };
}

test("home: page loads with calendar rooms", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "แดชบอร์ดแนะนำห้องประชุม" })).toBeVisible();
});

test("book: form page renders", async ({ page }) => {
  const res = await page.goto("/book");
  expect(res?.status()).toBe(200);
  await expect(page.locator("form, main").first()).toBeVisible();
});

test("book: create booking via API succeeds with code", async ({ request }) => {
  const res = await request.post("/api/bookings", { data: bookingPayload() });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as any;
  expect(body.success).toBe(true);
  expect(body.booking.booking_code).toMatch(/^BK-\d{6}-[A-Z0-9]{4}$/);
  expect(body.booking.status).toBe("pending");
});

test("book: create booking without project_name is accepted (field optional)", async ({ request }) => {
  // Floor7 13:00-15:00 BKK — non-overlapping with the other smoke bookings.
  const base = bookingPayload();
  const withoutProject = {
    ...base,
    room_id: "floor7",
    starts_at: base.starts_at + 4 * 3600,
    ends_at: base.starts_at + 6 * 3600,
  };
  const res = await request.post("/api/bookings", { data: withoutProject });
  expect(res.status()).toBe(200);
  expect(((await res.json()) as any).success).toBe(true);
});

test("book: invalid payload rejected without creating data", async ({ request }) => {
  const res = await request.post("/api/bookings", { data: { invalid: true } });
  expect([400, 422]).toContain(res.status());
});

test("status lookup: finds the created booking by code + phone last 4", async ({ request }) => {
  // floor7 — non-overlapping with the floor2 booking created by the earlier test
  const create = await request.post("/api/bookings", { data: { ...bookingPayload(), room_id: "floor7" } });
  expect(create.status()).toBe(200);
  const { booking } = (await create.json()) as any;
  const res = await request.post("/api/bookings/status-lookup", {
    data: { code: booking.booking_code, phone_last4: "4567" },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as any;
  expect(body.success).toBe(true);
  expect(body.booking.booking_code).toBe(booking.booking_code);
});

test("status lookup: well-formed wrong code + phone returns 404", async ({ request }) => {
  const res = await request.post("/api/bookings/status-lookup", {
    data: { code: "BK-209901-ZZZZ", phone_last4: "9999" },
  });
  expect(res.status()).toBe(404);
});

test("status: ?code= prefills code and shows booking after phone last 4", async ({ page, request }) => {
  const base = bookingPayload();
  const create = await request.post("/api/bookings", {
    data: {
      ...base,
      room_id: "floor2",
      starts_at: base.starts_at + 86400,
      ends_at: base.starts_at + 86400 + 3 * 3600,
    },
  });
  expect(create.status()).toBe(200);
  const { booking } = (await create.json()) as any;

  await page.goto(`/status?code=${encodeURIComponent(booking.booking_code)}`);
  await expect(page.locator("#status-code")).toHaveValue(booking.booking_code);

  await page.fill("#status-last4", "4567");
  await page.click('button[type="submit"]');
  await expect(page.getByText(booking.booking_code).first()).toBeVisible();
  await expect(page.getByText("E2E Smoke Test").first()).toBeVisible();
});

test("admin: approving paid booking warns when bank account is missing", async ({ page }) => {
  await page.goto("/admin/login");
  await page.fill('input[autocomplete="username"]', E2E_USER);
  await page.fill('input[autocomplete="current-password"]', E2E_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/admin", { timeout: 15_000 });

  const clearBank = await page.request.patch("/api/admin/email-settings", {
    data: {
      email_notify_enabled: true,
      bank_info: { bank_name: "", account_name: "", account_number: "", note: "" },
    },
  });
  expect(clearBank.status()).toBe(200);

  await page.getByRole("button", { name: /รายการคำขอ/ }).click();
  // Actions live in the calendar popup; the list only links to it
  await page.getByRole("button", { name: /รอการอนุมัติ/ }).first().click();
  await page.getByRole("link", { name: "จัดการในปฏิทิน" }).first().click();
  const approveBtn = page.getByRole("button", { name: "อนุมัติ", exact: true }).first();
  await expect(approveBtn).toBeVisible();
  await approveBtn.click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("ยังไม่ได้ตั้งค่าเลขที่บัญชีหรือ QR Code รับโอนเงิน");

  await dialog.getByRole("button", { name: "ยกเลิก" }).click();
  await expect(dialog).toBeHidden();
});

test("admin: login page renders", async ({ page }) => {
  const res = await page.goto("/admin/login");
  expect(res?.status()).toBe(200);
  await expect(page.locator('input[autocomplete="username"]')).toBeVisible();
  await expect(page.locator('input[autocomplete="current-password"]')).toBeVisible();
});

test("admin: wrong password rejected", async ({ page }) => {
  await page.goto("/admin/login");
  await page.fill('input[autocomplete="username"]', E2E_USER);
  await page.fill('input[autocomplete="current-password"]', "definitely-wrong");
  await page.click('button[type="submit"]');
  await expect(page.getByText("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง").first()).toBeVisible();
});

test("admin: e2e-admin logs in and booking list loads", async ({ page }) => {
  await page.goto("/admin/login");
  await page.fill('input[autocomplete="username"]', E2E_USER);
  await page.fill('input[autocomplete="current-password"]', E2E_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/admin", { timeout: 15_000 });
  await page.getByRole("button", { name: /รายการคำขอ/ }).click();
  await expect(page.getByPlaceholder("ค้นหาชื่อกิจกรรม")).toBeVisible();
});

test("stats: dashboard renders", async ({ page }) => {
  const res = await page.goto("/stats");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "สถิติการจองห้องประชุม" })).toBeVisible();
});

test("report: monthly report renders", async ({ page }) => {
  const res = await page.goto("/report");
  expect(res?.status()).toBe(200);
  await expect(page.getByText("รายงานสรุปการใช้บริการห้องประชุม").first()).toBeVisible();
});

test("mobile 375: home and book have no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "แดชบอร์ดแนะนำห้องประชุม" })).toBeVisible();
  const homeOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(homeOverflow).toBeLessThanOrEqual(1);
  await page.goto("/book");
  const bookOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(bookOverflow).toBeLessThanOrEqual(1);
});

test("mobile 320: home has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
