import { useEffect, useRef, useState } from "react";
import { Dropzone } from "@/components/scanner/Dropzone";
import { CameraCapture } from "@/components/scanner/CameraCapture";
import { ImageEditor } from "@/components/scanner/ImageEditor";
import { Button } from "@/components/ui/Button";
import { useAppRouter, useSettings, useToast } from "@anna/hooks/providers";
import { useScanWorkflow } from "@anna/hooks/useScanWorkflow";
import { scanDocumentsWithAnna } from "@anna/anna/vision";
import type { ScanDocument } from "@/types";

const STAGES = [
  "Preparing images locally…",
  "AI reading the document…",
  "Extracting dates and times…",
  "Validating results…",
];

function cameraAllowed(): boolean {
  if (typeof document === "undefined") return true;
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature: (name: string) => boolean };
    featurePolicy?: { allowsFeature: (name: string) => boolean };
  };
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  return policy ? policy.allowsFeature("camera") : true;
}

export function ScanPage() {
  const { autoCamera, consumeAutoCamera, navigate } = useAppRouter();
  const { settings } = useSettings();
  const { setScanResult } = useScanWorkflow();
  const { push } = useToast();

  const [docs, setDocs] = useState<ScanDocument[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [editing, setEditing] = useState<ScanDocument | null>(null);
  const [scanning, setScanning] = useState(false);
  const [stage, setStage] = useState(0);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (autoCamera) {
      setCameraOpen(true);
      consumeAutoCamera();
    }
  }, [autoCamera, consumeAutoCamera]);

  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 3500);
    return () => clearInterval(t);
  }, [scanning]);

  const cancelScan = () => {
    cancelledRef.current = true;
    setScanning(false);
  };

  const runScan = async () => {
    if (docs.length === 0) {
      push({ title: "Nothing to scan", description: "Add at least one document first.", variant: "warning" });
      return;
    }
    cancelledRef.current = false;
    setScanning(true);
    setStage(0);
    try {
      const result = await scanDocumentsWithAnna(docs, {
        language: settings.language,
        timezone: settings.timezone,
        preferredModel: settings.preferredVisionModel,
      });
      if (cancelledRef.current) return;
      setScanResult(result);
      push({
        title: `${result.events.length} event${result.events.length > 1 ? "s" : ""} detected`,
        description: "Review them before syncing to your calendar.",
        variant: "success",
      });
      navigate("/review");
    } catch (err) {
      if (cancelledRef.current) return;
      push({
        title: "Scan failed",
        description: err instanceof Error ? err.message : "Vision scan failed.",
        variant: "error",
      });
    } finally {
      if (!cancelledRef.current) setScanning(false);
    }
  };

  const canUseCamera = cameraAllowed();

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
          <Button
            variant="secondary"
            onClick={() => setCameraOpen(true)}
            disabled={scanning || !canUseCamera}
            title={!canUseCamera ? "Camera permission is not enabled in this container." : undefined}
          >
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
              <img key={d.id} src={d.dataUrl} alt="" className="w-full h-16 object-cover rounded-lg opacity-60" />
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={cancelScan}>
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
          Anna AI processes your document to extract event details.
        </p>
        <button type="button" onClick={() => navigate("/privacy")} className="btn-quiet">
          Privacy policy
        </button>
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
