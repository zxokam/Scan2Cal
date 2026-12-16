export const APP_NAME = "Scan2Cal";
export const APP_TAGLINE = "Scan It. Schedule It.";
export const APP_SUBTITLE =
  "Turn timetables, deadlines and documents into calendar events in seconds.";

// ─── Upload limits (Anna native Vision accepts up to 20 MB per image) ────────

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB per image
export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB per PDF
export const MAX_PDF_PAGES = 30;
export const MAX_IMAGES_PER_SCAN = 8;
export const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
export const ALLOWED_MIME = [...ALLOWED_IMAGE_MIME, "application/pdf"];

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
