import { Button } from "@/components/ui/Button";
import { useAppRouter } from "@anna/hooks/providers";

export function PrivacyPage() {
  const { navigate } = useAppRouter();

  return (
    <div className="page-wrap space-y-6 sm:space-y-8">
      <header className="space-y-2">
        <h1 className="page-title">Privacy policy</h1>
        <p className="text-surface-400">How Scan2Cal handles your documents and calendar access.</p>
      </header>

      <article className="card divide-y divide-surface-200 px-4 text-sm leading-relaxed text-surface-400 sm:px-7">
        <section className="space-y-2 py-5">
          <h2 className="text-[17px] font-semibold text-[color:var(--ink)]">What we collect</h2>
          <p>
            Scan2Cal has no separate user accounts or external database. It runs inside Anna&apos;s platform environment and does not send your documents, events, or tokens to any external developer-hosted server.
          </p>
        </section>

        <section className="space-y-2 py-5">
          <h2 className="text-[17px] font-semibold text-[color:var(--ink)]">How uploaded documents are processed</h2>
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>Cropping, rotation, and conversion of PDFs to images happen locally in your browser.</li>
            <li>Page images, language, and time zone are sent through Anna&apos;s native AI vision model on your own Anna credits to extract event details.</li>
            <li>Source images are not stored — only the extracted event drafts are kept so you can review them before syncing.</li>
          </ol>
        </section>

        <section className="space-y-2 py-5">
          <h2 className="text-[17px] font-semibold text-[color:var(--ink)]">Google account access</h2>
          <p>
            Google Calendar access is managed centrally through Anna (Settings → Authorizations → Google). Refresh tokens stay encrypted inside Anna; Scan2Cal requests short-lived access tokens only when listing calendars or syncing events you confirm.
          </p>
        </section>

        <section className="space-y-2 py-5">
          <h2 className="text-[17px] font-semibold text-[color:var(--ink)]">AI limitations</h2>
          <p>
            Review dates, times, and locations before syncing. Uncertain information is highlighted. Scan2Cal requires your confirmation before it adds events.
          </p>
        </section>

        <section className="space-y-2 py-5">
          <h2 className="text-[17px] font-semibold text-[color:var(--ink)]">Settings and storage</h2>
          <p>
            Your time zone, language, theme, reminder preferences, active event draft, and recent sync summaries are saved in your private per-App Anna Persistent Storage bucket.
          </p>
        </section>

        <p className="py-4 text-xs">Last updated: December 2026</p>
      </article>

      <Button variant="secondary" onClick={() => navigate("/settings")}>
        Back to settings
      </Button>
    </div>
  );
}
