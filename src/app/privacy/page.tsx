import { AppShell } from "@/components/navigation/AppShell";
import Link from "next/link";
import { Shield } from "lucide-react";

export const metadata = { title: "Privacy Policy — Scan2Cal" };

export default function PrivacyPage() {
  return (
    <AppShell>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-8 space-y-6">
        <header className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
            <Shield className="w-5 h-5" aria-hidden />
          </div>
          <h1 className="text-xl font-bold">Privacy Policy</h1>
        </header>

        <div className="card p-5 sm:p-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-2">
            <h2 className="font-semibold text-base">What we collect</h2>
            <p>
              Scan2Cal has no user accounts and no database. We do not require registration, and we
              do not store your documents, events or personal details on any server.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-base">How uploaded documents are processed</h2>
            <p>When you scan a document, the following happens:</p>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>Your image is processed in your browser (cropping, rotation, PDF conversion). PDFs never leave your device as PDFs — they are converted to images locally.</li>
              <li>The image is sent over HTTPS to the <strong>ILMU Vision API</strong>, our AI scanning service, together with your selected timezone and language. The API reads the document and returns extracted event data.</li>
              <li>The AI response is validated on our server and the extracted events are returned to your browser.</li>
              <li>Images are <strong>not stored</strong> on our servers or by the scan pipeline — they exist only in memory during the request and are discarded immediately after processing.</li>
            </ol>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-base">Google account access</h2>
            <p>
              When you connect Google Calendar, you sign in with Google OAuth 2.0 directly with
              Google. Scan2Cal requests only the minimum permissions needed: reading your calendar
              list and managing events. Your access token is kept in a signed, httpOnly session
              cookie for the duration of your session (maximum 7 days) and is never stored in a
              database or shared. Disconnecting removes the session immediately.
            </p>
            <p>
              Reviewed events are kept in your browser&apos;s sessionStorage while you work — they
              survive the Google sign-in redirect, then disappear when you close the tab.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-base">AI limitations</h2>
            <p>
              AI-extracted information can be wrong. Dates, times and locations must be reviewed by
              you before syncing — uncertain values are highlighted in the review screen. Scan2Cal
              never adds events to your calendar without your explicit confirmation.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-base">Settings</h2>
            <p>
              Your timezone, language, theme and reminder preferences are stored in your
              browser&apos;s localStorage only — on your device, nowhere else.
            </p>
          </section>

          <p className="text-xs text-surface-400">Last updated: December 2026</p>
        </div>

        <Link href="/settings" className="btn-secondary inline-flex">
          Back to settings
        </Link>
      </div>
    </AppShell>
  );
}
