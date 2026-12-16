"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coffee,
  Loader2,
  RotateCcw,
  Save,
  Utensils,
  X,
} from "lucide-react";
import {
  FOOD_CATALOG,
  FoodItemCatalog,
  LUNCH_ITEM_CODES,
  SNACK_DRINK_CODES,
  SNACK_SET_CODES,
} from "@/lib/types";
import { useAlertDialog } from "./AlertDialog";

interface FoodPriceManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface EditableFoodEntry {
  name: string;
  priceText: string;
}

const SNACK_ALL_CODES = [...SNACK_SET_CODES, ...SNACK_DRINK_CODES] as const;
const MAX_FOOD_PRICE = 100_000;
const MAX_FOOD_NAME_LENGTH = 160;

function toEditableMap(catalog: Record<string, FoodItemCatalog>): Record<string, EditableFoodEntry> {
  const map: Record<string, EditableFoodEntry> = {};
  for (const code of Object.keys(FOOD_CATALOG)) {
    const item = catalog[code] ?? FOOD_CATALOG[code];
    map[code] = {
      name: item.name,
      priceText: String(item.unitPrice),
    };
  }
  return map;
}

export function FoodPriceManagementModal({ isOpen, onClose }: FoodPriceManagementModalProps) {
  const [draft, setDraft] = useState<Record<string, EditableFoodEntry>>(() => toEditableMap(FOOD_CATALOG));
  const [defaults, setDefaults] = useState<Record<string, FoodItemCatalog>>(FOOD_CATALOG);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const dialog = useAlertDialog();

  const loadCatalog = async () => {
    setIsLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/food-catalog");
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, FoodItemCatalog>;
        defaults?: Record<string, FoodItemCatalog>;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถโหลดรายการราคาอาหารได้");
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

  const updateItem = (code: string, patch: Partial<EditableFoodEntry>) => {
    setDraft((prev) => ({
      ...prev,
      [code]: { ...prev[code], ...patch },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const payloadItems: Record<string, { name: string; unitPrice: number }> = {};
    for (const code of Object.keys(FOOD_CATALOG)) {
      const entry = draft[code];
      const name = (entry?.name ?? "").trim();
      const base = defaults[code] ?? FOOD_CATALOG[code];
      if (!name || name.length > MAX_FOOD_NAME_LENGTH) {
        setFeedback({
          type: "error",
          text: `กรุณาระบุชื่อเมนูของ "${base.name}" (ไม่เกิน ${MAX_FOOD_NAME_LENGTH} ตัวอักษร)`,
        });
        return;
      }

      const rawPrice = (entry?.priceText ?? "").trim();
      if (!/^\d+$/.test(rawPrice)) {
        setFeedback({
          type: "error",
          text: `ราคาของ "${name}" ต้องเป็นจำนวนเต็ม 0 – ${MAX_FOOD_PRICE.toLocaleString("en-US")} บาท`,
        });
        return;
      }
      const unitPrice = Number(rawPrice);
      if (!Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > MAX_FOOD_PRICE) {
        setFeedback({
          type: "error",
          text: `ราคาของ "${name}" ต้องอยู่ในช่วง 0 – ${MAX_FOOD_PRICE.toLocaleString("en-US")} บาท`,
        });
        return;
      }
      payloadItems[code] = { name, unitPrice };
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/food-catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: payloadItems }),
      });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, FoodItemCatalog>;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถบันทึกราคาอาหารได้");
      }
      setDraft(toEditableMap(data.catalog));
      setFeedback({
        type: "success",
        text: data.message || "บันทึกราคาอาหารเรียบร้อยแล้ว (มีผลกับการจองใหม่ทันที)",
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
      title: "คืนค่าราคามาตรฐาน",
      message: "ต้องการคืนค่าชื่อเมนูและราคาอาหารทั้งหมดกลับเป็นค่าเริ่มต้นของระบบใช่หรือไม่? (ใบจองเดิมจะไม่ถูกแก้ไข)",
      tone: "danger",
      confirmLabel: "คืนค่าเริ่มต้น",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;

    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/food-catalog", { method: "DELETE" });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        catalog?: Record<string, FoodItemCatalog>;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || "ไม่สามารถคืนค่าราคาอาหารได้");
      }
      setDraft(toEditableMap(data.catalog));
      setFeedback({
        type: "success",
        text: data.message || "คืนค่าราคาอาหารมาตรฐานเรียบร้อยแล้ว",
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

  const renderGroup = (title: string, icon: React.ReactNode, codes: readonly string[]) => (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#582c83] pb-1.5 border-b border-[#e6e2ea]">
        {icon}
        <span>{title}</span>
      </div>
      <div className="space-y-2.5">
        {codes.map((code) => {
          const base = defaults[code] ?? FOOD_CATALOG[code];
          const entry = draft[code] ?? { name: base.name, priceText: String(base.unitPrice) };
          const isModified =
            entry.name.trim() !== base.name || Number(entry.priceText) !== base.unitPrice;

          return (
            <div
              key={code}
              className={`p-3.5 rounded-2xl border transition-colors ${
                isModified
                  ? "border-[#582c83]/40 bg-[#faf7fd]"
                  : "border-[#e6e2ea] bg-white"
              }`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start sm:items-end">
                <div className="sm:col-span-8 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`food-name-${code}`}
                      className="text-xs font-bold text-[#595963]"
                    >
                      ชื่อเมนู ({code})
                    </label>
                    {isModified && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f5f0fa] text-[#582c83] border border-[#582c83]/20">
                        แก้ไขแล้ว
                      </span>
                    )}
                  </div>
                  <input
                    id={`food-name-${code}`}
                    type="text"
                    maxLength={MAX_FOOD_NAME_LENGTH}
                    value={entry.name}
                    disabled={isSaving}
                    onChange={(e) => updateItem(code, { name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#582c83] touch-target"
                  />
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <label
                    htmlFor={`food-price-${code}`}
                    className="text-xs font-bold text-[#595963] block"
                  >
                    ราคา (บาท / {base.unit})
                  </label>
                  <input
                    id={`food-price-${code}`}
                    type="number"
                    min={0}
                    max={MAX_FOOD_PRICE}
                    step={1}
                    inputMode="numeric"
                    value={entry.priceText}
                    disabled={isSaving}
                    onChange={(e) =>
                      updateItem(code, { priceText: e.target.value.replace(/[^\d]/g, "") })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white text-[#1e1e24] text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#582c83] touch-target"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#71717a] mt-1.5">
                ค่ามาตรฐาน: {base.name} — {base.unitPrice.toLocaleString()} บาท / {base.unit}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="food-price-modal-title"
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
              <Utensils className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="food-price-modal-title" className="text-base sm:text-lg font-black text-[#1e1e24] truncate">
                ตั้งค่าราคาและรายการอาหาร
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
          <div className="p-5 sm:p-6 space-y-6 flex-1">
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

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-xs text-[#595963]">
                <Loader2 className="w-7 h-7 animate-spin text-[#582c83]" />
                <span>กำลังโหลดรายการอาหาร...</span>
              </div>
            ) : (
              <>
                {renderGroup(
                  "อาหารกลางวัน (6 รายการ)",
                  <Utensils className="w-4 h-4 shrink-0" aria-hidden="true" />,
                  LUNCH_ITEM_CODES
                )}
                {renderGroup(
                  "อาหารว่างและเครื่องดื่ม (6 รายการ)",
                  <Coffee className="w-4 h-4 shrink-0" aria-hidden="true" />,
                  SNACK_ALL_CODES
                )}
              </>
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
