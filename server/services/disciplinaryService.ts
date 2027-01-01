/**
 * Disciplinary cases, following bylaw 6.23 (Termination of Membership),
 * 6.22 (actions for breaking regulations) and 7.7.6.2 (written notice and at
 * least seven days to explain before any decision):
 *
 *  1. A written complaint reaches the President or the Supervising Council.
 *  2. The President issues a show-cause notice; the member has at least
 *     7 days to respond, and can respond from their own portal.
 *  3. The President sets up a 3-member Judging Panel of uninvolved Supervising
 *     Council, Executive Board and National Officers, with 7 working days.
 *  4. The panel hears both sides and decides (2 of 3 agreeing). The decision
 *     is forwarded to the President for implementation.
 *  5. Expulsion additionally needs a 2/3 majority of the EBTO (6.23.1).
 *
 * Case files are confidential: only the President, the Supervising Council
 * (and the super admin) and that case's panel can open them. The member sees
 * their notice, their response and the final outcome, not the deliberations.
 *
 * File-backed (.data/disciplinary-store.json, override with
 * DISCIPLINARY_STORE_FILE). Tests never touch the disk.
 */
import { registerSnapshotStore } from "./snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CASE_CATEGORIES = ["misconduct", "bylaws_breach", "harm_to_association", "misuse_of_name", "other"] as const;
export type CaseCategory = (typeof CASE_CATEGORIES)[number];

export const OUTCOMES = ["no_action", "warning", "withhold_certificates", "deny_opportunities", "expulsion"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export type CaseStatus =
  | "complaint_received"
  | "notice_issued"
  | "panel_hearing"
  | "decided"
  | "implemented"
  | "dismissed";

export type Person = { userId: number; name: string; position?: string | null };

export type CaseEvent = { at: string; by: string; text: string };

export type DisciplinaryCase = {
  id: number;
  number: string;
  respondent: { userId: number; name: string; membershipId: string | null; localCouncil: string | null };
  complainant: { kind: "member" | "official" | "organisation"; name: string };
  category: CaseCategory;
  allegation: string;
  recordedBy: Person;
  status: CaseStatus;
  notice: { text: string; issuedAt: string; respondBy: string; issuedBy: Person } | null;
  response: { text: string; at: string } | null;
  panel: { members: Person[]; formedAt: string; decideBy: string; formedBy: Person } | null;
  votes: Array<{ member: Person; outcome: Outcome; reasoning: string; at: string }>;
  decision: { outcome: Outcome; reasoning: string; at: string } | null;
  expulsionVote: { inFavour: number; total: number; carried: boolean; at: string } | null;
  implementation: { note: string; at: string; by: Person } | null;
  events: CaseEvent[];
  createdAt: string;
  updatedAt: string;
};

type Store = { version: 1; nextId: number; cases: DisciplinaryCase[] };

const emptyStore = (): Store => ({ version: 1, nextId: 1, cases: [] });
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.DISCIPLINARY_STORE_FILE || path.resolve(MODULE_DIR, "..", "..", ".data", "disciplinary-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: Store = loadStore();
const saveToDatabase = registerSnapshotStore(
  "disciplinary",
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

export function resetDisciplinaryStoreForTests(): void {
  store = emptyStore();
}

export class DisciplinaryError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "BAD_REQUEST" | "FORBIDDEN" = "BAD_REQUEST") {
    super(message);
  }
}

// ── Who may do what ─────────────────────────────────────────────────────

export type Actor = { id: number; name?: string | null; email?: string | null; role?: string | null; officialPosition?: string | null };

/** The President, the Supervising Council and the super admin manage cases. */
export function canManageCases(a: Actor): boolean {
  return a.role === "superadmin" || a.officialPosition === "president" || a.officialPosition === "supco";
}

/** Only the President (or the super admin standing in) issues notices, forms panels and implements. */
export function isPresident(a: Actor): boolean {
  return a.role === "superadmin" || a.officialPosition === "president";
}

/** Panel seats: Supervising Council, Executive Board (not the President) and National Officers. */
const PANEL_POSITIONS = new Set(["supco", "vpi", "vpe", "vpa", "vpcb", "vpm", "vpf", "vpprc", "npo", "norp", "nora", "nome", "nore", "neo", "nowa"]);
export function isPanelEligiblePosition(position: string | null | undefined): boolean {
  return Boolean(position && PANEL_POSITIONS.has(position));
}

const now = () => new Date().toISOString();
const nameOf = (a: Actor) => a.name?.trim() || a.email || `User ${a.id}`;
const person = (a: Actor): Person => ({ userId: a.id, name: nameOf(a), position: a.officialPosition ?? null });
const clean = (s: string | undefined, max: number) => (s ?? "").trim().slice(0, max);

function onPanel(c: DisciplinaryCase, userId: number) {
  return Boolean(c.panel?.members.some((m) => m.userId === userId));
}

export function canOpenCase(a: Actor, c: DisciplinaryCase): boolean {
  return canManageCases(a) || onPanel(c, a.id);
}

function find(id: number): DisciplinaryCase {
  const c = store.cases.find((x) => x.id === id);
  if (!c) throw new DisciplinaryError("Case not found.", "NOT_FOUND");
  return c;
}

function getFor(a: Actor, id: number): DisciplinaryCase {
  const c = find(id);
  if (!canOpenCase(a, c)) throw new DisciplinaryError("This case file is confidential.", "FORBIDDEN");
  return c;
}

function log(c: DisciplinaryCase, by: string, text: string) {
  c.events.push({ at: now(), by, text });
  c.updatedAt = now();
}

/** Add n working days (Monday to Friday). */
export function addWorkingDays(from: Date, n: number): Date {
  const d = new Date(from);
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) left -= 1;
  }
  return d;
}

