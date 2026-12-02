"use client";

import { useCallback, useRef, useState } from "react";
import { UploadCloud, FileImage, FileText, Crop, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { fileToDocument, pdfToDocuments } from "./imageProcessing";
import { formatBytes, cn } from "@/utils/misc";
import { MAX_IMAGES_PER_SCAN } from "@/config";
import type { ScanDocument } from "@/types";
import { useToast } from "@/hooks/providers";

interface DropzoneProps {
  docs: ScanDocument[];
  setDocs: (d: ScanDocument[]) => void;
  onEdit: (doc: ScanDocument) => void;
  disabled?: boolean;
}

export function Dropzone({ docs, setDocs, onEdit, disabled }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const { push } = useToast();

  const accept = useCallback(
    async (files: File[]) => {
      const next: ScanDocument[] = [];
      for (const file of files) {
        const type = file.type.toLowerCase();
        try {
          if (type === "application/pdf") {
            const pageDocs = await pdfToDocuments(file, (p, total) =>
              setPdfProgress(`Converting ${file.name} — page ${p}/${total}`)
            );
            if (pageDocs.length === 0) {
              push({ title: "Empty PDF", description: `${file.name} has no readable pages.`, variant: "warning" });
            }
            next.push(...pageDocs);
          } else if (type.startsWith("image/")) {
            next.push(await fileToDocument(file));
          } else {
            push({
              title: "Unsupported file",
              description: `"${file.name}" is not an image or PDF.`,
              variant: "error",
            });
          }
        } catch (err) {
          push({ title: "Could not read file", description: (err as Error).message, variant: "error" });
        }
      }
      setPdfProgress(null);
      if (next.length) {
        const combined = [...docs, ...next];
        if (combined.length > MAX_IMAGES_PER_SCAN) {
          push({
            title: "Too many pages",
            description: `Only the first ${MAX_IMAGES_PER_SCAN} images can be scanned at once.`,
            variant: "warning",
          });
        }
        setDocs(combined.slice(0, MAX_IMAGES_PER_SCAN));
      }
    },
    [docs, setDocs, push]
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!disabled) void accept(Array.from(e.dataTransfer.files));
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents (images or PDF)"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn(
          "rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer",
          dragOver ? "border-accent bg-accent-soft" : "border-surface-300 hover:border-surface-400 hover:bg-surface-100",
          disabled && "opacity-50 pointer-events-none"
        )}
      >
        <UploadCloud className="w-10 h-10 mx-auto text-surface-400 mb-3" aria-hidden />
        <p className="text-sm font-medium">Drag &amp; drop, or click to upload</p>
        <p className="text-xs text-surface-400 mt-1">
          JPG, PNG, WEBP or PDF · up to {MAX_IMAGES_PER_SCAN} pages per scan
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          multiple
          className="sr-only"
          onChange={(e) => {
            void accept(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {pdfProgress && (
        <div className="card p-3 flex items-center gap-3 text-sm">
          <span className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" aria-hidden />
          {pdfProgress}
        </div>
      )}

      {docs.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Documents ready to scan">
          {docs.map((d) => (
            <li key={d.id} className="card p-2 group relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={d.dataUrl}
                alt={d.name}
                className="w-full h-24 object-cover rounded-lg bg-surface-100"
              />
              <p className="text-[11px] text-surface-400 mt-1.5 truncate pr-12" title={d.name}>
                {d.name}
              </p>
              <div className="absolute top-1.5 right-1.5 flex gap-1">
                <button
                  onClick={() => onEdit(d)}
                  className="p-1.5 rounded-lg bg-black/45 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  aria-label={`Crop and rotate ${d.name}`}
                >
                  <Crop className="w-3.5 h-3.5" aria-hidden />
                </button>
                <button
                  onClick={() => setDocs(docs.filter((x) => x.id !== d.id))}
                  className="p-1.5 rounded-lg bg-black/45 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  aria-label={`Remove ${d.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {docs.length > 0 && (
        <div className="flex justify-between items-center text-xs text-surface-400">
          <span>
            {docs.length} page{docs.length > 1 ? "s" : ""} · {formatBytes(docs.reduce((s, d) => s + d.sizeBytes, 0))}
          </span>
          <Button variant="ghost" size="sm" onClick={() => setDocs([])}>
            <Trash2 className="w-3.5 h-3.5" aria-hidden />
            Clear all
          </Button>
        </div>
      )}
    </div>
  );
}
