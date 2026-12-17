import { isValidMeetingUrl } from "./types";

export const EMAIL_NOTIFY_ENABLED_KEY = "email_notify_enabled";
export const PAYMENT_BANK_INFO_KEY = "payment_bank_info";

export const GAS_ALLOWED_IMAGE_MIMES = new Set(["image/webp", "image/jpeg", "image/png"]);
export const MAX_UPLOAD_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export interface PaymentBankInfo {
  bank_name: string;
  account_name: string;
  account_number: string;
  note: string;
  qr_code_url: string;
  qr_code_file_id: string;
}

export const DEFAULT_PAYMENT_BANK_INFO: PaymentBankInfo = {
  bank_name: "",
  account_name: "",
  account_number: "",
  note: "",
  qr_code_url: "",
  qr_code_file_id: "",
};

export const DEFAULT_RESEND_FROM = "ระบบจองห้องประชุม <onboarding@resend.dev>";

async function readSecret(
  name: "GAS_BRIDGE_URL" | "GAS_BRIDGE_SECRET" | "RESEND_API_KEY" | "RESEND_FROM"
): Promise<string | undefined> {
  let value = process.env[name];
  if (!value) {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const { env } = await getCloudflareContext();
      value = (env as Record<string, string | undefined>)?.[name];
    } catch {
      // local dev or vitest
    }
  }
  return value?.trim() || undefined;
}

export async function getResendConfig(): Promise<{ apiKey: string; from: string } | null> {
  const [apiKey, from] = await Promise.all([
    readSecret("RESEND_API_KEY"),
    readSecret("RESEND_FROM"),
  ]);
  if (!apiKey) return null;
  return { apiKey, from: from || DEFAULT_RESEND_FROM };
}

export async function getActiveEmailProvider(): Promise<"resend" | "gas" | null> {
  if (await getResendConfig()) return "resend";
  if (await getGasBridgeConfig()) return "gas";
  return null;
}

export async function getGasBridgeConfig(): Promise<{ url: string; secret: string } | null> {
  const [url, secret] = await Promise.all([
    readSecret("GAS_BRIDGE_URL"),
    readSecret("GAS_BRIDGE_SECRET"),
  ]);
  if (!url || !secret || !isValidMeetingUrl(url)) return null;
  return { url, secret };
}

async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT value FROM system_settings WHERE key = ?")
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(key, value, Math.floor(Date.now() / 1000))
    .run();
}

export async function getEmailAndPaymentSettings(db: D1Database): Promise<{
  email_notify_enabled: boolean;
  bank_info: PaymentBankInfo;
}> {
  const [enabledRaw, bankRaw] = await Promise.all([
    getSetting(db, EMAIL_NOTIFY_ENABLED_KEY),
    getSetting(db, PAYMENT_BANK_INFO_KEY),
  ]);

  const email_notify_enabled = enabledRaw === null ? true : enabledRaw === "1" || enabledRaw === "true";
  let bank_info = { ...DEFAULT_PAYMENT_BANK_INFO };
  if (bankRaw) {
    try {
      const parsed = JSON.parse(bankRaw);
      if (parsed && typeof parsed === "object") {
        bank_info = {
          bank_name: typeof parsed.bank_name === "string" ? parsed.bank_name : "",
          account_name: typeof parsed.account_name === "string" ? parsed.account_name : "",
          account_number: typeof parsed.account_number === "string" ? parsed.account_number : "",
          note: typeof parsed.note === "string" ? parsed.note : "",
          qr_code_url:
            typeof parsed.qr_code_url === "string" && isValidMeetingUrl(parsed.qr_code_url.trim())
              ? parsed.qr_code_url.trim()
              : "",
          qr_code_file_id: typeof parsed.qr_code_file_id === "string" ? parsed.qr_code_file_id : "",
        };
      }
    } catch {
      // keep defaults
    }
  }
  return { email_notify_enabled, bank_info };
}

