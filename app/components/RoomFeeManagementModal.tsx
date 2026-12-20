"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { isMeetingTypeAllowedForRoom, MeetingType, ROOM_FEE_CATALOG, ROOM_LIST, RoomFeeInfo } from "@/lib/types";
import { EditableRoomFeeType, MAX_ROOM_FEE } from "@/lib/room-fees";
import { useAlertDialog } from "./AlertDialog";

interface RoomFeeManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type EditableRoomRates = Record<
  string,
  {
    seminarText: string;
    seminarHalfText: string;
    seminarDepositText: string;
    weddingText: string;
    weddingHalfText: string;
    weddingDepositText: string;
  }
>;
type EditableRoomField = keyof EditableRoomRates[string];

function toEditableMap(
  catalog: Record<string, Record<MeetingType, RoomFeeInfo>>
): EditableRoomRates {
  const map: EditableRoomRates = {};
  for (const room of ROOM_LIST) {
    const rates = catalog[room.id] ?? ROOM_FEE_CATALOG[room.id];
    map[room.id] = {
      seminarText: String(rates.seminar.dailyRate),
      seminarHalfText: String(rates.seminar.halfDayRate),
      seminarDepositText: String(rates.seminar.deposit),
      weddingText: String(rates.wedding.dailyRate),
      weddingHalfText: String(rates.wedding.halfDayRate),
      weddingDepositText: String(rates.wedding.deposit),
    };
  }
  return map;
}

const FEE_TYPES: readonly {
  key: EditableRoomFeeType;
  field: "seminarText" | "weddingText";
  halfField: "seminarHalfText" | "weddingHalfText";
  depositField: "seminarDepositText" | "weddingDepositText";
  label: string;
}[] = [
  { key: "seminar", field: "seminarText", halfField: "seminarHalfText", depositField: "seminarDepositText", label: "อบรมสัมมนาทั่วไป" },
  { key: "wedding", field: "weddingText", halfField: "weddingHalfText", depositField: "weddingDepositText", label: "จัดเลี้ยงและงานแต่งงาน" },
];

