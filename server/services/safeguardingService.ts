/**
 * Safeguarding: reports of harassment, bullying, discrimination or abuse.
 *
 * The bylaws don't set a procedure, so this follows the President's ruling
 * (2026-12-24), built on bylaw 11.3.7 (the VPI selects the Code of Conduct
 * Committee) and 11.3.15-16 (the VPI is the first point of contact for
 * conflicts, then the Supervising Council):
 *
 *  1. A member or official reports a concern. It reaches the VPI and the
 *     Supervising Council (SupCo) together.
 *  2. The VPI or SupCo reviews it and can transfer it to the Code of Conduct
 *     Committee (COCC) to investigate.
 *  3. The COCC investigates and submits its findings.
 *  4. SupCo judges and records the decision. Serious cases can be referred on
 *     to the disciplinary process (bylaw 6.23).
 *
 * Reports are confidential. Only the VPI, SupCo and the super admin see every
 * report; COCC members see only reports transferred to the COCC. The reporter
 * sees their own report's stage and the messages sent to them, never the
 * internal notes. A reporter can stay anonymous: then no name is stored.
 *
 * Saved in the database (portal_snapshots) when DATABASE_URL is set, and in
 * .data/safeguarding-store.json (override with SAFEGUARDING_STORE_FILE).
 * Tests never touch the disk.
 */
import { registerSnapshotStore } from "./snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CONCERN_TYPES = ["harassment", "bullying", "discrimination", "abuse", "unsafe_event", "other"] as const;
export type ConcernType = (typeof CONCERN_TYPES)[number];

export const REPORT_STATUSES = ["received", "under_review", "with_cocc", "findings_submitted", "decided", "closed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const DECISIONS = ["upheld", "partly_upheld", "not_upheld", "referred_to_disciplinary"] as const;
export type Decision = (typeof DECISIONS)[number];

export type Actor = {
  id: number;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  officialPosition?: string | null;
};
export type Person = { userId: number; name: string; position?: string | null };
export type ReportEvent = { at: string; by: string; text: string };
export type Note = { at: string; by: Person; text: string };
export type ReporterMessage = { at: string; from: "handler" | "reporter"; byName: string; text: string };

export type SafeguardingReport = {
  id: number;
  number: string;
  type: ConcernType;
  description: string;
  whenWhere: string;
  peopleInvolved: string;
  urgent: boolean;
  anonymous: boolean;
  /** null when the reporter chose to stay anonymous. */
  reporter: (Person & { email: string | null }) | null;
  /** Kept even for anonymous reports so the reporter can follow their own report; never shown to handlers. */
  reporterAccountId: number;
  status: ReportStatus;
  acknowledgedBy: Person | null;
  transfer: { at: string; by: Person; brief: string } | null;
  findings: { at: string; by: Person; text: string; recommendation: string } | null;
  decision: { at: string; by: Person; decision: Decision; reasoning: string } | null;
  closure: { at: string; by: Person; note: string } | null;
  notes: Note[];
  messages: ReporterMessage[];
  events: ReportEvent[];
  createdAt: string;
  updatedAt: string;
};

type Store = { version: 1; nextId: number; reports: SafeguardingReport[]; coccMembers: Person[] };

const emptyStore = (): Store => ({ version: 1, nextId: 1, reports: [], coccMembers: [] });
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.SAFEGUARDING_STORE_FILE || path.resolve(MODULE_DIR, "..", "..", ".data", "safeguarding-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: Store = loadStore();
const saveToDatabase = registerSnapshotStore(
  "safeguarding",
  () => store,
  (saved: Partial<Store>) => {
    store = { ...emptyStore(), ...saved, version: 1 };
  }
);

function loadStore(): Store {
  if (!persistenceEnabled()) return emptyStore();
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    return { ...emptyStore(), ...(JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as Partial<Store>), version: 1 };
  } catch {
    return emptyStore();
  }
}

function save(): void {
  if (!persistenceEnabled()) return;
  saveToDatabase();
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_FILE);
  } catch {
    // Best effort; the in-memory store stays authoritative.
  }
}

