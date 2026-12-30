/**
 * Error log for troubleshooting: what failed, where, how often and when.
 *
 * Collects three sources:
 *   - server:  every log.error / log.fatal call (see errorSink in logger.ts)
 *   - request: API calls refused as invalid (procedure name and code only)
 *   - browser: page crashes and failed requests reported by the client
 *
 * Repeats are grouped, so one fault is one entry with a count. Each source is
 * capped separately: browser reports come from a public endpoint and must not
 * be able to push server errors out.
 *
 * Personal data does not belong here. Text is scrubbed before it is stored,
 * and nothing records who was signed in. Only the super admin can read it.
 */
import { createHash } from "node:crypto";
import { setErrorSink } from "../_core/logger";
import { registerSnapshotStore } from "./snapshotStore";

export const ERROR_SOURCES = ["server", "request", "browser"] as const;
export type ErrorSource = (typeof ERROR_SOURCES)[number];

export type ErrorEntry = {
  id: string;
  source: ErrorSource;
  /** Module, API procedure or page the error came from. */
  where: string;
  message: string;
  detail: string | null;
  count: number;
  firstSeen: string;
  lastSeen: string;
};

const MAX_PER_SOURCE = 150;
const SAVE_DELAY_MS = 3_000;

let entries: ErrorEntry[] = [];
let saveTimer: NodeJS.Timeout | null = null;

const saveToDatabase = registerSnapshotStore(
  "error-log",
  () => entries,
  (saved: ErrorEntry[]) => {
    // Keep anything recorded while the server was still starting.
    const early = entries;
    entries = Array.isArray(saved) ? saved : [];
    for (const e of early) merge(e);
  }
);

/** Remove personal data and secrets from free text. */
export function scrub(text: string, max: number): string {
  return text
    .slice(0, 20_000)
    // Drizzle appends the query's values, which can be a member's record.
    .replace(/\bparams:[^\n]*(?:\n(?!\s+at )[^\n]*)*/gi, "params: [removed]")
    .replace(/Duplicate entry '.*?' for key/gi, "Duplicate entry [removed] for key")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@/gi, "[credentials]@")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\/vote\/[^\s/?#"')]+/g, "/vote/[removed]")
    .replace(/\?[^\s"')]*=[^\s"')]*/g, "?[removed]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]")
    // CNIC and phone numbers, with or without separators.
    .replace(/\+?\d(?:[ -]?\d){9,}/g, "[number]")
    .slice(0, max);
}

function merge(entry: ErrorEntry): void {
  const known = entries.find(e => e.id === entry.id);
  if (known) {
    known.count += entry.count;
    if (entry.lastSeen > known.lastSeen) known.lastSeen = entry.lastSeen;
    if (entry.firstSeen < known.firstSeen) known.firstSeen = entry.firstSeen;
    known.detail = entry.detail ?? known.detail;
    return;
  }
  entries.push(entry);
  const same = entries.filter(e => e.source === entry.source);
  if (same.length > MAX_PER_SOURCE) {
    const oldest = same.reduce((a, b) => (b.lastSeen < a.lastSeen ? b : a));
    entries = entries.filter(e => e !== oldest);
  }
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveToDatabase();
  }, SAVE_DELAY_MS);
  saveTimer.unref();
}

export function recordError(input: {
  source: ErrorSource;
  where: string;
  message: string;
  detail?: string | null;
}): void {
  const where = scrub(input.where, 200) || "unknown";
  const message = scrub(input.message, 500) || "Unknown error";
  const now = new Date().toISOString();
  const id = createHash("sha256")
    // Digits differ between repeats of one fault (ids, timings).
    .update(`${input.source}|${where}|${message.replace(/\d+/g, "#")}`)
    .digest("hex")
    .slice(0, 12);
  merge({
    id,
    source: input.source,
    where,
    message,
    detail: input.detail ? scrub(input.detail, 2_000) : null,
    count: 1,
    firstSeen: now,
    lastSeen: now,
  });
  // A failed save is itself logged. Saving again for that entry would repeat
  // the failure without the store's retry delay, so it waits for the next save.
  if (where !== "SnapshotStore") scheduleSave();
}

/** Newest first. */
export function listErrors(): ErrorEntry[] {
  return [...entries].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

export function clearErrors(): void {
  entries = [];
  saveToDatabase();
}

/** Which settings the host has provided. Names and yes/no only, never values. */
export function settingsCheck(): { name: string; set: boolean; neededFor: string }[] {
  const has = (...names: string[]) => names.every(n => Boolean(process.env[n]?.trim()));
  return [
    { name: "NODE_ENV=production", set: process.env.NODE_ENV === "production", neededFor: "Live mode" },
    { name: "DATABASE_URL", set: has("DATABASE_URL"), neededFor: "Saving any records" },
    { name: "JWT_SECRET", set: has("JWT_SECRET"), neededFor: "Signing in" },
    { name: "PORTAL_BASE_URL", set: has("PORTAL_BASE_URL"), neededFor: "Links in emails" },
    { name: "SUPER_ADMIN_EMAIL", set: has("SUPER_ADMIN_EMAIL"), neededFor: "Super admin account" },
    { name: "SMTP_HOST, SMTP_USER, SMTP_PASSWORD", set: has("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"), neededFor: "Sending email" },
    {
      name: "S3_ENDPOINT, S3_BUCKET, S3 keys",
      set: has("S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"),
      neededFor: "File uploads",
    },
    { name: "ELECTION_SECRET", set: has("ELECTION_SECRET"), neededFor: "Elections" },
    { name: "MEMBERSHIP_LETTER_TEMPLATE", set: has("MEMBERSHIP_LETTER_TEMPLATE"), neededFor: "Membership letters" },
  ];
}

function describe(err: unknown): { message: string; detail: string | null } {
  if (!(err instanceof Error)) return { message: typeof err === "string" ? err : "", detail: null };
  const cause = err.cause instanceof Error ? err.cause : null;
  const code = (err as { code?: unknown }).code;
  return {
    message: [typeof code === "string" ? `[${code}]` : "", err.message, cause ? `(cause: ${cause.message})` : ""]
      .filter(Boolean)
      .join(" "),
    detail: [err.stack, cause?.stack && `Caused by: ${cause.stack}`].filter(Boolean).join("\n") || null,
  };
}

setErrorSink((module, fields, text) => {
  const { message, detail } = describe(fields.err ?? fields.error);
  recordError({
    source: "server",
    where: typeof fields.path === "string" && fields.path ? fields.path : module,
    message: [text, message].filter(Boolean).join(": "),
    detail,
  });
});

/** TEST-ONLY */
export function resetErrorLogForTests(): void {
  entries = [];
}
