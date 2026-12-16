"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { TableLayout } from "@/lib/types";
import { TableLayoutImageMap } from "@/lib/layout-images";
import { compressImageForUpload, formatFileSize } from "@/lib/image-compress";
import { useAlertDialog } from "./AlertDialog";

interface LayoutImagesManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LAYOUT_META: { id: TableLayout; name: string; desc: string }[] = [
  { id: "theater", name: "Theater (โรงละคร)", desc: "แถวเก้าอี้หันหน้าสู่เวที เหมาะกับผู้ฟังจำนวนมาก" },
  { id: "classroom", name: "Classroom (ห้องเรียน)", desc: "โต๊ะพร้อมเก้าอี้ เหมาะกับการอบรมและจดบันทึก" },
  { id: "cluster", name: "Cluster / Banquet (โต๊ะกลม)", desc: "โต๊ะกลุ่ม เหมาะกับการระดมสมองและรับประทานอาหาร" },
  { id: "ushape", name: "U-Shape (ตัวยู)", desc: "จัดโต๊ะเป็นรูปตัวยู เหมาะกับการประชุมสัมมนาเชิงสนทนา" },
  { id: "boardroom", name: "Boardroom (โต๊ะประชุมยาว)", desc: "โต๊ะกลางยาว เหมาะกับการประชุมผู้บริหาร" },
];