export function resetSafeguardingStoreForTests(): void {
  store = emptyStore();
}

export class SafeguardingError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "BAD_REQUEST" | "FORBIDDEN" = "BAD_REQUEST") {
    super(message);
  }
}

// ── Who may do what ─────────────────────────────────────────────────────

/** VPI, Supervising Council and the super admin receive every report. */
export function isHandler(a: Actor): boolean {
  return a.role === "superadmin" || a.officialPosition === "vpi" || a.officialPosition === "supco";
}

/** SupCo judges (the super admin can stand in). */
export function isJudge(a: Actor): boolean {
  return a.role === "superadmin" || a.officialPosition === "supco";
}

/** The VPI selects the Code of Conduct Committee (bylaw 11.3.7). */
export function canManageCocc(a: Actor): boolean {
  return a.role === "superadmin" || a.officialPosition === "vpi";
}

export function isCoccMember(a: Actor): boolean {
  return store.coccMembers.some((m) => m.userId === a.id);
}

function canOpen(a: Actor, r: SafeguardingReport): boolean {
  if (isHandler(a)) return true;
  return isCoccMember(a) && r.transfer !== null;
}

// ── Helpers ─────────────────────────────────────────────────────────────

const now = () => new Date().toISOString();

function personOf(a: Actor): Person {
  return { userId: a.id, name: a.name || a.email || `User ${a.id}`, position: a.officialPosition ?? null };
}

function roleLabel(a: Actor): string {
  if (a.role === "superadmin") return "Super admin";
  if (a.officialPosition === "vpi") return "VPI";
  if (a.officialPosition === "supco") return "Supervising Council";
  if (isCoccMember(a)) return "COCC";
  return "Member";
}

function find(id: number): SafeguardingReport {
  const r = store.reports.find((x) => x.id === id);
  if (!r) throw new SafeguardingError("Report not found.", "NOT_FOUND");
  return r;
}

function touch(r: SafeguardingReport, by: string, text: string): void {
  const at = now();
  r.events.push({ at, by, text });
  r.updatedAt = at;
  save();
}

function requireText(value: string, what: string, min = 10): string {
  const t = (value ?? "").trim();
  if (t.length < min) throw new SafeguardingError(`Please write a little more for ${what}.`);
  return t;
}

// ── Reporting ───────────────────────────────────────────────────────────

export function submitReport(
  a: Actor,
  input: {
    type: ConcernType;
    description: string;
    whenWhere?: string;
    peopleInvolved?: string;
    urgent?: boolean;
    anonymous?: boolean;
  }
): { id: number; number: string } {
  if (!CONCERN_TYPES.includes(input.type)) throw new SafeguardingError("Choose what kind of concern this is.");
  const description = requireText(input.description, "what happened", 20);
  const at = now();
  const year = new Date().getFullYear();
  const id = store.nextId++;
  const sameYear = store.reports.filter((r) => r.number.startsWith(`SG-${year}-`)).length;
  const report: SafeguardingReport = {
    id,
    number: `SG-${year}-${String(sameYear + 1).padStart(4, "0")}`,
    type: input.type,
    description,
    whenWhere: (input.whenWhere ?? "").trim(),
    peopleInvolved: (input.peopleInvolved ?? "").trim(),
    urgent: Boolean(input.urgent),
    anonymous: Boolean(input.anonymous),
    reporter: input.anonymous ? null : { ...personOf(a), email: a.email ?? null },
    reporterAccountId: a.id,
    status: "received",
    acknowledgedBy: null,
    transfer: null,
    findings: null,
    decision: null,
    closure: null,
    notes: [],
    messages: [],
    events: [{ at, by: input.anonymous ? "Anonymous reporter" : "Reporter", text: "Report submitted" }],
    createdAt: at,
    updatedAt: at,
  };
  store.reports.push(report);
  save();
  return { id, number: report.number };
}

