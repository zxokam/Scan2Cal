"use client";

import { useRef, useState } from "react";
import { RotateCw, Crop, Check, Move } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { rotateImage, cropImage, loadImage } from "./imageProcessing";
import type { ScanDocument } from "@/types";
import { cn } from "@/utils/misc";

interface ImageEditorProps {
  doc: ScanDocument | null;
  onClose: () => void;
  onSave: (doc: ScanDocument) => void;
}

interface Drag {
  startX: number;
  startY: number;
  rect: { x: number; y: number; w: number; h: number };
}

/** Crop region is dragged directly on the image; rotate is one-tap 90°. */
export function ImageEditor({ doc, onClose, onSave }: ImageEditorProps) {
  const [dataUrl, setDataUrl] = useState(doc?.dataUrl ?? "");
  const [crop, setCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imgWrapRef = useRef<HTMLDivElement>(null);
  const [naturalSize, setNaturalSize] = useState({ w: 1, h: 1 });

  const open = Boolean(doc);
  const openDocId = doc?.id;
  const lastDocIdRef = useRef<string | null>(null);

  // Reset stale crop/error whenever the editor (re)opens — including when the
  // SAME document is reopened after a cancelled edit.
  if (openDocId && lastDocIdRef.current !== openDocId) {
    lastDocIdRef.current = openDocId;
    if (dataUrl !== doc?.dataUrl) setDataUrl(doc?.dataUrl ?? "");
    setCrop(null);
    setDrag(null);
    setError(null);
  }
  if (!open && lastDocIdRef.current !== null) {
    lastDocIdRef.current = null;
  }

  const rel = (e: React.PointerEvent) => {
    const rect = imgWrapRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!crop) {
      const p = rel(e);
      setDrag({ startX: p.x, startY: p.y, rect: { x: p.x, y: p.y, w: 0, h: 0 } });
      (e.target as Element).setPointerCapture(e.pointerId);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = rel(e);
    const rect = {
      x: Math.min(drag.startX, p.x),
      y: Math.min(drag.startY, p.y),
      w: Math.abs(p.x - drag.startX),
      h: Math.abs(p.y - drag.startY),
    };
    setDrag({ ...drag, rect });
  };

  const onPointerUp = () => {
    if (drag && drag.rect.w > 0.05 && drag.rect.h > 0.05) {
      setCrop(drag.rect);
    }
    setDrag(null);
  };

  const currentRect = crop ?? drag?.rect;

  const applyRotate = async () => {
    if (!doc) return;
    setBusy(true);
    setError(null);
    try {
      const out = await rotateImage(dataUrl, 90);
      setDataUrl(out.dataUrl);
      setCrop(null);
      setNaturalSize({ w: out.width, h: out.height });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!doc) return;
    setBusy(true);
    setError(null);
    try {
      let finalUrl = dataUrl;
      if (crop) {
        const out = await cropImage(dataUrl, crop);
        finalUrl = out.dataUrl;
      }
      onSave({ ...doc, dataUrl: finalUrl, mimeType: "image/jpeg", sizeBytes: Math.floor((finalUrl.split(",")[1] ?? "").length * 0.75) });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjust image"
      className="sm:max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => void applyRotate()} disabled={busy}>
            <RotateCw className="w-4 h-4" aria-hidden />
            Rotate 90°
          </Button>
          {crop && (
            <Button variant="ghost" onClick={() => setCrop(null)} disabled={busy}>
              Clear crop
            </Button>
          )}
          <Button onClick={() => void save()} disabled={busy} loading={busy}>
            <Check className="w-4 h-4" aria-hidden />
            Save
          </Button>
        </>
      }
    >
      {error && <p className="text-sm text-danger mb-3">{error}</p>}
      <div
        ref={imgWrapRef}
        className="relative select-none touch-none rounded-xl overflow-hidden bg-surface-100 cursor-crosshair"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={dataUrl}
          alt={doc?.name ?? "Scan preview"}
          className="w-full h-auto block pointer-events-none"
          draggable={false}
          onLoad={async (e) => {
            const img = e.currentTarget;
            setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            // touch natural size for load validation
            try { await loadImage(dataUrl); } catch { setError("This image could not be displayed."); }
          }}
        />
        {currentRect && (
          <>
            <div
              className="absolute inset-0 bg-black/45 pointer-events-none"
              style={{
                clipPath: `polygon(
                  0% 0%, 100% 0%, 100% 100%, 0% 100%,
                  0% 0%,
                  ${currentRect.x * 100}% ${currentRect.y * 100}%,
                  ${currentRect.x * 100}% ${(currentRect.y + currentRect.h) * 100}%,
                  ${(currentRect.x + currentRect.w) * 100}% ${(currentRect.y + currentRect.h) * 100}%,
                  ${(currentRect.x + currentRect.w) * 100}% ${currentRect.y * 100}%,
                  ${currentRect.x * 100}% ${currentRect.y * 100}%
                )`,
              }}
              aria-hidden
            />
            <div
              className="absolute border-2 border-white rounded-sm pointer-events-none"
              style={{
                left: `${currentRect.x * 100}%`,
                top: `${currentRect.y * 100}%`,
                width: `${currentRect.w * 100}%`,
                height: `${currentRect.h * 100}%`,
              }}
              aria-hidden
            />
          </>
        )}
      </div>
      <p className="text-xs text-surface-400 mt-3 flex items-center gap-1.5">
        {crop ? (
          <>
            <Crop className="w-3.5 h-3.5" aria-hidden />
            Crop selected — drag again or press Clear crop to start over.
          </>
        ) : (
          <>
            <Move className="w-3.5 h-3.5" aria-hidden />
            Drag on the image to select a crop area (optional). Rotate fixes sideways photos.
          </>
        )}
        <span className={cn("ml-auto", naturalSize.w < 500 && "text-warn")}>
          {naturalSize.w > 1 ? `${naturalSize.w}×${naturalSize.h}px` : ""}
        </span>
      </p>
    </Modal>
  );
}
