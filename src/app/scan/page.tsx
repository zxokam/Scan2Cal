"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ScanLine, Sparkles, ArrowRight } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { Dropzone } from "@/components/scanner/Dropzone";
import { CameraCapture } from "@/components/scanner/CameraCapture";
import { ImageEditor } from "@/components/scanner/ImageEditor";
import { Button } from "@/components/ui/Button";
import { useToast, useSettings } from "@/hooks/providers";
import { useScanWorkflow } from "@/hooks/useScanWorkflow";
import type { ScanDocument, ScanResult } from "@/types";

const STAGES = [
  "Uploading document securely…",
  "AI reading the document…",
  "Extracting dates and times…",
  "Validating results…",
];

function ScanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings } = useSettings();
  const { setScanResult } = useScanWorkflow();
  const { push } = useToast();

  const [docs, setDocs] = useState<ScanDocument[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [editing, setEditing] = useState<ScanDocument | null>(null);
  const [scanning, setScanning] = useState(false);
  const [stage, setStage] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  // Auto-open camera when arriving from "Scan with Camera"
  useEffect(() => {
    if (searchParams.get("mode") === "camera") {
      setCameraOpen(true);
      router.replace("/scan");
    }
  }, [searchParams, router]);

  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 3500);
    return () => clearInterval(t);
  }, [scanning]);

  const runScan = async () => {
    if (docs.length === 0) {
      push({ title: "Nothing to scan", description: "Add at least one document first.", variant: "warning" });
      return;
    }
    setScanning(true);
    setStage(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documents: docs.map((d) => ({ dataUrl: d.dataUrl, mimeType: d.mimeType, name: d.name })),
          language: settings.language,
          timezone: settings.timezone,
        }),
        signal: controller.signal,
      });
      // Guard against non-JSON responses (proxy HTML error pages etc.)
      const text = await res.text();
      let data: ScanResult & { error?: string };
      try {
        data = JSON.parse(text) as ScanResult & { error?: string };
      } catch {
        throw new Error(
          res.ok
            ? "The scanning service returned an unexpected response."
            : `Scanning failed (${res.status}). Please retry in a moment.`
        );
      }
      if (!res.ok) {
        throw new Error(data.error ?? `Scanning failed (${res.status}).`);
      }
      if (data.events.length === 0) {
        throw new Error("No events were detected in this document.");
      }
      setScanResult(data);
      push({
        title: `${data.events.length} event${data.events.length > 1 ? "s" : ""} detected`,
        description: "Review them before syncing to your calendar.",
        variant: "success",
      });
      router.push("/review");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      push({
        title: "Scan failed",
        description: (err as Error).message,
        variant: "error",
      });
    } finally {
      setScanning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-4 space-y-6">
      <header className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
          <ScanLine className="w-5 h-5" aria-hidden />
        </div>
        <div>
          <h1 className="text-xl font-bold">Scan a document</h1>
          <p className="text-sm text-surface-400">Timetables, exam schedules, posters, PDFs — even handwriting.</p>
        </div>
      </header>

      <section className="card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <Button className="flex-1" onClick={() => setCameraOpen(true)} disabled={scanning}>
            <CameraCaptureIcon />
            Scan with Camera
          </Button>
        </div>
        <div className="flex items-center gap-3 text-xs text-surface-400" aria-hidden>
          <span className="flex-1 border-t border-surface-200" />
          or
          <span className="flex-1 border-t border-surface-200" />
        </div>
        <Dropzone
          docs={docs}
          setDocs={setDocs}
          onEdit={(d) => setEditing(d)}
          disabled={scanning}
        />
      </section>

      {scanning && (
        <section className="card p-6 space-y-4" role="status" aria-live="polite">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-accent animate-pulse" aria-hidden />
            <p className="text-sm font-medium">{STAGES[stage]}</p>
          </div>
          <div className="h-1.5 rounded-full bg-surface-200 overflow-hidden">
            <div
              className="h-full bg-accent transition-all duration-1000"
              style={{ width: `${((stage + 1) / STAGES.length) * 90}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {docs.slice(0, 8).map((d) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={d.id} src={d.dataUrl} alt="" className="w-full h-16 object-cover rounded-lg opacity-60" />
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
            Cancel
          </Button>
        </section>
      )}

      {!scanning && (
        <div className="flex justify-end">
          <Button size="lg" onClick={() => void runScan()} disabled={docs.length === 0}>
            Analyse with AI
            <ArrowRight className="w-5 h-5" aria-hidden />
          </Button>
        </div>
      )}

      <p className="text-xs text-surface-400 leading-relaxed">
        Documents are sent securely to the ILMU Vision API for analysis and deleted immediately
        after processing — nothing is stored. See the{" "}
        <a href="/privacy" className="underline hover:text-accent">
          privacy policy
        </a>
        .
      </p>

      <CameraCapture
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(newDocs) => setDocs((prev) => [...prev, ...newDocs].slice(0, 8))}
      />
      <ImageEditor
        doc={editing}
        onClose={() => setEditing(null)}
        onSave={(updated) => setDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))}
      />
    </div>
  );
}

function CameraCaptureIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

export default function ScanPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <ScanContent />
      </Suspense>
    </AppShell>
  );
}
