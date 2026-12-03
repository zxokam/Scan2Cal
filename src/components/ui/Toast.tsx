"use client";

import { useToast } from "@/hooks/providers";
import { cn } from "@/utils/misc";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const STYLES = {
  success: "text-success",
  error: "text-danger",
  info: "text-accent",
  warning: "text-warn",
};

export function ToastViewport() {
  const reduceMotion = useReducedMotion();
  const { toasts, dismiss } = useToast();
  return (
    <div
      aria-live="polite"
      className="fixed bottom-[calc(var(--dock-height)+env(safe-area-inset-bottom)+0.5rem)] md:bottom-6 right-4 z-[100] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          return (
            <motion.div
              key={t.id}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0 }}
              className="card p-4 flex items-start gap-3 shadow-lg"
              role="status"
            >
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-semibold", STYLES[t.variant])}>{t.title}</p>
                {t.description && (
                  <p className="text-sm text-surface-400 mt-0.5 break-words">{t.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="btn-ghost -my-2 -mr-2 px-2"
                aria-label="Dismiss notification"
              >
                Dismiss
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
