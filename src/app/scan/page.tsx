"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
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
    <div className="page-wrap space-y-6 sm:space-y-8">
      <header className="space-y-2">
        <h1 className="page-title">Scan a document</h1>
        <p className="text-surface-400">Timetables, exam schedules, posters, and PDFs.</p>
      </header>

      <section className="card p-4 sm:p-6 space-y-4" aria-labelledby="add-document-title">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 id="add-document-title" className="text-lg font-semibold">Add your document</h2>
            <p className="text-sm text-surface-400">Use a clear photo or a PDF.</p>
          </div>
          <Button variant="secondary" onClick={() => setCameraOpen(true)} disabled={scanning}>
            Use camera
          </Button>
        </div>
        <Dropzone
          docs={docs}
          setDocs={setDocs}
          onEdit={(d) => setEditing(d)}
          disabled={scanning}
        />
      </section>

      {scanning && (
        <section className="card p-4 sm:p-6 space-y-4" aria-labelledby="analysis-title">
          <h2 id="analysis-title" className="text-lg font-semibold">Analysing your document</h2>
          <p className="text-sm text-surface-400" role="status">{STAGES[stage]}</p>
          <div className="h-1.5 rounded-full bg-surface-200 overflow-hidden">
            <div
              className="h-full bg-accent motion-safe:transition-[width] motion-safe:duration-1000"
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
        <div className="flex">
          <Button className="w-full sm:w-auto" onClick={() => void runScan()} disabled={docs.length === 0}>
            Analyse with AI
          </Button>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm text-surface-400 leading-relaxed">
          ILMU Vision processes your document to extract event details.
        </p>
        <Link href="/privacy" className="btn-ghost">Privacy policy</Link>
      </div>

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

export default function ScanPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <ScanContent />
      </Suspense>
    </AppShell>
  );
}