/** What the reporter sees: the stage, messages to them, the outcome in brief. Never notes or findings. */
export function myReports(a: Actor) {
  return store.reports
    .filter((r) => r.reporterAccountId === a.id)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .map((r) => ({
      id: r.id,
      number: r.number,
      type: r.type,
      urgent: r.urgent,
      anonymous: r.anonymous,
      status: r.status,
      stage: reporterStage(r),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      messages: r.messages,
      outcome: r.closure ? r.closure.note : null,
    }));
}

function reporterStage(r: SafeguardingReport): string {
  switch (r.status) {
    case "received":
      return "Received. The VPI and Supervising Council will review it.";
    case "under_review":
      return "Being reviewed by the VPI and Supervising Council.";
    case "with_cocc":
    case "findings_submitted":
      return "Being investigated by the Code of Conduct Committee.";
    case "decided":
      return "A decision has been made. You'll hear from us shortly.";
    case "closed":
      return "Closed.";
  }
}

export function reporterReply(a: Actor, id: number, text: string): void {
  const r = find(id);
  if (r.reporterAccountId !== a.id) throw new SafeguardingError("Report not found.", "NOT_FOUND");
  if (r.status === "closed") throw new SafeguardingError("This report is closed. Please submit a new one if something else has happened.");
  r.messages.push({ at: now(), from: "reporter", byName: r.anonymous ? "Anonymous reporter" : r.reporter?.name ?? "Reporter", text: requireText(text, "your message", 2) });
  touch(r, "Reporter", "Reporter sent a message");
}

// ── Handling ────────────────────────────────────────────────────────────

/** A report as officials see it; reporterAccountId is never included. */
function forHandler(r: SafeguardingReport) {
  const { reporterAccountId: _hidden, ...rest } = r;
  return rest;
}

