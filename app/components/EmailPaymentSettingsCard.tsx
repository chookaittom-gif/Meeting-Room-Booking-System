"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Mail, QrCode, Save, Send, Settings2, Trash2, Upload } from "lucide-react";
import { compressImageForUpload, formatFileSize } from "@/lib/image-compress";

interface EmailSettingsState {
  configured: boolean;
  provider?: "resend" | "gas" | null;
  drive_configured?: boolean;
  email_notify_enabled: boolean;
  bank_info: {
    bank_name: string;
    account_name: string;
    account_number: string;
    note: string;
    qr_code_url: string;
    qr_code_file_id: string;
  };
}

const inputCls =
  "w-full min-h-[44px] px-3.5 rounded-xl border border-[#e4e2ea] bg-white text-sm text-[#18181b] focus:outline-none focus:ring-2 focus:ring-[#582c83] disabled:opacity-50";
const btnCls =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e4e2ea] bg-white hover:bg-[#f8f8fc] text-xs font-bold text-[#18181b] touch-target disabled:opacity-40 transition-colors shadow-2xs cursor-pointer";

export function EmailPaymentSettingsCard() {
  const [st, setSt] = useState<EmailSettingsState | null>(null);
  const [open, setOpen] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [busy, setBusy] = useState<"" | "toggle" | "save" | "test" | "sample" | "qr_upload" | "qr_delete">("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const res = await fetch("/api/admin/email-settings");
      const data = (await res.json()) as EmailSettingsState & { success?: boolean };
      if (res.ok && data.success) setSt(data);
    } catch {
      // hidden until loaded
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (!st) return null;

  const badge = !st.configured
    ? { text: "ยังไม่ตั้งค่าอีเมล", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" }
    : st.email_notify_enabled
      ? {
          text: st.provider === "resend" ? "เปิดใช้งาน (Resend)" : "เปิดใช้งาน (GAS)",
          cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
          dot: "bg-emerald-500",
        }
      : { text: "ปิดใช้งาน", cls: "bg-gray-100 text-gray-600 border-gray-200", dot: "bg-gray-400" };

  const toggleEmail = async () => {
    setBusy("toggle");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/email-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email_notify_enabled: !st.email_notify_enabled }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      setSt((prev) => (prev ? { ...prev, email_notify_enabled: data.email_notify_enabled } : prev));
      setFeedback({ ok: true, text: data.email_notify_enabled ? "เปิดส่งอีเมลอัตโนมัติแล้ว" : "ปิดส่งอีเมลอัตโนมัติแล้ว" });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "เกิดข้อผิดพลาด" });
    } finally {
      setBusy("");
    }
  };

  const saveBankInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("save");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/email-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bank_info: st.bank_info }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(data.error || "บันทึกข้อมูลบัญชีไม่สำเร็จ");
      setSt((prev) => (prev ? { ...prev, bank_info: data.bank_info } : prev));
      setFeedback({ ok: true, text: data.message || "บันทึกข้อมูลบัญชีโอนเงินเรียบร้อยแล้ว" });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "เกิดข้อผิดพลาด" });
    } finally {
      setBusy("");
    }
  };

  const sendTest = async (sample = false) => {
    setBusy(sample ? "sample" : "test");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/email-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testEmail.trim(), sample }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok || !data.success) throw new Error(data.error || "ส่งอีเมลทดสอบไม่สำเร็จ");
      setFeedback({ ok: true, text: data.message });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "เกิดข้อผิดพลาด" });
    } finally {
      setBusy("");
    }
  };

  const uploadQrCode = async (file: File) => {
    setBusy("qr_upload");
    setFeedback(null);
    try {
      const compressed = await compressImageForUpload(file, {
        maxDimension: 1200,
        quality: 0.92,
        baseName: "payment_qr",
      });
      const res = await fetch("/api/admin/email-settings/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: compressed.fileName,
          mimeType: compressed.mimeType,
          base64: compressed.base64,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        bank_info?: EmailSettingsState["bank_info"];
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.bank_info) {
        throw new Error(data.error || "อัปโหลด QR Code ไม่สำเร็จ");
      }
      setSt((prev) => (prev ? { ...prev, bank_info: data.bank_info! } : prev));
      setFeedback({
        ok: true,
        text: `${data.message || "อัปโหลด QR Code เรียบร้อยแล้ว"} (${formatFileSize(compressed.originalSize)} → ${formatFileSize(compressed.compressedSize)})`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการอัปโหลด QR Code" });
    } finally {
      setBusy("");
      if (qrInputRef.current) qrInputRef.current.value = "";
    }
  };

  const deleteQrCode = async () => {
    setBusy("qr_delete");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/email-settings/qr", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        bank_info?: EmailSettingsState["bank_info"];
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.bank_info) {
        throw new Error(data.error || "ลบ QR Code ไม่สำเร็จ");
      }
      setSt((prev) => (prev ? { ...prev, bank_info: data.bank_info! } : prev));
      setFeedback({ ok: true, text: data.message || "ลบ QR Code เรียบร้อยแล้ว" });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการลบ QR Code" });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="card p-4 sm:p-5 bg-white border border-[#e4e2ea] space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              st.configured && st.email_notify_enabled
                ? "bg-[#f5f0fa] text-[#582c83] border-[#582c83]/20"
                : "bg-gray-100 text-gray-500 border-gray-200"
            }`}
          >
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-sm text-[#18181b]">
                อีเมลอัตโนมัติ (Resend / GAS Bridge) & บัญชีรับโอนเงิน
              </h3>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.cls}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                {badge.text}
              </span>
            </div>
            <p className="text-xs text-[#52525b] mt-0.5 break-words">
              ส่งอีเมลยืนยันคำขอ (รอบ 1) และแจ้งอนุมัติพร้อมลิงก์แนบสลิป/ใบเสร็จ (รอบ 2)
              {st.bank_info.account_number ? ` · บัญชี ${st.bank_info.bank_name} ${st.bank_info.account_number}` : ""}
              {st.bank_info.qr_code_url ? " · มี QR Code" : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end md:self-auto flex-wrap">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={btnCls}>
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            ตั้งค่าบัญชี & ทดสอบ
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={st.email_notify_enabled}
            onClick={toggleEmail}
            disabled={busy === "toggle"}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#582c83] before:absolute before:-inset-2.5 before:rounded-full before:content-[''] ${
              st.email_notify_enabled ? "bg-[#059669]" : "bg-gray-300"
            }`}
          >
            <span className="sr-only">เปิดปิดการส่งอีเมลอัตโนมัติ</span>
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition duration-200 ${
                st.email_notify_enabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`p-3 rounded-xl border text-xs font-medium ${
            feedback.ok ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {open && (
        <div className="pt-3 border-t border-[#e4e2ea] space-y-4">
          <form onSubmit={saveBankInfo} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="bank-name" className="text-xs font-bold text-[#52525b]">ชื่อธนาคาร</label>
              <input
                id="bank-name"
                type="text"
                placeholder="เช่น ธนาคารกรุงไทย"
                value={st.bank_info.bank_name}
                onChange={(e) => setSt({ ...st, bank_info: { ...st.bank_info, bank_name: e.target.value } })}
                className={inputCls}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bank-acc-name" className="text-xs font-bold text-[#52525b]">ชื่อบัญชี</label>
              <input
                id="bank-acc-name"
                type="text"
                placeholder="เช่น มหาวิทยาลัยสวนดุสิต"
                value={st.bank_info.account_name}
                onChange={(e) => setSt({ ...st, bank_info: { ...st.bank_info, account_name: e.target.value } })}
                className={inputCls}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="bank-acc-no" className="text-xs font-bold text-[#52525b]">เลขที่บัญชี</label>
              <input
                id="bank-acc-no"
                type="text"
                placeholder="xxx-x-xxxxx-x"
                value={st.bank_info.account_number}
                onChange={(e) => setSt({ ...st, bank_info: { ...st.bank_info, account_number: e.target.value } })}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="bank-note" className="text-xs font-bold text-[#52525b]">หมายเหตุการโอนเงิน (แสดงในอีเมล)</label>
              <input
                id="bank-note"
                type="text"
                placeholder="หมายเหตุเพิ่มเติม (ถ้ามี) — ระบบแสดงเงื่อนไขชำระภายใน 3 วันและวันครบกำหนดให้อัตโนมัติ"
                value={st.bank_info.note}
                onChange={(e) => setSt({ ...st, bank_info: { ...st.bank_info, note: e.target.value } })}
                className={inputCls}
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy === "save"}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white text-xs font-bold touch-target disabled:opacity-50 cursor-pointer"
              >
                {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>บันทึกข้อมูลบัญชี</span>
              </button>
            </div>
          </form>

          {/* Payment QR Code Section */}
          <div className="rounded-2xl border border-[#e4e2ea] bg-[#faf8fd] p-4 flex flex-col sm:flex-row items-center sm:items-start gap-4">
            <div className="w-36 h-36 rounded-xl border border-[#e4e2ea] bg-white p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {st.bank_info.qr_code_url ? (
                <a
                  href={st.bank_info.qr_code_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="เปิดดูภาพ QR Code ขนาดเต็ม"
                  className="w-full h-full flex items-center justify-center"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={st.bank_info.qr_code_url}
                    alt="QR Code รับโอนเงิน"
                    className="max-w-full max-h-full object-contain rounded-lg"
                  />
                </a>
              ) : (
                <div className="flex flex-col items-center justify-center text-center gap-1.5 text-[#71717a] px-2">
                  <QrCode className="w-8 h-8 text-[#582c83]/45" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight">ยังไม่มีรูป QR Code</span>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-[#18181b]">
                  QR Code รับโอนเงิน (แสดงในอีเมลอนุมัติและหน้าแนบสลิป)
                </h4>
                <p className="text-xs text-[#52525b] mt-0.5 leading-relaxed">
                  รองรับไฟล์ PNG, JPG หรือ WebP ขนาดไม่เกิน 2 MB (ทางเลือกเสริมสำหรับ PromptPay หรือ QR บัญชีธนาคาร)
                </p>
                {st.drive_configured === false && (
                  <p className="text-xs font-medium text-amber-800 mt-1">
                    ยังไม่ได้เชื่อมต่อ Google Drive Bridge (GAS_BRIDGE_URL / GAS_BRIDGE_SECRET) จึงยังไม่สามารถอัปโหลดรูปได้
                  </p>
                )}
              </div>

              <input
                ref={qrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                aria-label="เลือกไฟล์รูป QR Code รับโอนเงิน"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadQrCode(file);
                }}
              />

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy !== "" || st.drive_configured === false}
                  onClick={() => qrInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-[#582c83]/30 bg-white hover:bg-[#f5f0fa] text-[#582c83] text-xs font-bold touch-target disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {busy === "qr_upload" ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{st.bank_info.qr_code_url ? "เปลี่ยนรูป QR Code" : "อัปโหลด QR Code"}</span>
                </button>

                {st.bank_info.qr_code_url && (
                  <button
                    type="button"
                    disabled={busy !== ""}
                    onClick={deleteQrCode}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold touch-target disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {busy === "qr_delete" ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>ลบ QR Code</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#e4e2ea]">
            <input
              type="email"
              aria-label="อีเมลสำหรับทดสอบส่ง"
              placeholder="กรอกอีเมลเพื่อทดสอบส่ง..."
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => sendTest()}
              disabled={busy !== "" || !testEmail.trim()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#582c83]/30 bg-[#f5f0fa] hover:bg-[#ede5f7] text-[#582c83] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 touch-target disabled:opacity-50 cursor-pointer"
            >
              {busy === "test" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>ทดสอบส่งอีเมล</span>
            </button>
            <button
              type="button"
              onClick={() => sendTest(true)}
              disabled={busy !== "" || !testEmail.trim()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#582c83]/30 bg-white hover:bg-[#f5f0fa] text-[#582c83] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 touch-target disabled:opacity-50 cursor-pointer"
            >
              {busy === "sample" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>ส่งอีเมลตัวอย่าง 4 ฉบับ</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
