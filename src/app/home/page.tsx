"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Camera, Upload, CalendarCheck, Zap, ShieldCheck, Sparkles, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { Button } from "@/components/ui/Button";
import { GoogleConnectButton } from "@/components/ui/Controls";
import { useGoogleSession, useToast } from "@/hooks/providers";
import { useScanWorkflow } from "@/hooks/useScanWorkflow";

const FEATURES = [
  { icon: Zap, title: "Smart extraction", desc: "Dates, times, locations and organisers pulled straight from your documents." },
  { icon: CalendarCheck, title: "Recurring classes", desc: "Upload a semester timetable and generate weekly recurring events." },
  { icon: ShieldCheck, title: "You stay in control", desc: "Review and edit every event before anything touches your calendar." },
];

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
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 pb-4 space-y-8">
      {/* Hero */}
      <section className="text-center space-y-4 animate-fade-up">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/logos/logo-mark.svg"
          alt="Scan2Cal logo"
          width={64}
          height={64}
          className="mx-auto w-16 h-16"
        />
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Scan It. Schedule It.</h1>
        <p className="text-surface-400 text-base sm:text-lg max-w-xl mx-auto">
          Turn timetables, deadlines and documents into calendar events in seconds.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <Button size="lg" onClick={() => router.push("/scan?mode=camera")}>
            <Camera className="w-5 h-5" aria-hidden />
            Scan with Camera
          </Button>
          <Button size="lg" variant="secondary" onClick={() => router.push("/scan")}>
            <Upload className="w-5 h-5" aria-hidden />
            Upload Document
          </Button>
        </div>

        {selectedCount > 0 && (
          <div className="pt-2">
            <Link
              href="/review"
              className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
            >
              Continue with {selectedCount} reviewed event{selectedCount > 1 ? "s" : ""} →
            </Link>
          </div>
        )}
      </section>

      {/* Google status card */}
      <section className="card p-5 flex flex-col sm:flex-row items-center gap-4 animate-fade-up" style={{ animationDelay: "60ms" }}>
        <div className="flex-1 text-center sm:text-left">
          <p className="text-sm font-medium">Google Calendar</p>
          {loading ? (
            <p className="text-sm text-surface-400 mt-0.5">Checking connection…</p>
          ) : account ? (
            <p className="text-sm text-surface-400 mt-0.5 flex items-center gap-1.5 justify-center sm:justify-start">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden />
              Connected as {account.email}
            </p>
          ) : (
            <p className="text-sm text-surface-400 mt-0.5">
              Connect to save scanned events straight to your calendar.
            </p>
          )}
        </div>
        {account ? (
          <div className="flex gap-2">
            <a href="/api/auth/google?returnTo=%2Fhome" className="btn-secondary text-xs">
              Switch account
            </a>
            <Button variant="ghost" size="sm" onClick={() => void disconnect()}>
              Disconnect
            </Button>
          </div>
        ) : (
          <GoogleConnectButton returnTo="/home" />
        )}
      </section>

      {/* Features */}
      <section className="grid sm:grid-cols-3 gap-3 animate-fade-up" style={{ animationDelay: "120ms" }}>
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-4">
            <f.icon className="w-5 h-5 text-accent mb-2" aria-hidden />
            <p className="text-sm font-medium">{f.title}</p>
            <p className="text-xs text-surface-400 mt-1 leading-relaxed">{f.desc}</p>
          </div>
        ))}
      </section>

      {/* How it works */}
      <section className="card p-5 animate-fade-up" style={{ animationDelay: "180ms" }}>
        <p className="text-sm font-semibold mb-4 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-accent" aria-hidden />
          How it works
        </p>
        <ol className="space-y-3 text-sm text-surface-400">
          {[
            "Snap a photo of your timetable, deadline list or event poster — or upload images and PDFs.",
            "AI reads the document and extracts every date, time, venue and organiser.",
            "Review, edit and pick the events you want.",
            "Sync them into your Google Calendar — or export an ICS file instead.",
          ].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-5 h-5 rounded-full bg-accent-soft text-accent text-[11px] font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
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
