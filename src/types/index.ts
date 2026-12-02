// ─── Core domain types shared across the app ────────────────────────────────

export type EventCategory =
  | "class"
  | "assignment"
  | "exam"
  | "event"
  | "meeting"
  | "work"
  | "appointment"
  | "other";

export type RecurrenceFreq = "weekly" | "daily" | "monthly";
export type WeekdayNum = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface RecurrenceRule {
  freq: RecurrenceFreq;
  /** Comma-separated weekday numbers when freq = weekly. Empty = same weekday as date. */
  byDay?: WeekdayNum[];
  /** Inclusive end date YYYY-MM-DD (semester end). Null = not yet known; never synced indefinitely. */
  until: string | null;
  /** ISO dates to skip (semester breaks, public holidays). */
  excludedDates: string[];
}

export type ReminderOffset =
  | 5
  | 15
  | 30
  | 60
  | 1440
  | 4320
  | 10080;

export interface Reminder {
  minutes: number;
  /** Google only allows at most 5 reminders per event. */
  method: "notification" | "email";
}

export interface CalendarEvent {
  id: string;
  title: string;
  subject?: string;
  subjectCode?: string;
  /** ISO date YYYY-MM-DD */
  date: string | null;
  startTime: string | null; // "HH:MM"
  endTime: string | null; // "HH:MM"
  deadline?: string | null; // ISO datetime for deadlines
  location?: string;
  description?: string;
  organizer?: string;
  category: EventCategory;
  colorId?: string;
  reminders: Reminder[];
  recurrence?: RecurrenceRule | null;
  /** Fields the AI flagged as guessed or missing; user must confirm. */
  uncertainFields: string[];
  selected: boolean;
}

export type ScanSource =
  | "camera"
  | "upload-image"
  | "upload-pdf"
  | "screenshot";

export interface ScanDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface ScanResult {
  events: CalendarEvent[];
  language: "en" | "ms";
  documentTypeHint?: string;
  notes?: string[];
}

// ─── Settings ───────────────────────────────────────────────────────────────

export type ThemeMode = "light" | "dark" | "system";

export interface UserSettings {
  timezone: string;
  language: "en" | "ms";
  theme: ThemeMode;
  defaultCalendarId: string | null;
  defaultReminders: number[]; // minutes before
}

// ─── Google session ─────────────────────────────────────────────────────────

export interface GoogleAccount {
  email: string;
  name?: string;
  picture?: string;
}

export interface CalendarListEntry {
  id: string;
  summary: string;
  primary?: boolean;
  colorId?: string;
  accessRole?: string;
}

export type SyncStatus = "pending" | "success" | "error" | "duplicate" | "conflict";

export interface SyncResultItem {
  eventId: string;
  title: string;
  status: SyncStatus;
  message?: string;
  calendarLink?: string;
}

// ─── Shared constants ───────────────────────────────────────────────────────

export const EVENT_COLORS: Record<string, { label: string; hex: string }> = {
  tomato: { label: "Tomato", hex: "#D50000" },
  flamingo: { label: "Flamingo", hex: "#E67C73" },
  tangerine: { label: "Tangerine", hex: "#F4511E" },
  banana: { label: "Banana", hex: "#F6BF26" },
  sage: { label: "Sage", hex: "#33B679" },
  basil: { label: "Basil", hex: "#0B8043" },
  peacock: { label: "Peacock", hex: "#039BE5" },
  blueberry: { label: "Blueberry", hex: "#3F51B5" },
  lavender: { label: "Lavender", hex: "#7986CB" },
  grape: { label: "Grape", hex: "#8E24AA" },
  graphite: { label: "Graphite", hex: "#616161" },
};

export const REMINDER_CHOICES: { minutes: ReminderOffset; label: string }[] = [
  { minutes: 5, label: "5 minutes before" },
  { minutes: 15, label: "15 minutes before" },
  { minutes: 30, label: "30 minutes before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 1440, label: "1 day before" },
  { minutes: 4320, label: "3 days before" },
  { minutes: 10080, label: "1 week before" },
];

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  class: "Class / Lecture",
  assignment: "Assignment",
  exam: "Exam",
  event: "Event",
  meeting: "Meeting",
  work: "Work",
  appointment: "Appointment",
  other: "Other",
};

export const MAX_REMINDERS_PER_EVENT = 5;
