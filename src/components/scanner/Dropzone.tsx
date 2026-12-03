"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ScanGlyph } from "@/components/ui/ScanGlyph";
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
              setPdfProgress(`Converting page ${p} of ${total}`)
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
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border px-4 py-8 text-center motion-safe:transition-colors sm:py-10",
          dragOver ? "border-accent bg-accent-soft" : "border-surface-200 bg-surface-100"
        )}
      >
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent text-on-accent">
          <ScanGlyph />
        </div>
        <div className="space-y-1">
          <p className="text-base font-semibold">
            <span className="sm:hidden">Add documents</span>
            <span className="hidden sm:inline">Drop documents here</span>
          </p>
          <p id="accepted-documents" className="text-sm text-surface-400">
            JPG, PNG, WEBP, or PDF · Up to {MAX_IMAGES_PER_SCAN} pages
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          aria-describedby="accepted-documents"
          onClick={() => inputRef.current?.click()}
        >
          Browse files
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          multiple
          hidden
          disabled={disabled}
          onChange={(e) => {
            void accept(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {pdfProgress && (
        <div
          className="break-words rounded-xl border border-surface-200 px-4 py-3 text-sm"
          role="status"
          aria-live="polite"
        >
          <p className="font-semibold">Converting PDF</p>
          <p className="text-sm text-surface-400">{pdfProgress}.</p>
        </div>
      )}

      {docs.length > 0 && (
        <ul className="divide-y divide-surface-200" aria-label="Documents ready to scan">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.dataUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-surface-200 bg-surface-100 object-cover" />
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{d.name}</p>
                  <p className="text-xs text-surface-400">{formatBytes(d.sizeBytes)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => onEdit(d)}
                  aria-label={`Edit ${d.name}`}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => setDocs(docs.filter((x) => x.id !== d.id))}
                  aria-label={`Remove ${d.name}`}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {docs.length > 0 && (
        <div className="flex flex-wrap justify-between items-center gap-2 border-t border-surface-200 pt-3 text-sm text-surface-400">
          <span>
            {docs.length} page{docs.length > 1 ? "s" : ""} · {formatBytes(docs.reduce((s, d) => s + d.sizeBytes, 0))}
          </span>
          <Button type="button" variant="ghost" disabled={disabled} onClick={() => setDocs([])}>
            Clear files
          </Button>
        </div>
      )}
    </div>
  );
}