// ── Steps ───────────────────────────────────────────────────────────────

export function recordComplaint(
  official: Actor,
  input: {
    respondent: { userId: number; name: string; membershipId: string | null; localCouncil: string | null };
    complainant: { kind: "member" | "official" | "organisation"; name: string };
    category: CaseCategory;
    allegation: string;
  }
) {
  if (!canManageCases(official)) {
    throw new DisciplinaryError("Complaints go to the President or the Supervising Council (bylaw 6.23.2).", "FORBIDDEN");
  }
  const allegation = clean(input.allegation, 5000);
  if (allegation.length < 20) throw new DisciplinaryError("Describe the complaint in writing (bylaw 6.23.2).");
  const complainantName = clean(input.complainant.name, 160);
  if (complainantName.length < 2) throw new DisciplinaryError("Say who made the complaint.");
  const at = new Date();
  const year = at.getFullYear();
  const seq = store.cases.filter((c) => c.number.startsWith(`DC-${year}-`)).length + 1;
  const c: DisciplinaryCase = {
    id: store.nextId++,
    number: `DC-${year}-${String(seq).padStart(4, "0")}`,
    respondent: input.respondent,
    complainant: { kind: input.complainant.kind, name: complainantName },
    category: input.category,
    allegation,
    recordedBy: person(official),
    status: "complaint_received",
    notice: null,
    response: null,
    panel: null,
    votes: [],
    decision: null,
    expulsionVote: null,
    implementation: null,
    events: [],
    createdAt: at.toISOString(),
    updatedAt: at.toISOString(),
  };
  log(c, nameOf(official), "Written complaint recorded.");
  store.cases.push(c);
  save();
  return c;
}

export function issueNotice(official: Actor, id: number, input: { text: string; days?: number }) {
  const c = getFor(official, id);
  if (!isPresident(official)) throw new DisciplinaryError("The President issues the show-cause notice (bylaw 6.23.2a).", "FORBIDDEN");
  if (c.status !== "complaint_received") throw new DisciplinaryError("A notice has already been issued.");
  const text = clean(input.text, 5000);
  if (text.length < 20) throw new DisciplinaryError("Write the notice: what the member is accused of and how to respond.");
  const days = Math.max(7, Math.floor(input.days ?? 7));
  const issued = new Date();
  const respondBy = new Date(issued.getTime() + days * 24 * 60 * 60 * 1000);
  c.notice = { text, issuedAt: issued.toISOString(), respondBy: respondBy.toISOString(), issuedBy: person(official) };
  c.status = "notice_issued";
  log(c, nameOf(official), `Show-cause notice issued; reply due within ${days} days.`);
  save();
  return c;
}

