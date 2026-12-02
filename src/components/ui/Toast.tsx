"use client";

import { CheckCircle2, XCircle, Info, AlertTriangle, X } from "lucide-react";
import { useToast } from "@/hooks/providers";
import { cn } from "@/utils/misc";
import { AnimatePresence, motion } from "framer-motion";

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
};

const STYLES = {
  success: "text-success",
  error: "text-danger",
  info: "text-accent",
  warning: "text-warn",
};

export function ToastViewport() {
  const { toasts, dismiss } = useToast();
  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-4 z-[100] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon = ICONS[t.variant];
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              className="card p-4 flex items-start gap-3 shadow-lg"
              role="status"
            >
              <Icon className={cn("w-5 h-5 shrink-0 mt-0.5", STYLES[t.variant])} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.title}</p>
                {t.description && (
                  <p className="text-sm text-surface-400 mt-0.5 break-words">{t.description}</p>
                )}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                className="p-1 -m-1 rounded-lg hover:bg-surface-100 text-surface-400"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
