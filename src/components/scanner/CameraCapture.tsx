"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { dataUrlToDoc } from "./imageProcessing";
import type { ScanDocument } from "@/types";

interface CameraCaptureProps {
  open: boolean;
  onClose: () => void;
  onCapture: (docs: ScanDocument[]) => void;
}

/**
 * Full modal camera capture using getUserMedia. Falls back to a native
 * file input with capture attribute when camera access is denied.
 */
export function CameraCapture({ open, onClose, onCapture }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startStream = useCallback(async () => {
    setError(null);
    setReady(false);
    stopStream();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Your browser does not support camera capture. Use the file picker instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setReady(true);
      }
    } catch (err) {
      const name = (err as Error).name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      setError("Camera access is off or your device has no available camera.");
    } else if (name === "NotFoundError") {
      setError("Camera access is off or your device has no available camera.");
    } else {
      setError("The camera could not be started.");
    }
    }
  }, [facing, stopStream]);

  useEffect(() => {
    if (open) void startStream();
    else stopStream();
    return stopStream;
  }, [open, startStream, stopStream]);

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    const scale = Math.min(1, 2000 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    onCapture([dataUrlToDoc(dataUrl, "camera-capture.jpg")]);
    onClose();
  };

  const onFallbackFile = async (files: FileList | null) => {
    if (!files?.length) return;
    const { fileToDocument } = await import("./imageProcessing");
    const docs: ScanDocument[] = [];
    for (const f of Array.from(files).slice(0, 5)) {
      try {
        docs.push(await fileToDocument(f));
      } catch { /* skip bad files, main flow reports */ }
    }
    if (docs.length) onCapture(docs);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Use camera"
      className="sm:max-w-xl"
      footer={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void capture()} disabled={!ready}>
            Capture photo
          </Button>
          <Button variant="secondary" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>
            Flip camera
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      }
    >
      {error ? (
        <div className="space-y-4 rounded-xl border border-surface-200 bg-surface-100 p-4">
          <div className="space-y-1" role="status">
            <p className="font-semibold">Camera unavailable</p>
            <p className="text-sm text-surface-400">{error}</p>
            <p className="text-sm text-surface-400">You can still choose an image or PDF from your device.</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            multiple
            hidden
            onChange={(e) => void onFallbackFile(e.target.files)}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
              Take photo with system camera
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-[#132043] sm:aspect-video">
          <video ref={videoRef} className="w-full h-full object-cover" playsInline muted aria-label="Camera preview" />
          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white" role="status">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-accent">
                <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" aria-hidden />
              </span>
              <p className="text-sm font-medium">Position the timetable inside the camera view.</p>
            </div>
          )}
          <div className="absolute inset-4 border-2 border-white/40 rounded-lg pointer-events-none" aria-hidden />
        </div>
      )}
      {!error && (
        <p className="mt-3 text-sm text-surface-400">
          Frame your document, then take a photo.
        </p>
      )}
    </Modal>
  );
}
