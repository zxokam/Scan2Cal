"use client";

import { useRef, useState } from "react";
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
      title="Edit document"
      className="sm:max-w-2xl"
      footer={
        <div className="flex flex-wrap gap-2">
          {crop ? (
            <Button variant="secondary" onClick={() => setCrop(null)} disabled={busy}>
              Reset
            </Button>
          ) : (
            <Button variant="secondary" disabled title="Drag on the image to select a crop area">
              Crop
            </Button>
          )}
          <Button variant="secondary" onClick={() => void applyRotate()} disabled={busy}>
            Rotate
          </Button>
          <Button onClick={() => void save()} disabled={busy} loading={busy}>
            Save changes
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      }
    >
      {error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
      <p className="mb-3 text-sm text-surface-400">Crop the page to the rows with dates and times.</p>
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
      <p className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-surface-400">
        <span>{crop ? "Crop selected. Choose Clear crop to start over." : "Drag on the image to select a crop area."}</span>
        <span className={cn(naturalSize.w < 500 && "text-warn")}>
          {naturalSize.w > 1 ? `${naturalSize.w}×${naturalSize.h}px` : ""}
        </span>
      </p>
    </Modal>
  );
}
