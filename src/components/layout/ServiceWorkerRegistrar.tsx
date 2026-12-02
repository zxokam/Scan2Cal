"use client";

import { useEffect } from "react";

/** Registers the PWA service worker (production only, guarded). */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          // Pull in a new SW immediately; skipWaiting in sw.js takes over
          // and the next reload runs fresh code (no stale-JS sync bugs).
          reg.addEventListener("updatefound", () => {
            reg.installing?.addEventListener("statechange", () => {
              if (reg.waiting) reg.waiting.postMessage("SKIP_WAITING");
            });
          });
        })
        .catch(() => {
          // offline support is optional — fail silently
        });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