/** The member's own reply to their notice. */
export function respondToNotice(member: { id: number }, id: number, text: string) {
  const c = find(id);
  if (c.respondent.userId !== member.id) throw new DisciplinaryError("Notice not found.", "NOT_FOUND");
  if (c.status !== "notice_issued" && c.status !== "panel_hearing") {
    throw new DisciplinaryError("This notice is no longer open for a response.");
  }
  if (c.response) throw new DisciplinaryError("You have already responded.");
  const body = clean(text, 10000);
  if (body.length < 10) throw new DisciplinaryError("Please write your explanation.");
  c.response = { text: body, at: now() };
  log(c, c.respondent.name, "Member's explanation received.");
  save();
  return c;
}

export function formPanel(official: Actor, id: number, members: Actor[]) {
  const c = getFor(official, id);
  if (!isPresident(official)) throw new DisciplinaryError("The President sets up the Judging Panel (bylaw 6.23.2b).", "FORBIDDEN");
  if (c.status !== "notice_issued") throw new DisciplinaryError("Issue the show-cause notice first.");
  if (!c.response && c.notice && new Date(c.notice.respondBy) > new Date()) {
    throw new DisciplinaryError("The member still has time to respond. Form the panel once they reply or the deadline passes.");
  }
  const ids = new Set(members.map((m) => m.id));
  if (members.length !== 3 || ids.size !== 3) throw new DisciplinaryError("The Judging Panel has exactly 3 members.");
  for (const m of members) {
    if (!isPanelEligiblePosition(m.officialPosition)) {
      throw new DisciplinaryError(`${nameOf(m)} is not a Supervising Council, Executive Board or National Officer member.`);
    }
    if (m.id === official.id || m.id === c.respondent.userId || m.id === c.recordedBy.userId || nameOf(m) === c.complainant.name) {
      throw new DisciplinaryError(`${nameOf(m)} is involved in this case and can't sit on the panel.`);
    }
  }
  const formed = new Date();
  c.panel = {
    members: members.map(person),
    formedAt: formed.toISOString(),
    decideBy: addWorkingDays(formed, 7).toISOString(),
    formedBy: person(official),
  };
  c.status = "panel_hearing";
  log(c, nameOf(official), `Judging Panel formed: ${c.panel.members.map((m) => m.name).join(", ")}. Decision due within 7 working days.`);
  save();
  return c;
}

/** A panel member's decision. Two of three agreeing decides the case. */
export function castPanelVote(official: Actor, id: number, input: { outcome: Outcome; reasoning: string }) {
  const c = getFor(official, id);
  if (c.status !== "panel_hearing" || !c.panel) throw new DisciplinaryError("The panel isn't hearing this case.");
  if (!onPanel(c, official.id)) throw new DisciplinaryError("Only the Judging Panel decides the case.", "FORBIDDEN");
  const reasoning = clean(input.reasoning, 5000);
  if (reasoning.length < 20) throw new DisciplinaryError("Give the reasons for your decision, having heard both sides.");
  c.votes = c.votes.filter((v) => v.member.userId !== official.id);
  c.votes.push({ member: person(official), outcome: input.outcome, reasoning, at: now() });
  log(c, nameOf(official), "Panel member recorded a decision.");
  const tally = new Map<Outcome, number>();
  for (const v of c.votes) tally.set(v.outcome, (tally.get(v.outcome) ?? 0) + 1);
  const agreed = Array.from(tally.entries()).find(([, n]) => n >= 2);
  if (agreed) {
    const [outcome] = agreed;
    c.decision = {
      outcome,
      reasoning: c.votes.filter((v) => v.outcome === outcome).map((v) => `${v.member.name}: ${v.reasoning}`).join("\n\n"),
      at: now(),
    };
    c.status = "decided";
    log(c, "Judging Panel", `Panel decided: ${outcome.replace(/_/g, " ")}. Forwarded to the President for implementation.`);
  }
  save();
  return c;
}

/** Expulsion needs a 2/3 majority of the EBTO (bylaw 6.23.1). */
export function recordExpulsionVote(official: Actor, id: number, input: { inFavour: number; total: number }) {
  const c = getFor(official, id);
  if (!isPresident(official)) throw new DisciplinaryError("The President records the EBTO vote.", "FORBIDDEN");
  if (c.status !== "decided" || c.decision?.outcome !== "expulsion") throw new DisciplinaryError("Only a panel decision to expel goes to an EBTO vote.");
  const total = Math.floor(input.total), inFavour = Math.floor(input.inFavour);
  if (total < 3 || inFavour < 0 || inFavour > total) throw new DisciplinaryError("Enter the votes in favour and the number of EBTO members voting.");
  const carried = inFavour * 3 >= total * 2;
  c.expulsionVote = { inFavour, total, carried, at: now() };
  log(c, nameOf(official), `EBTO vote on expulsion: ${inFavour} of ${total}, ${carried ? "carried (2/3 reached)" : "not carried"}.`);
  save();
  return c;
}

