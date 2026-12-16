import { Button } from "@/components/ui/Button";
import { ScanGlyph } from "@anna/components/ScanGlyph";
import { GoogleAuthAction } from "@anna/components/Controls";
import { useAppRouter, useGoogleSession } from "@anna/hooks/providers";
import { useScanWorkflow } from "@anna/hooks/useScanWorkflow";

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

export function HomePage() {
  const { navigate } = useAppRouter();
  const { account, accounts, loading, note } = useGoogleSession();
  const { events, history } = useScanWorkflow();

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
            <Button onClick={() => navigate("/scan")}>Upload a document</Button>
            <Button variant="secondary" onClick={() => navigate("/scan", { camera: true })}>
              Use camera
            </Button>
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
          <Button onClick={() => navigate("/review")}>Continue review</Button>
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
              {loading
                ? "Checking connection…"
                : account
                  ? `Connected as ${account.email}${accounts.length > 1 ? ` (+${accounts.length - 1} more)` : ""}`
                  : note || "Connect Google in Anna Settings → Authorizations when you’re ready to sync."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {account && <span className="chip bg-success/10 text-success">Connected</span>}
            <GoogleAuthAction compact />
          </div>
        </div>
      </section>

      {history.length > 0 && (
        <section className="card space-y-4 p-5 md:p-6" aria-labelledby="recent-syncs-title">
          <h2 id="recent-syncs-title" className="text-2xl font-semibold tracking-tight">Recent syncs</h2>
          <ul className="divide-y divide-surface-200 border-t border-surface-200">
            {history.slice(0, 5).map((item, idx) => (
              <li
                key={`${item.syncedAt}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-4 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-[17px] font-semibold leading-snug">
                    {item.titles.join(", ") || "Calendar sync"}
                  </p>
                  <p className="text-sm text-surface-400">
                    {new Date(item.syncedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-lg bg-[var(--success-soft)] px-2 py-1 text-xs font-medium text-success">
                    {item.added} added
                  </span>
                  {item.duplicates > 0 && (
                    <span className="rounded-lg bg-surface-100 px-2 py-1 text-xs font-medium text-surface-400">
                      {item.duplicates} skipped
                    </span>
                  )}
                  {item.failed > 0 && (
                    <span className="rounded-lg bg-[var(--danger-soft)] px-2 py-1 text-xs font-medium text-danger">
                      {item.failed} failed
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
