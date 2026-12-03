import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import "../styles/globals.css";
import { AppProviders } from "@/components/layout/AppProviders";

const roboto = Roboto({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-roboto",
});

export const metadata: Metadata = {
  title: "Scan2Cal — Scan It. Schedule It.",
  description:
    "Turn timetables, deadlines and documents into Google Calendar events in seconds.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/assets/logos/favicon.svg", type: "image/svg+xml" },
      { url: "/assets/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/assets/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111319" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

// Runs before first paint so the correct theme class is on <html> from the
// first frame — otherwise dark-mode users get a white flash on every load.
const themeInitScript = `
(function () {
  try {
    var theme = "system";
    var raw = localStorage.getItem("s2c_settings");
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && (parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system")) {
        theme = parsed.theme;
      }
    }
    var dark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.classList.toggle("light", !dark);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className="light">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className={`${roboto.variable} font-sans`}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