export function listReportsFor(a: Actor, filter: { status?: ReportStatus } = {}) {
  return store.reports
    .filter((r) => canOpen(a, r))
    .filter((r) => !filter.status || r.status === filter.status)
    .sort((x, y) => Number(y.urgent) - Number(x.urgent) || y.createdAt.localeCompare(x.createdAt))
    .map((r) => ({
      id: r.id,
      number: r.number,
      type: r.type,
      urgent: r.urgent,
      anonymous: r.anonymous,
      status: r.status,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
}

export function getReport(a: Actor, id: number) {
  const r = find(id);
  if (!canOpen(a, r)) throw new SafeguardingError("Report not found.", "NOT_FOUND");
  return forHandler(r);
}

export function reportStats(a: Actor) {
  const reports = store.reports.filter((r) => canOpen(a, r));
  return {
    total: reports.length,
    open: reports.filter((r) => r.status !== "closed").length,
    urgentOpen: reports.filter((r) => r.urgent && r.status !== "closed").length,
    newReports: reports.filter((r) => r.status === "received").length,
    withCocc: reports.filter((r) => r.status === "with_cocc").length,
    awaitingDecision: reports.filter((r) => r.status === "findings_submitted").length,
  };
}

export function myRole(a: Actor) {
  return {
    handler: isHandler(a),
    judge: isJudge(a),
    cocc: isCoccMember(a),
    canManageCocc: canManageCocc(a),
    canOpenAny: isHandler(a) || isCoccMember(a),
  };
}

export function acknowledge(a: Actor, id: number): void {
  if (!isHandler(a)) throw new SafeguardingError("Only the VPI or Supervising Council can review reports.", "FORBIDDEN");
  const r = find(id);
  if (r.status !== "received") throw new SafeguardingError("This report is already being handled.");
  r.status = "under_review";
  r.acknowledgedBy = personOf(a);
  touch(r, roleLabel(a), "Report taken up for review");
}

export function addNote(a: Actor, id: number, text: string): void {
  const r = find(id);
  if (!canOpen(a, r)) throw new SafeguardingError("Report not found.", "NOT_FOUND");
  r.notes.push({ at: now(), by: personOf(a), text: requireText(text, "the note", 2) });
  touch(r, roleLabel(a), "Internal note added");
}

export function messageReporter(a: Actor, id: number, text: string): void {
  if (!isHandler(a)) throw new SafeguardingError("Only the VPI or Supervising Council can write to the reporter.", "FORBIDDEN");
  const r = find(id);
  r.messages.push({ at: now(), from: "handler", byName: roleLabel(a), text: requireText(text, "the message", 2) });
  touch(r, roleLabel(a), "Message sent to the reporter");
}

export function transferToCocc(a: Actor, id: number, brief: string): void {
  if (!isHandler(a)) throw new SafeguardingError("Only the VPI or Supervising Council can transfer a report.", "FORBIDDEN");
  if (store.coccMembers.length === 0) {
    throw new SafeguardingError("The Code of Conduct Committee has no members yet. The VPI adds them first.");
  }
  const r = find(id);
  if (r.status !== "received" && r.status !== "under_review") {
    throw new SafeguardingError("Only a report that hasn't gone to the COCC yet can be transferred.");
  }
  r.status = "with_cocc";
  r.acknowledgedBy ??= personOf(a);
  r.transfer = { at: now(), by: personOf(a), brief: requireText(brief, "what the COCC should look into") };
  touch(r, roleLabel(a), "Transferred to the Code of Conduct Committee");
}

export function submitFindings(a: Actor, id: number, input: { text: string; recommendation: string }): void {
  const r = find(id);
  if (!isCoccMember(a) && a.role !== "superadmin") {
    throw new SafeguardingError("Only Code of Conduct Committee members submit findings.", "FORBIDDEN");
  }
  if (r.status !== "with_cocc") throw new SafeguardingError("This report isn't with the COCC.");
  r.findings = {
    at: now(),
    by: personOf(a),
    text: requireText(input.text, "the findings", 20),
    recommendation: requireText(input.recommendation, "the recommendation", 5),
  };
  r.status = "findings_submitted";
  touch(r, "COCC", "Findings submitted to the Supervising Council");
}

export function decide(a: Actor, id: number, input: { decision: Decision; reasoning: string }): void {
  if (!isJudge(a)) throw new SafeguardingError("Only the Supervising Council judges safeguarding reports.", "FORBIDDEN");
  if (!DECISIONS.includes(input.decision)) throw new SafeguardingError("Choose a decision.");
  const r = find(id);
  if (r.status !== "findings_submitted" && r.status !== "under_review" && r.status !== "received") {
    throw new SafeguardingError(
      r.status === "with_cocc" ? "Wait for the COCC's findings before deciding." : "This report has already been decided."
    );
  }
  r.decision = { at: now(), by: personOf(a), decision: input.decision, reasoning: requireText(input.reasoning, "the reasoning") };
  r.status = "decided";
  touch(r, "Supervising Council", `Decision recorded: ${input.decision.replace(/_/g, " ")}`);
}

export function closeReport(a: Actor, id: number, note: string): void {
  if (!isHandler(a)) throw new SafeguardingError("Only the VPI or Supervising Council can close a report.", "FORBIDDEN");
  const r = find(id);
  if (r.status === "closed") throw new SafeguardingError("This report is already closed.");
  r.closure = { at: now(), by: personOf(a), note: requireText(note, "the outcome you'll share with the reporter", 5) };
  r.status = "closed";
  touch(r, roleLabel(a), "Report closed");
}

// ── Code of Conduct Committee membership ────────────────────────────────

export function listCocc(): Person[] {
  return [...store.coccMembers];
}

export function addCoccMember(a: Actor, person: Person): void {
  if (!canManageCocc(a)) throw new SafeguardingError("Only the VPI selects the Code of Conduct Committee.", "FORBIDDEN");
  if (store.coccMembers.some((m) => m.userId === person.userId)) throw new SafeguardingError("Already on the committee.");
  store.coccMembers.push(person);
  save();
}

export function removeCoccMember(a: Actor, userId: number): void {
  if (!canManageCocc(a)) throw new SafeguardingError("Only the VPI selects the Code of Conduct Committee.", "FORBIDDEN");
  store.coccMembers = store.coccMembers.filter((m) => m.userId !== userId);
  save();
}
