"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/utils/misc";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

// Global stack of open-modal close callbacks; Escape closes only the top one.
const modalStack: symbol[] = [];

export function Modal({ open, onClose, title, children, footer, className }: ModalProps) {
  const reduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const idRef = useRef<symbol>(Symbol());

  useEffect(() => {
    if (!open) return;

    const id = idRef.current;
    modalStack.push(id);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Only the top-most modal handles Escape
        if (modalStack[modalStack.length - 1] === id) onClose();
      }
      if (e.key === "Tab") {
        // Focus trap: keep Tab inside the dialog
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = panel.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);

    // Scroll lock only while the LAST modal in the stack
    document.body.style.overflow = "hidden";

    // Move focus into the dialog
    const t = setTimeout(() => {
      const closeBtn = panelRef.current?.querySelector<HTMLElement>("[aria-label='Close dialog']");
      (closeBtn ?? panelRef.current)?.focus();
    }, 50);

    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
      const idx = modalStack.indexOf(id);
      if (idx >= 0) modalStack.splice(idx, 1);
      // Release the lock only when no modals remain open
      if (modalStack.length === 0) document.body.style.overflow = "";
      else document.body.style.overflow = "hidden";
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40"
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 4 }}
            transition={{ duration: reduceMotion ? 0 : 0.16, ease: "easeOut" }}
            className={cn(
              "relative w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-2xl border border-surface-200 bg-surface-50 shadow-xl",
              className
            )}
          >
            <header className="flex items-center justify-between px-5 py-4 border-b border-surface-200">
              <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost"
                aria-label="Close dialog"
              >
                Close
              </button>
            </header>
            <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>
            {footer && (
              <footer className="px-5 py-4 border-t border-surface-200 flex flex-wrap gap-2 justify-end">
                {footer}
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
