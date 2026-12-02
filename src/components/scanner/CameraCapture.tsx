"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, X, Check } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { dataUrlToDoc, fileBlobFromDataUrl } from "./imageProcessing";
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
        setError("Camera access was blocked. Allow camera permission in your browser, or use Upload instead.");
      } else if (name === "NotFoundError") {
        setError("No camera was found on this device. Use Upload instead.");
      } else {
        setError("The camera could not be started. Use Upload instead.");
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
      title="Scan with Camera"
      className="sm:max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>
            <RefreshCw className="w-4 h-4" aria-hidden />
            Flip camera
          </Button>
          <Button onClick={() => void capture()} disabled={!ready}>
            <Camera className="w-4 h-4" aria-hidden />
            Capture photo
          </Button>
        </>
      }
    >
      {error ? (
        <div className="text-center py-8 space-y-4">
          <p className="text-sm text-danger">{error}</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => void onFallbackFile(e.target.files)}
          />
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            Take photo with system camera
          </Button>
        </div>
      ) : (
        <div className="relative rounded-xl overflow-hidden bg-black aspect-[3/4] sm:aspect-video">
          <video ref={videoRef} className="w-full h-full object-cover" playsInline muted aria-label="Camera preview" />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="w-8 h-8 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          <div className="absolute inset-4 border-2 border-white/40 rounded-lg pointer-events-none" aria-hidden />
        </div>
      )}
      <p className="text-xs text-surface-400 mt-3">
        Tip: hold the device steady, keep the timetable flat and fill the frame.
      </p>
    </Modal>
  );
}