export function RoomFeeManagementModal({ isOpen, onClose }: RoomFeeManagementModalProps) {
  const [draft, setDraft] = useState<EditableRoomRates>(() => toEditableMap(ROOM_FEE_CATALOG));
  const [defaults, setDefaults] = useState<Record<string, Record<MeetingType, RoomFeeInfo>>>(ROOM_FEE_CATALOG);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const dialog = useAlertDialog();

  const loadCatalog = async () => {
    setIsLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/room-fees");
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, Record<MeetingType, RoomFeeInfo>>;
        defaults?: Record<string, Record<MeetingType, RoomFeeInfo>>;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถโหลดอัตราค่าห้องประชุมได้");
      }
      if (data.defaults) setDefaults(data.defaults);
      setDraft(toEditableMap(data.catalog));
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadCatalog();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const updateRoomField = (roomId: string, field: EditableRoomField, value: string) => {
    setDraft((prev) => ({
      ...prev,
      [roomId]: { ...prev[roomId], [field]: value },
    }));
  };

  const parseFeeField = (raw: string, label: string): number | null => {
    const trimmed = raw.trim();
    const n = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > MAX_ROOM_FEE) {
      setFeedback({
        type: "error",
        text: `${label} ต้องเป็นจำนวนเต็ม 0 – ${MAX_ROOM_FEE.toLocaleString("en-US")} บาท`,
      });
      return null;
    }
    return n;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const payloadRooms: Record<
      string,
      {
        seminar: { dailyRate: number; halfDayRate: number; deposit: number };
        wedding?: { dailyRate: number; halfDayRate: number; deposit: number };
      }
    > = {};
    for (const room of ROOM_LIST) {
      const entry = draft[room.id];
      const parsed: Partial<Record<EditableRoomFeeType, { dailyRate: number; halfDayRate: number; deposit: number }>> = {};

      for (const ft of FEE_TYPES) {
        if (ft.key === "wedding" && !isMeetingTypeAllowedForRoom(room.id, "wedding")) {
          continue;
        }
        const dailyRate = parseFeeField(entry?.[ft.field] ?? "", `ค่าห้องเต็มวัน "${room.name} (${ft.label})"`);
        if (dailyRate === null) return;
        const halfDayRate = parseFeeField(entry?.[ft.halfField] ?? "", `ค่าห้องครึ่งวัน "${room.name} (${ft.label})"`);
        if (halfDayRate === null) return;
        const deposit = parseFeeField(entry?.[ft.depositField] ?? "", `เงินมัดจำ "${room.name} (${ft.label})"`);
        if (deposit === null) return;
        parsed[ft.key] = { dailyRate, halfDayRate, deposit };
      }

      payloadRooms[room.id] = {
        seminar: parsed.seminar!,
        ...(parsed.wedding ? { wedding: parsed.wedding } : {}),
      };
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/room-fees", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rooms: payloadRooms }),
      });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, Record<MeetingType, RoomFeeInfo>>;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถบันทึกราคาค่าห้องได้");
      }
      setDraft(toEditableMap(data.catalog));
      setFeedback({
        type: "success",
        text: data.message || "บันทึกราคาค่าห้องเรียบร้อยแล้ว (มีผลกับการจองใหม่ทันที)",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึกข้อมูล",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    const ok = await dialog.confirm({
      title: "คืนค่าราคาห้องมาตรฐาน",
      message: "ต้องการคืนค่าราคาค่าห้องทั้งหมดกลับเป็นค่าเริ่มต้นของระบบใช่หรือไม่? (ใบจองเดิมจะไม่ถูกแก้ไข)",
      tone: "danger",
      confirmLabel: "คืนค่าเริ่มต้น",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;

    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/room-fees", { method: "DELETE" });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, Record<MeetingType, RoomFeeInfo>>;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถคืนค่าราคาค่าห้องได้");
      }
      setDraft(toEditableMap(data.catalog));
      setFeedback({
        type: "success",
        text: data.message || "คืนค่าราคาค่าห้องมาตรฐานเรียบร้อยแล้ว",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการคืนค่า",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-fee-modal-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-[#e6e2ea] shadow-[0_25px_60px_rgba(88,44,131,0.28)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#e6e2ea] bg-[#faf7fd] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#582c83] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Building2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="room-fee-modal-title" className="text-base sm:text-lg font-black text-[#1e1e24] truncate">
                ตั้งค่าราคาค่าห้องประชุม
              </h2>
              <p className="text-xs text-[#595963] truncate">
                มีผลกับการจองใหม่ทันที • ไม่เปลี่ยนแปลงยอดเงินของใบจองเดิม
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            disabled={isSaving}
            onClick={onClose}
            className="w-11 h-11 rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 text-[#595963] flex items-center justify-center shrink-0 touch-target cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto flex flex-col">
          <div className="p-5 sm:p-6 space-y-4 flex-1">
            {feedback && (
              <div
                role="alert"
                className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs sm:text-sm font-medium ${
                  feedback.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-800"
                }`}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="p-3.5 rounded-2xl border border-[#e6e2ea] bg-[#faf7fd] text-xs text-[#595963]">
              หน่วยงานภายใน ม.สวนดุสิต ยกเว้นค่าห้องและเงินมัดจำ (0 บาท) • กำหนดค่าห้องเต็มวัน, ครึ่งวัน (≤ 4 ชม.) และเงินมัดจำแยกได้ตามแต่ละห้องและประเภทงาน
            </div>

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-xs text-[#595963]">
                <Loader2 className="w-7 h-7 animate-spin text-[#582c83]" />
                <span>กำลังโหลดอัตราค่าห้องประชุม...</span>
              </div>
            ) : (
              <div className="space-y-3.5">
                {ROOM_LIST.map((room) => {
                  const baseRates = defaults[room.id] ?? ROOM_FEE_CATALOG[room.id];
                  const allowsWedding = isMeetingTypeAllowedForRoom(room.id, "wedding");
                  const entry = draft[room.id] ?? {
                    seminarText: String(baseRates.seminar.dailyRate),
                    seminarHalfText: String(baseRates.seminar.halfDayRate),
                    seminarDepositText: String(baseRates.seminar.deposit),
                    weddingText: String(baseRates.wedding.dailyRate),
                    weddingHalfText: String(baseRates.wedding.halfDayRate),
                    weddingDepositText: String(baseRates.wedding.deposit),
                  };
                  const isRoomModified =
                    Number(entry.seminarText) !== baseRates.seminar.dailyRate ||
                    Number(entry.seminarHalfText) !== baseRates.seminar.halfDayRate ||
                    Number(entry.seminarDepositText) !== baseRates.seminar.deposit ||
                    (allowsWedding &&
                      (Number(entry.weddingText) !== baseRates.wedding.dailyRate ||
                        Number(entry.weddingHalfText) !== baseRates.wedding.halfDayRate ||
                        Number(entry.weddingDepositText) !== baseRates.wedding.deposit));

                  return (
                    <div
                      key={room.id}
                      className={`p-4 rounded-2xl border transition-colors space-y-3 ${
                        isRoomModified
                          ? "border-[#582c83]/40 bg-[#faf7fd]"
                          : "border-[#e6e2ea] bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-black text-[#1e1e24]">{room.name}</h3>
                          <p className="text-xs text-[#595963]">ความจุสูงสุด {room.capacity} คน</p>
                        </div>
                        {isRoomModified && (
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#f5f0fa] text-[#582c83] border border-[#582c83]/20">
                            แก้ไขแล้ว
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {FEE_TYPES.map((ft) => {
                          if (ft.key === "wedding" && !allowsWedding) {
                            return (
                              <div
                                key={ft.key}
                                className="p-3.5 rounded-xl border border-dashed border-[#e6e2ea] bg-[#f8f8fc] flex flex-col justify-center gap-1 text-xs text-[#71717a]"
                              >
                                <span className="font-bold text-[#52525b]">{ft.label}</span>
                                <span>ห้องนี้ไม่รองรับการจัดเลี้ยงและงานแต่งงาน (เฉพาะชั้น 7 และชั้น 2)</span>
                              </div>
                            );
                          }

                          const baseRate = baseRates[ft.key].dailyRate;
                          const baseHalfRate = baseRates[ft.key].halfDayRate;
                          const baseDeposit = baseRates[ft.key].deposit;

                          return (
                            <div key={ft.key} className="space-y-2.5 p-3 rounded-xl border border-[#e6e2ea] bg-[#fcfbfd]">
                              <div className="text-xs font-extrabold text-[#582c83] pb-1 border-b border-[#e6e2ea]">
                                {ft.label}
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label
                                    htmlFor={`room-fee-${room.id}-${ft.key}`}
                                    className="block text-xs font-bold text-[#1e1e24]"
                                  >
                                    เต็มวัน (บาท/วัน)
                                  </label>
                                  <span className="text-[11px] text-[#71717a]">
                                    มาตรฐาน {baseRate.toLocaleString()} บ.
                                  </span>
                                </div>
                                <input
                                  id={`room-fee-${room.id}-${ft.key}`}
                                  type="number"
                                  min={0}
                                  max={MAX_ROOM_FEE}
                                  step={1}
                                  inputMode="numeric"
                                  value={entry[ft.field]}
                                  disabled={isSaving}
                                  onChange={(e) =>
                                    updateRoomField(room.id, ft.field, e.target.value.replace(/[^\d]/g, ""))
                                  }
                                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#582c83] touch-target"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label
                                    htmlFor={`room-fee-${room.id}-${ft.key}-half`}
                                    className="block text-xs font-bold text-[#582c83]"
                                  >
                                    ครึ่งวัน ≤ 4 ชม. (บาท/ครั้ง)
                                  </label>
                                  <span className="text-[11px] text-[#71717a]">
                                    มาตรฐาน {baseHalfRate.toLocaleString()} บ.
                                  </span>
                                </div>
                                <input
                                  id={`room-fee-${room.id}-${ft.key}-half`}
                                  type="number"
                                  min={0}
                                  max={MAX_ROOM_FEE}
                                  step={1}
                                  inputMode="numeric"
                                  value={entry[ft.halfField]}
                                  disabled={isSaving}
                                  onChange={(e) =>
                                    updateRoomField(room.id, ft.halfField, e.target.value.replace(/[^\d]/g, ""))
                                  }
                                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#582c83] text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#582c83] touch-target"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label
                                    htmlFor={`room-fee-${room.id}-${ft.key}-deposit`}
                                    className="block text-xs font-semibold text-amber-900"
                                  >
                                    เงินมัดจำ (บาท)
                                  </label>
                                  <span className="text-[11px] text-[#71717a]">
                                    มาตรฐาน {baseDeposit.toLocaleString()} บ.
                                  </span>
                                </div>
                                <input
                                  id={`room-fee-${room.id}-${ft.key}-deposit`}
                                  type="number"
                                  min={0}
                                  max={MAX_ROOM_FEE}
                                  step={1}
                                  inputMode="numeric"
                                  value={entry[ft.depositField]}
                                  disabled={isSaving}
                                  onChange={(e) =>
                                    updateRoomField(room.id, ft.depositField, e.target.value.replace(/[^\d]/g, ""))
                                  }
                                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-amber-900 text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#582c83] touch-target"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 py-4 border-t border-[#e6e2ea] bg-[#faf7fd] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              disabled={isLoading || isSaving}
              onClick={handleResetDefaults}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold touch-target disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>คืนค่าราคามาตรฐาน</span>
            </button>

            <div className="flex items-center gap-2.5 justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 text-[#1e1e24] text-xs font-bold touch-target disabled:opacity-50 cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="submit"
                disabled={isLoading || isSaving}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-[#582c83] to-[#48236b] hover:from-violet-700 hover:to-[#381a54] text-white text-xs font-bold touch-target shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>กำลังบันทึก...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>บันทึกการเปลี่ยนแปลง</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
      {dialog.element}
    </div>
  );
}
