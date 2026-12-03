"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/navigation/AppShell";
import { Button } from "@/components/ui/Button";
import { GoogleConnectButton } from "@/components/ui/Controls";
import { ScanGlyph } from "@/components/ui/ScanGlyph";
import { useGoogleSession, useToast } from "@/hooks/providers";
import { useScanWorkflow } from "@/hooks/useScanWorkflow";

const STEPS = [
  { title: "Scan", description: "Use your camera or choose an image or PDF." },
  { title: "Review", description: "Check dates, times, and any details that need attention." },
  { title: "Save", description: "Sync to Google Calendar or export an .ics file." },
];

const EXAMPLE_EVENTS = [
  { day: "07", title: "Human–Computer Interaction", time: "Mon · 9:00–11:00 AM" },
  { day: "09", title: "Database Systems", time: "Wed · 2:00–4:00 PM" },
];

function CalendarExample() {
  return (
    <figure className="home-preview min-w-0 rounded-2xl p-5 md:p-6">
      <figcaption className="mb-4">
        <div className="mb-3 flex flex-wrap justify-between gap-2 text-xs font-medium">
          <span className="text-[#c3d0f0]">EXAMPLE · WEEK 01</span>
          <span>4 events found</span>
        </div>
        <p className="text-2xl font-semibold tracking-tight">Semester timetable</p>
      </figcaption>

      <div className="rounded-xl bg-surface-50 p-3 text-[color:var(--ink)] sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-semibold">Extracted events</p>
          <span className="rounded-lg bg-[var(--success-soft)] px-2 py-1 text-xs font-medium text-success">
            Ready to review
          </span>
        </div>
        <ul className="divide-y divide-surface-200">
          {EXAMPLE_EVENTS.map(({ day, title, time }) => (
            <li key={day} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="grid min-w-[54px] place-items-center rounded-lg bg-accent-soft p-2">
                <span className="text-[17px] font-semibold text-accent">{day}</span>
                <span className="text-xs font-medium text-surface-400">SEP</span>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-[17px] font-semibold leading-snug">{title}</p>
                <p className="text-sm text-surface-400">{time}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { account, loading, refresh, disconnect } = useGoogleSession();
  const { events } = useScanWorkflow();
  const { push } = useToast();
  const [authErrorShown, setAuthErrorShown] = useState(false);

  const connected = searchParams.get("connected");
  const authError = searchParams.get("authError");

  useEffect(() => {
    if (connected) {
      void refresh();
      push({ title: "Google Calendar connected", description: "You can now sync your events.", variant: "success" });
      router.replace("/home");
    }
  }, [connected, refresh, push, router]);

  useEffect(() => {
    if (authError && !authErrorShown) {
      setAuthErrorShown(true);
      push({ title: "Google sign-in failed", description: authError, variant: "error" });
      router.replace("/home");
    }
  }, [authError, authErrorShown, push, router]);

  const selectedCount = events.filter((e) => e.selected).length;

  return (
    <div className="page-wrap space-y-6 md:space-y-8">
      <section className="grid items-center gap-6 rounded-[20px] bg-accent-soft p-5 md:grid-cols-2 md:p-7 lg:gap-12 lg:p-12">
        <div className="min-w-0 space-y-5">
          <span className="inline-flex rounded-xl bg-[#1d50d6] p-2">
            <ScanGlyph />
          </span>
          <h1 className="home-title">From paper<br />to calendar.</h1>
          <p className="max-w-md text-base leading-6 text-surface-400">
            Turn timetables, posters, and PDFs into calendar events you can check and edit before saving.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/scan" className="btn-primary">Upload a document</Link>
            <Link href="/scan?mode=camera" className="btn-secondary">Use camera</Link>
          </div>
        </div>
        <CalendarExample />
      </section>

      {selectedCount > 0 && (
        <section className="card flex flex-wrap items-center justify-between gap-4 p-5 md:p-6">
          <div>
            <h2 className="text-[17px] font-semibold">Continue your review</h2>
            <p className="text-sm text-surface-400">
              {selectedCount} selected event{selectedCount === 1 ? "" : "s"}
            </p>
          </div>
          <Link href="/review" className="btn-primary">Continue review</Link>
        </section>
      )}

      <section className="card space-y-5 p-5 md:p-6">
        <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
        <ol className="grid gap-4 sm:grid-cols-3 sm:gap-6">
          {STEPS.map(({ title, description }) => (
            <li key={title}>
              <h3 className="text-[17px] font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-surface-400">{description}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-surface-200 pt-5">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold">Google Calendar</h3>
            <p className="mt-1 break-words text-sm text-surface-400" role="status">
              {loading ? "Checking connection…" : account
                ? `Connected as ${account.email}`
                : "Connect when you’re ready to sync."}
            </p>
          </div>
          {account ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-success/10 text-success">Connected</span>
              <a href="/api/auth/google?returnTo=%2Fhome" className="btn-secondary">Switch account</a>
              <Button variant="ghost" className="!text-danger hover:!bg-danger/10" onClick={() => void disconnect()}>
                Disconnect
              </Button>
            </div>
          ) : (
            <GoogleConnectButton returnTo="/home" compact />
          )}
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <HomeContent />
      </Suspense>
    </AppShell>
  );
}