export function implementDecision(official: Actor, id: number, note: string) {
  const c = getFor(official, id);
  if (!isPresident(official)) throw new DisciplinaryError("The President implements the panel's decision (bylaw 6.23.3).", "FORBIDDEN");
  if (c.status !== "decided" || !c.decision) throw new DisciplinaryError("There is no decision to implement yet.");
  if (c.decision.outcome === "expulsion" && !c.expulsionVote) {
    throw new DisciplinaryError("Expulsion needs a 2/3 EBTO vote first (bylaw 6.23.1).");
  }
  const text = clean(note, 2000);
  if (text.length < 5) throw new DisciplinaryError("Note how the decision was implemented.");
  c.implementation = { note: text, at: now(), by: person(official) };
  c.status = "implemented";
  const expelled = c.decision.outcome === "expulsion" && c.expulsionVote?.carried;
  log(c, nameOf(official), expelled ? "Expulsion implemented." : "Decision implemented.");
  save();
  return c;
}

export function dismissCase(official: Actor, id: number, reason: string) {
  const c = getFor(official, id);
  if (!isPresident(official)) throw new DisciplinaryError("The President dismisses a complaint.", "FORBIDDEN");
  if (c.status === "implemented" || c.status === "dismissed") throw new DisciplinaryError("This case is already closed.");
  const text = clean(reason, 2000);
  if (text.length < 10) throw new DisciplinaryError("Give the reason for dismissing the complaint.");
  c.status = "dismissed";
  c.implementation = { note: text, at: now(), by: person(official) };
  log(c, nameOf(official), "Complaint dismissed.");
  save();
  return c;
}

// ── Reading ─────────────────────────────────────────────────────────────

export function listCasesFor(a: Actor) {
  return store.cases
    .filter((c) => canOpenCase(a, c))
    .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
}

export function getCaseFor(a: Actor, id: number) {
  return getFor(a, id);
}

export function caseStats(a: Actor) {
  const cases = listCasesFor(a);
  const at = new Date();
  return {
    open: cases.filter((c) => !["implemented", "dismissed"].includes(c.status)).length,
    awaitingResponse: cases.filter((c) => c.status === "notice_issued" && !c.response).length,
    withPanel: cases.filter((c) => c.status === "panel_hearing").length,
    panelOverdue: cases.filter((c) => c.status === "panel_hearing" && c.panel && new Date(c.panel.decideBy) < at).length,
    toImplement: cases.filter((c) => c.status === "decided").length,
  };
}

/** Whether a member has had disciplinary action taken (election eligibility, 13.3 l). */
export function hasDisciplinaryAction(userId: number): boolean {
  return store.cases.some(
    (c) => c.respondent.userId === userId && c.status === "implemented" && c.decision && c.decision.outcome !== "no_action"
  );
}

/** What the member sees: their notice, their reply and the outcome. No deliberations. */
export function myNotices(userId: number) {
  return store.cases
    .filter((c) => c.respondent.userId === userId && c.notice)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .map((c) => ({
      id: c.id,
      number: c.number,
      notice: c.notice!.text,
      issuedAt: c.notice!.issuedAt,
      respondBy: c.notice!.respondBy,
      response: c.response,
      canRespond: !c.response && (c.status === "notice_issued" || c.status === "panel_hearing"),
      stage:
        c.status === "implemented" || c.status === "dismissed"
          ? "closed"
          : c.status === "decided"
            ? "decided"
            : c.status === "panel_hearing"
              ? "with the Judging Panel"
              : c.response
                ? "reply received"
                : "awaiting your response",
      outcome: c.status === "implemented" ? c.decision?.outcome ?? null : c.status === "dismissed" ? "dismissed" : null,
    }));
}

/** A member's own cases, from the day a notice was issued. Before that nobody has told the member. */
export function memberCases(userId: number) {
  return myNotices(userId).map(({ id, number, issuedAt, stage, outcome }) => ({ id, number, issuedAt, stage, outcome }));
}

/** The same cases, only those this official may open. */
export const memberCasesFor = (a: Actor, userId: number) => memberCases(userId).filter((c) => canOpenCase(a, find(c.id)));
