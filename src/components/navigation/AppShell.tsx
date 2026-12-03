"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/utils/misc";

const NAV = [
  { href: "/home", label: "Home" },
  { href: "/scan", label: "Scan" },
  { href: "/review", label: "Review" },
  { href: "/settings", label: "Settings" },
];

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main navigation"
      className={mobile ? "mobile-dock md:hidden" : "hidden md:block"}
    >
      <ul className={mobile ? "grid grid-cols-4 gap-1 rounded-xl border border-surface-200 p-2" : "flex gap-2"}>
        {NAV.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href} className="min-w-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  active ? "btn-quiet" : "btn-secondary",
                  mobile && "w-full px-1"
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <a href="#main-content" className="btn-primary sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60]">
        Skip to content
      </a>
      <header className="bg-surface-50">
        <div className="site-width flex min-h-[72px] items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]">
          <Link href="/home" className="flex w-fit items-center gap-2 rounded-lg text-[17px] font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/logos/logo-mark.svg" alt="" width={32} height={32} />
            Scan2Cal
          </Link>
          <Navigation />
          <Link href="/scan" className="btn-primary justify-self-end">
            New scan
          </Link>
        </div>
      </header>
      <main id="main-content" className="flex-1" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-width flex items-center justify-between gap-4 pb-8 pt-6 text-[13px] font-semibold text-surface-400">
        <span>Scan2Cal</span>
        {pathname === "/privacy" ? <span>Privacy policy</span> : (
          <Link href="/privacy" className="btn-quiet">Privacy</Link>
        )}
      </footer>
      <Navigation mobile />
    </div>
  );
}