export function LayoutImagesManagementModal({ isOpen, onClose }: LayoutImagesManagementModalProps) {
  const [images, setImages] = useState<TableLayoutImageMap>({});
  const [isLoading, setIsLoading] = useState(false);
  const [busyLayout, setBusyLayout] = useState<TableLayout | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const dialog = useAlertDialog();

  const loadImages = async () => {
    setIsLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/layout-images");
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        images?: TableLayoutImageMap;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "ไม่สามารถโหลดภาพผังโต๊ะได้");
      setImages(data.images || {});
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
      loadImages();
      setPreview(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (preview) {
          setPreview(null);
        } else if (!busyLayout) {
          onClose();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, preview, busyLayout, onClose]);

  if (!isOpen) return null;

  const handleUpload = async (layout: TableLayout, file: File) => {
    setFeedback(null);
    setBusyLayout(layout);
    try {
      const compressed = await compressImageForUpload(file, { baseName: `layout_${layout}` });
      const res = await fetch("/api/admin/layout-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layout,
          filename: compressed.fileName,
          mimeType: compressed.mimeType,
          base64: compressed.base64,
        }),
      });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        images?: TableLayoutImageMap;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.images) {
        throw new Error(data.error || "อัปโหลดภาพไม่สำเร็จ");
      }
      setImages(data.images);
      setFeedback({
        type: "success",
        text: `${data.message || "อัปโหลดสำเร็จ"} (${formatFileSize(compressed.originalSize)} → ${formatFileSize(compressed.compressedSize)})`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "อัปโหลดภาพไม่สำเร็จ",
      });
    } finally {
      setBusyLayout(null);
    }
  };

  const handleDelete = async (layout: TableLayout, name: string) => {
    const ok = await dialog.confirm({
      title: "ลบภาพตัวอย่างผังโต๊ะ?",
      message: `ต้องการลบภาพตัวอย่างของผัง "${name}" ออกจากหน้าฟอร์มจองใช่หรือไม่?`,
      tone: "danger",
      confirmLabel: "ลบภาพ",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;

    setFeedback(null);
    setBusyLayout(layout);
    try {
      const res = await fetch("/api/admin/layout-images", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout }),
      });
      const data = ((await res.json().catch(() => null)) ?? {}) as {
        images?: TableLayoutImageMap;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.images) {
        throw new Error(data.error || "ลบภาพไม่สำเร็จ");
      }
      setImages(data.images);
      setFeedback({ type: "success", text: data.message || "ลบภาพตัวอย่างเรียบร้อยแล้ว" });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "ลบภาพไม่สำเร็จ",
      });
    } finally {
      setBusyLayout(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="layout-images-modal-title"
      onClick={() => {
        if (!busyLayout && !preview) onClose();
      }}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-[#e6e2ea] shadow-[0_25px_60px_rgba(88,44,131,0.28)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[#e6e2ea] bg-[#faf7fd] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#582c83] text-white flex items-center justify-center shrink-0 shadow-xs">
              <LayoutGrid className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="layout-images-modal-title" className="text-base sm:text-lg font-black text-[#1e1e24] truncate">
                ตั้งค่าภาพตัวอย่างการจัดโต๊ะ
              </h2>
              <p className="text-xs text-[#595963] truncate">
                แสดงเป็นภาพย่อให้ผู้จองคลิกดูขยายในหน้า 2 • ลดขนาดอัตโนมัติ (1600px, WebP) เก็บใน Google Drive
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            disabled={!!busyLayout}
            onClick={onClose}
            className="w-11 h-11 rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 text-[#595963] flex items-center justify-center shrink-0 touch-target cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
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
              <span>กำลังโหลดภาพตัวอย่างผังโต๊ะ...</span>
            </div>
          ) : (
            <div className="space-y-3">
              {LAYOUT_META.map((item) => {
                const img = images[item.id];
                const isBusy = busyLayout === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl border border-[#e6e2ea] bg-white flex flex-col sm:flex-row sm:items-center gap-4"
                  >
                    {img ? (
                      <button
                        type="button"
                        onClick={() => setPreview({ name: item.name, url: img.file_url })}
                        className="relative w-full sm:w-36 h-24 rounded-xl overflow-hidden border border-[#e6e2ea] bg-[#faf7fd] shrink-0 group cursor-pointer"
                        title="คลิกเพื่อขยายดูภาพ"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.file_url}
                          alt={`ตัวอย่าง ${item.name}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-bold inline-flex items-center gap-1">
                          <ZoomIn className="w-3 h-3" /> ขยาย
                        </span>
                      </button>
                    ) : (
                      <div className="w-full sm:w-36 h-24 rounded-xl border border-dashed border-[#d8d4e0] bg-[#faf7fd] flex flex-col items-center justify-center text-[11px] text-[#71717a] shrink-0">
                        <ImagePlus className="w-5 h-5 mb-1 text-[#8c8c96]" aria-hidden="true" />
                        <span>ยังไม่มีภาพตัวอย่าง</span>
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-[#1e1e24]">{item.name}</p>
                      <p className="text-xs text-[#595963] mt-0.5">{item.desc}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <label
                        htmlFor={`admin-layout-file-${item.id}`}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#582c83]/30 bg-[#f5f0fa] hover:bg-[#ede5f7] text-[#582c83] text-xs font-bold touch-target cursor-pointer transition-colors ${
                          busyLayout ? "opacity-50 pointer-events-none" : ""
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isBusy ? "กำลังอัปโหลด..." : img ? "เปลี่ยนรูป" : "อัปโหลดรูป"}</span>
                        <input
                          id={`admin-layout-file-${item.id}`}
                          type="file"
                          accept="image/*"
                          disabled={!!busyLayout}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) handleUpload(item.id, f);
                          }}
                          className="sr-only"
                        />
                      </label>

                      {img && (
                        <button
                          type="button"
                          disabled={!!busyLayout}
                          onClick={() => handleDelete(item.id, item.name)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold touch-target disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>ลบ</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-[#e6e2ea] bg-[#faf7fd] flex justify-end shrink-0">
          <button
            type="button"
            disabled={!!busyLayout}
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-[#e6e2ea] bg-white hover:bg-gray-50 text-[#1e1e24] text-xs font-bold touch-target cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#e6e2ea] flex items-center justify-between gap-3">
              <span className="font-bold text-sm text-[#1e1e24]">{preview.name}</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="ปิดภาพขยาย"
                className="w-11 h-11 rounded-xl border border-[#e6e2ea] hover:bg-gray-50 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-[#18181b] flex items-center justify-center max-h-[75vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.url} alt={preview.name} className="max-h-[70vh] w-auto object-contain rounded-lg" />
            </div>
          </div>
        </div>
      )}

      {dialog.element}
    </div>
  );
}
