"use client";

import { ToastProvider, SettingsProvider, GoogleSessionProvider } from "@/hooks/providers";
import { ToastViewport } from "@/components/ui/Toast";
import { ServiceWorkerRegistrar } from "./ServiceWorkerRegistrar";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SettingsProvider>
      <ToastProvider>
        <GoogleSessionProvider>
          {children}
          <ToastViewport />
          <ServiceWorkerRegistrar />
        </GoogleSessionProvider>
      </ToastProvider>
    </SettingsProvider>
  );
}
