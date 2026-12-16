"use client";

export interface CompressedImageResult {
  base64: string;
  mimeType: "image/webp" | "image/jpeg";
  fileName: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
  previewDataUrl: string;
}

export const MAX_IMAGE_DIMENSION = 1600;
export const DEFAULT_IMAGE_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP"));
    img.src = url;
  });
}

function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg",
  quality: number
): string {
  return canvas.toDataURL(mimeType, quality);
}

function dataUrlByteSize(dataUrl: string): number {
  const idx = dataUrl.indexOf(",");
  if (idx === -1) return 0;
  const b64 = dataUrl.slice(idx + 1);
  return Math.floor((b64.length * 3) / 4);
}

/**
 * Resize an image so its longest edge is <= 1600px and encode as WebP 85% (with JPEG fallback),
 * preserving readability for transfer slips and room layout examples while shrinking file size.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number; maxBytes?: number; baseName?: string }
): Promise<CompressedImageResult> {
  if (!file || (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name))) {
    throw new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP)");
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("ไฟล์ต้นฉบับมีขนาดใหญ่เกิน 20 MB");
  }

  const maxDimension = options?.maxDimension ?? MAX_IMAGE_DIMENSION;
  const initialQuality = options?.quality ?? DEFAULT_IMAGE_QUALITY;
  const maxBytes = options?.maxBytes ?? MAX_UPLOAD_BYTES;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error("ไม่พบขนาดของรูปภาพ กรุณาลองเลือกไฟล์อื่น");
    }

    const longest = Math.max(srcW, srcH);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ");
    }

    // White background prevents transparent PNGs from turning black when exported as JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    let mimeType: "image/webp" | "image/jpeg" = "image/webp";
    let dataUrl = canvasToDataUrl(canvas, "image/webp", initialQuality);
    if (!dataUrl.startsWith("data:image/webp")) {
      mimeType = "image/jpeg";
      dataUrl = canvasToDataUrl(canvas, "image/jpeg", initialQuality);
    }

    if (dataUrlByteSize(dataUrl) > maxBytes) {
      dataUrl = canvasToDataUrl(canvas, mimeType, 0.72);
    }

    const compressedSize = dataUrlByteSize(dataUrl);
    if (compressedSize <= 0 || compressedSize > maxBytes) {
      throw new Error("รูปภาพหลังย่อขนาดยังมีขนาดเกิน 2 MB กรุณาเลือกรูปที่ขนาดเล็กลง");
    }

    const commaIdx = dataUrl.indexOf(",");
    const base64 = dataUrl.slice(commaIdx + 1);
    const ext = mimeType === "image/webp" ? "webp" : "jpg";
    const stem = (options?.baseName || file.name.replace(/\.[^.]+$/, "") || "image")
      .replace(/[^\w.-]+/g, "_")
      .slice(0, 60);

    return {
      base64,
      mimeType,
      fileName: `${stem}.${ext}`,
      width,
      height,
      originalSize: file.size,
      compressedSize,
      previewDataUrl: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
