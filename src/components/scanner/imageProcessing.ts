"use client";

/**
 * Client-side image processing: rotation, cropping, downscaling and
 * PDF → page images via pdf.js. Keeps payloads small before upload and
 * avoids server-side file storage entirely.
 */
import type { ScanDocument } from "@/types";
import { ALLOWED_IMAGE_MIME, MAX_IMAGE_BYTES, MAX_PDF_BYTES, MAX_PDF_PAGES } from "@/config";

const TARGET_MAX_DIMENSION = 2000;
const JPEG_QUALITY = 0.88;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This image could not be read. The file may be corrupted."));
    img.src = src;
  });
}

export function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

/** Rotate an image by degrees (90/180/270) and return new dataUrl + dims. */
export async function rotateImage(dataUrl: string, degrees: number): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const rad = (degrees * Math.PI) / 180;
  const swap = degrees === 90 || degrees === 270;
  const w = swap ? img.naturalHeight : img.naturalWidth;
  const h = swap ? img.naturalWidth : img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support image editing.");
  ctx.translate(w / 2, h / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return { dataUrl: canvasToDataUrl(canvas), width: w, height: h };
}

export interface CropRect {
  x: number; // 0..1 relative
  y: number;
  w: number;
  h: number;
}

/** Crop a region (relative coords) and downscale to sane dimensions. */
export async function cropImage(dataUrl: string, crop: CropRect): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const sx = Math.max(0, Math.round(crop.x * img.naturalWidth));
  const sy = Math.max(0, Math.round(crop.y * img.naturalHeight));
  const sw = Math.min(img.naturalWidth - sx, Math.round(crop.w * img.naturalWidth));
  const sh = Math.min(img.naturalHeight - sy, Math.round(crop.h * img.naturalHeight));
  if (sw < 20 || sh < 20) throw new Error("The selected crop area is too small.");

  const scale = Math.min(1, TARGET_MAX_DIMENSION / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support image editing.");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvasToDataUrl(canvas), width: canvas.width, height: canvas.height };
}

export function dataUrlToDoc(dataUrl: string, name: string): ScanDocument {
  const base64 = dataUrl.split(",")[1] ?? "";
  return {
    id: Math.random().toString(36).slice(2, 10),
    name,
    mimeType: "image/jpeg",
    sizeBytes: Math.floor(base64.length * 0.75),
    dataUrl,
  };
}

/** Convert a File (image) to a downscaled ScanDocument. */
export async function fileToDocument(file: File): Promise<ScanDocument> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_MIME.includes(mime)) {
    throw new Error(`"${file.name}" is not a supported image (JPG, PNG or WEBP).`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    // Try downscaling large images instead of hard-failing
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
      reader.readAsDataURL(file);
    });
    const out = await cropImage(raw, { x: 0, y: 0, w: 1, h: 1 });
    if (out.dataUrl.length * 0.75 > MAX_IMAGE_BYTES) {
      throw new Error(`"${file.name}" is too large even after compression. Try a smaller image.`);
    }
    return dataUrlToDoc(out.dataUrl, file.name);
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
  // Normalize PNG/WEBP → JPEG for smaller uploads
  if (mime !== "image/jpeg") {
    const out = await cropImage(raw, { x: 0, y: 0, w: 1, h: 1 });
    return dataUrlToDoc(out.dataUrl, file.name);
  }
  return dataUrlToDoc(raw, file.name);
}

/** Convert each page of a PDF File into an image ScanDocument (max 30 pages). */
export async function pdfToDocuments(file: File, onProgress?: (page: number, total: number) => void): Promise<ScanDocument[]> {
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(`"${file.name}" is too large (max 20 MB for PDFs).`);
  }
  const pdfjs = await import("pdfjs-dist");
  // Worker served from /public (bundling the .mjs worker breaks Terser)
  pdfjs.GlobalWorkerOptions.workerSrc = "./pdfjs/pdf.worker.min.mjs";

  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const total = Math.min(pdf.numPages, MAX_PDF_PAGES);
  if (pdf.numPages > MAX_PDF_PAGES) {
    // caller surfaces a warning
  }
  const docs: ScanDocument[] = [];
  for (let p = 1; p <= total; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser does not support PDF rendering.");
    await page.render({ canvasContext: ctx, viewport }).promise;
    // downscale if huge
    const scale = Math.min(1, TARGET_MAX_DIMENSION / Math.max(canvas.width, canvas.height));
    let outCanvas = canvas;
    if (scale < 1) {
      outCanvas = document.createElement("canvas");
      outCanvas.width = Math.round(canvas.width * scale);
      outCanvas.height = Math.round(canvas.height * scale);
      outCanvas.getContext("2d")!.drawImage(canvas, 0, 0, outCanvas.width, outCanvas.height);
    }
    docs.push(dataUrlToDoc(canvasToDataUrl(outCanvas), `${file.name} (page ${p})`));
    onProgress?.(p, total);
  }
  return docs;
}

export function fileBlobFromDataUrl(dataUrl: string): Blob {
  const [head, base64] = dataUrl.split(",");
  const mime = /data:(.*?);/.exec(head)?.[1] ?? "image/jpeg";
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
