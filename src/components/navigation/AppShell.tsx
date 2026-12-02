"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ScanLine, CalendarCheck, Settings, CalendarPlus } from "lucide-react";
import { cn } from "@/utils/misc";

const NAV = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/scan", label: "Scan", icon: ScanLine },
  { href: "/review", label: "Review", icon: CalendarCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-surface-50/95 backdrop-blur border-t border-surface-200"
      aria-label="Main navigation"
    >
      <ul className="grid grid-cols-4">
        {NAV.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
                  active ? "text-accent" : "text-surface-400"
                )}
              >
                <item.icon className="w-5 h-5" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 z-40 flex-col border-r border-surface-200 bg-surface-50">
      <Link href="/home" className="flex items-center gap-2.5 px-5 h-16 shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/logos/logo-mark.svg"
          alt="Scan2Cal logo"
          className="w-8 h-8"
          width={32}
          height={32}
        />
        <span className="text-lg font-bold tracking-tight">Scan2Cal</span>
      </Link>
      <nav className="flex-1 px-3 space-y-1" aria-label="Main navigation">
        {NAV.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors",
                active
                  ? "bg-accent-soft text-accent"
                  : "text-slate-600 dark:text-slate-300 hover:bg-surface-100"
              )}
            >
              <item.icon className="w-5 h-5" aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-3">
        <Link href="/scan" className="btn-primary w-full">
          <CalendarPlus className="w-4 h-4" aria-hidden />
          New Scan
        </Link>
      </div>
    </aside>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <div className="md:pl-60 pb-16 md:pb-0 flex flex-col min-h-screen">
        <main className="flex-1">{children}</main>
        <footer className="py-6 text-center text-xs text-surface-400">
          Scan2Cal · Scan It. Schedule It.
        </footer>
      </div>
      <BottomNav />
    </div>
  );
}