export async function saveEmailAndPaymentSettings(
  db: D1Database,
  patch: { email_notify_enabled?: boolean; bank_info?: Partial<PaymentBankInfo> }
): Promise<{ email_notify_enabled: boolean; bank_info: PaymentBankInfo }> {
  const current = await getEmailAndPaymentSettings(db);
  if (typeof patch.email_notify_enabled === "boolean") {
    await setSetting(db, EMAIL_NOTIFY_ENABLED_KEY, patch.email_notify_enabled ? "1" : "0");
  }
  if (patch.bank_info) {
    const rawQrUrl =
      patch.bank_info.qr_code_url !== undefined
        ? patch.bank_info.qr_code_url.trim().slice(0, 500)
        : current.bank_info.qr_code_url;
    const nextQrUrl = rawQrUrl === "" ? "" : isValidMeetingUrl(rawQrUrl) ? rawQrUrl : current.bank_info.qr_code_url;
    const nextBank: PaymentBankInfo = {
      bank_name: (patch.bank_info.bank_name ?? current.bank_info.bank_name).trim().slice(0, 120),
      account_name: (patch.bank_info.account_name ?? current.bank_info.account_name).trim().slice(0, 160),
      account_number: (patch.bank_info.account_number ?? current.bank_info.account_number).trim().slice(0, 60),
      note: (patch.bank_info.note ?? current.bank_info.note).trim().slice(0, 400),
      qr_code_url: nextQrUrl,
      qr_code_file_id: (patch.bank_info.qr_code_file_id ?? current.bank_info.qr_code_file_id).trim().slice(0, 200),
    };
    await setSetting(db, PAYMENT_BANK_INFO_KEY, JSON.stringify(nextBank));
  }
  return getEmailAndPaymentSettings(db);
}

function estimateBase64Bytes(b64: string): number {
  const cleaned = b64.replace(/\s+/g, "");
  return Math.floor((cleaned.length * 3) / 4);
}

export async function uploadImageViaGasBridge(input: {
  folder: "slips" | "layouts";
  filename: string;
  mimeType: string;
  base64: string;
}): Promise<{ ok: true; fileId: string; fileUrl: string; name: string } | { ok: false; error: string }> {
  if (!GAS_ALLOWED_IMAGE_MIMES.has(input.mimeType)) {
    return { ok: false, error: "รองรับเฉพาะไฟล์ภาพ WebP, JPEG หรือ PNG เท่านั้น" };
  }
  const base64 = input.base64.trim();
  const approxBytes = estimateBase64Bytes(base64);
  if (!base64 || approxBytes <= 0 || approxBytes > MAX_UPLOAD_IMAGE_BYTES) {
    return { ok: false, error: "ขนาดไฟล์ภาพต้องไม่เกิน 2 MB" };
  }

  const cfg = await getGasBridgeConfig();
  if (!cfg) {
    return { ok: false, error: "ยังไม่ได้ตั้งค่าการเชื่อมต่อ Google Drive (GAS_BRIDGE_URL / GAS_BRIDGE_SECRET)" };
  }

  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "follow",
      body: JSON.stringify({
        action: "upload_image",
        secret: cfg.secret,
        folder: input.folder,
        filename: input.filename,
        mimeType: input.mimeType,
        base64,
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok || !data?.ok || !data?.fileId || !data?.fileUrl) {
      return { ok: false, error: data?.error || "อัปโหลดรูปภาพไปยัง Google Drive ไม่สำเร็จ" };
    }
    return {
      ok: true,
      fileId: String(data.fileId),
      fileUrl: String(data.fileUrl),
      name: String(data.name || input.filename),
    };
  } catch (err) {
    console.error("GAS Bridge upload error:", err);
    return { ok: false, error: "ไม่สามารถเชื่อมต่อ Google Drive Bridge ได้" };
  }
}

export async function sendEmailViaGasBridge(input: {
  to: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}): Promise<{ ok: true } | { ok: false; error: string; skipped?: boolean }> {
  const resendCfg = await getResendConfig();
  if (resendCfg) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendCfg.apiKey}`,
        },
        body: JSON.stringify({
          from: resendCfg.from,
          to: [input.to],
          subject: input.subject,
          html: input.htmlBody,
          text: input.textBody,
        }),
      });
      const data = (await res.json().catch(() => null)) as any;
      if (!res.ok || !data?.id) {
        return { ok: false, error: data?.message || "ส่งอีเมลผ่าน Resend ไม่สำเร็จ" };
      }
      return { ok: true };
    } catch (err) {
      console.error("Resend send_email error:", err);
      return { ok: false, error: "ไม่สามารถเชื่อมต่อ Resend API ได้" };
    }
  }

  const cfg = await getGasBridgeConfig();
  if (!cfg) {
    return { ok: false, skipped: true, error: "ยังไม่ได้ตั้งค่าบริการส่งอีเมล (RESEND_API_KEY หรือ GAS_BRIDGE_URL)" };
  }
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "follow",
      body: JSON.stringify({
        action: "send_email",
        secret: cfg.secret,
        to: input.to,
        subject: input.subject,
        htmlBody: input.htmlBody,
        textBody: input.textBody,
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || "ส่งอีเมลไม่สำเร็จ" };
    }
    return { ok: true };
  } catch (err) {
    console.error("GAS Bridge send_email error:", err);
    return { ok: false, error: "ไม่สามารถเชื่อมต่อบริการส่งอีเมลได้" };
  }
}
