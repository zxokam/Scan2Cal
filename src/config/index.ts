export const APP_NAME = "Scan2Cal";
export const APP_TAGLINE = "Scan It. Schedule It.";
export const APP_SUBTITLE =
  "Turn timetables, deadlines and documents into calendar events in seconds.";

export interface IlmuConfig {
  apiKey: string;
  baseUrl: string;
  visionModel: string;
}

export function getIlmuConfig(): IlmuConfig {
  const apiKey = process.env.ILMU_API_KEY ?? "";
  const baseUrl = (process.env.ILMU_BASE_URL ?? "https://api.ilmu.ai/v1").replace(/\/+$/, "");
  const visionModel = process.env.ILMU_VISION_MODEL ?? "ilmu-vision-v1.3";
  return { apiKey, baseUrl, visionModel };
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getGoogleConfig(): GoogleConfig {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI ?? "",
  };
}

export function getAppUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function isIlmuConfigured(): boolean {
  return Boolean(process.env.ILMU_API_KEY);
}

export function isGoogleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI
  );
}

// ─── Upload limits (mirror ILMU Vision API constraints) ─────────────────────

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB per image (API: 20 MB)
export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB per PDF
export const MAX_REQUEST_BYTES = 24 * 1024 * 1024; // whole payload (API: 25 MB)
export const MAX_PDF_PAGES = 30;
export const MAX_IMAGES_PER_SCAN = 8;
export const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
export const ALLOWED_MIME = [...ALLOWED_IMAGE_MIME, "application/pdf"];

// ─── Rate limiting ──────────────────────────────────────────────────────────

export const RATE_LIMIT = {
  scan: { limit: 10, windowMs: 60_000 },
  sync: { limit: 10, windowMs: 60_000 },
  auth: { limit: 20, windowMs: 60_000 },
};

export const DEFAULT_TIMEZONE = "Asia/Kuala_Lumpur";

export const COMMON_TIMEZONES = [
  "Asia/Kuala_Lumpur",
  "Asia/Singapore",
  "Asia/Jakarta",
  "Asia/Kuching",
  "Australia/Sydney",
  "Europe/London",
  "America/New_York",
  "UTC",
];
