import { cn } from "@/utils/misc";
import { useAppRouter, type AppRoute } from "@anna/hooks/providers";

const NAV: { route: AppRoute; label: string }[] = [
  { route: "/home", label: "Home" },
  { route: "/scan", label: "Scan" },
  { route: "/review", label: "Review" },
  { route: "/settings", label: "Settings" },
];

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const { route, navigate } = useAppRouter();

  return (
    <nav
      aria-label="Main navigation"
      className={mobile ? "mobile-dock md:hidden" : "hidden md:block"}
    >
      <ul className={mobile ? "grid grid-cols-4 gap-1 rounded-xl border border-surface-200 p-2" : "flex gap-2"}>
        {NAV.map(({ route: target, label }) => {
          const active = route === target;
          return (
            <li key={target} className="min-w-0">
              <button
                type="button"
                onClick={() => navigate(target)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  active ? "btn-quiet" : "btn-secondary",
                  mobile && "w-full px-1"
                )}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { route, navigate } = useAppRouter();

  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <a href="#main-content" className="btn-primary sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60]">
        Skip to content
      </a>
      <header className="anna-header bg-surface-50">
        <div className="site-width flex min-h-[72px] items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]">
          <button
            type="button"
            onClick={() => navigate("/home")}
            className="flex w-fit items-center gap-2 rounded-lg text-[17px] font-semibold"
          >
            <img src="./assets/logos/logo-mark.svg" alt="" width={32} height={32} />
            <span>Scan2Cal</span>
          </button>
          <Navigation />
          <button
            type="button"
            onClick={() => navigate("/scan")}
            className="btn-primary justify-self-end"
          >
            New scan
          </button>
        </div>
      </header>
      <main id="main-content" className="flex-1" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-width flex items-center justify-between gap-4 pb-8 pt-6 text-[13px] font-semibold text-surface-400">
        <span>Scan2Cal</span>
        {route === "/privacy" ? (
          <span>Privacy policy</span>
        ) : (
          <button type="button" onClick={() => navigate("/privacy")} className="btn-quiet">
            Privacy
          </button>
        )}
      </footer>
      <Navigation mobile />
    </div>
  );
}
