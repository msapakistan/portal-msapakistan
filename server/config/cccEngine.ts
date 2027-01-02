/**
 * CCC (Constitution Credential Committee) engine.
 *
 * Ported from the CCC Base44 app: bylaws library, AI validation of
 * submissions against the bylaws, the NGA session lifecycle
 * (scheduled -> active -> concluded), voter rosters, one voting link per
 * Local Council, plenary motions and ballots, saved vote records and minutes.
 *
 * Storage: an in-memory store snapshotted to `.data/ccc-store.json`
 * (override with CCC_STORE_FILE). Tests never touch the disk.
 */

import { registerSnapshotStore } from "../services/snapshotStore";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  MAJORITIES,
  OUTCOME_LABEL,
  plenaryCheck,
  type MajorityType,
  type RuleCheck,
  type VoteOutcome,
} from "@shared/ccc/voteRules";

// ── Types ────────────────────────────────────────────────────────────────

export type BylawChapter = { part: string; number: string; title: string; articles: string[] };

export type BylawDocument = {
  id: number;
  title: string;
  edition: string;
  notes: string;
  fileName: string;
  textContent: string;
  isActive: boolean;
  structure: BylawChapter[];
  createdAt: string;
  createdBy: number | null;
};

export type ValidationVerdict = "valid" | "invalid" | "needs_review";
export type ValidationRecord = {
  id: number;
  itemType: string;
  title: string;
  inputText: string;
  inputFileName: string;
  bylawId: number;
  bylawTitle: string;
  verdict: ValidationVerdict;
  summary: string;
  checks: RuleCheck[];
  createdAt: string;
  createdBy: number | null;
};

export type SessionStatus = "scheduled" | "active" | "concluded";
export type AssemblyKind = "nga" | "sga";
export type NgaSession = {
  id: number;
  /** National or Special General Assembly; sessions from before this was asked are NGAs. */
  kind?: AssemblyKind;
  title: string;
  edition: string;
  venue: string;
  scheduledFor: string;
  status: SessionStatus;
  startedAt: string | null;
  concludedAt: string | null;
  minutes: string;
  minutesUpdatedAt: string | null;
  createdAt: string;
};

export type RosterEntry = {
  id: number;
  sessionId: number;
  lcName: string;
  lcType: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string;
  designation: string;
};

export type AccessStatus = "invited" | "active" | "revoked";
export type LcPlenaryAccess = {
  id: number;
  sessionId: number;
  lcName: string;
  lcEmail: string;
  token: string;
  status: AccessStatus;
  linkSentAt: string | null;
  lastAccessAt: string | null;
};

export type PlenaryMotion = {
  id: number;
  sessionId: number;
  title: string;
  text: string;
  majorityType: MajorityType;
  status: "open" | "closed";
  openedAt: string;
  closedAt: string | null;
  /** The slide of the plenary presentation that it belongs to. */
  slide?: string;
  /** The agenda item that was under discussion when it was put to the house. */
  agendaItem?: number;
  /** A vote that was counted in the hall, without voting links. */
  counted?: { votesFor: number; votesAgainst: number; abstentions: number; present: number; totalRights: number };
};

export type PlenaryBallot = {
  id: number;
  sessionId: number;
  motionId: number;
  lcName: string;
  lcEmail: string;
  vote: "for" | "against" | "abstain";
  castAt: string;
};

export type VoteRecord = {
  id: number;
  kind: "election" | "plenary";
  sessionId: number | null;
  title: string;
  position: string;
  panel: { name: string; type: string; delegates: number; weight: number }[];
  candidates: { name: string; votes: number }[];
  totalVotingRights: number;
  present: number;
  votesFor: number;
  votesAgainst: number;
  abstentions: number;
  majorityType: string;
  outcome: VoteOutcome;
  summary: string;
  bylawTitle: string;
  checks: RuleCheck[];
  createdAt: string;
  createdBy: number | null;
};

export type AgendaStatus = "pending" | "current" | "done" | "deferred";
export type AgendaItem = {
  id: number;
  sessionId: number;
  order: number;
  title: string;
  kind: string;
  minutesAllotted: number;
  status: AgendaStatus;
  updatedAt: string;
  /** Which point of the standard plenary agenda it is. */
  point?: string;
};

/** One roll-call mark: whether a council's delegation is in the room. */
export type AttendanceMark = {
  id: number;
  sessionId: number;
  lcName: string;
  present: boolean;
  markedAt: string;
};

export type CccStore = {
  version: 1;
  nextId: number;
  bylaws: BylawDocument[];
  validations: ValidationRecord[];
  sessions: NgaSession[];
  roster: RosterEntry[];
  access: LcPlenaryAccess[];
  motions: PlenaryMotion[];
  ballots: PlenaryBallot[];
  votes: VoteRecord[];
  agenda: AgendaItem[];
  attendance: AttendanceMark[];
};

// ── Store and persistence ────────────────────────────────────────────────

function emptyStore(): CccStore {
  return {
    version: 1,
    nextId: 1,
    bylaws: [],
    validations: [],
    sessions: [],
    roster: [],
    access: [],
    motions: [],
    ballots: [],
    votes: [],
    agenda: [],
    attendance: [],
  };
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STORE_FILE =
  process.env.CCC_STORE_FILE ||
  path.resolve(MODULE_DIR, "..", "..", ".data", "ccc-store.json");
const persistenceEnabled = () => process.env.NODE_ENV !== "test";

let store: CccStore = loadStore();
const saveToDatabase = registerSnapshotStore(
  "ccc",
  () => store,
  (saved: Partial<CccStore>) => {
    store = { ...emptyStore(), ...saved, version: 1 };
  }
);

function loadStore(): CccStore {
  if (!persistenceEnabled()) return emptyStore();
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8")) as Partial<CccStore>;
    return { ...emptyStore(), ...parsed, version: 1 };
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
    // Persistence is best effort; the in-memory store stays authoritative.
  }
}

const nextId = () => store.nextId++;
const now = () => new Date().toISOString();

export class CccError extends Error {
  constructor(
    message: string,
    public code: "NOT_FOUND" | "BAD_REQUEST" | "CONFLICT" = "BAD_REQUEST"
  ) {
    super(message);
  }
}

/** Test helper: start from an empty store. */
export function resetCccStoreForTests(): void {
  store = emptyStore();
}

// ── Bylaws ───────────────────────────────────────────────────────────────

export function listBylaws(): BylawDocument[] {
  return [...store.bylaws].sort((a, b) => b.id - a.id);
}

export function getBylaw(id: number): BylawDocument {
  const doc = store.bylaws.find((b) => b.id === id);
  if (!doc) throw new CccError("Bylaws edition not found.", "NOT_FOUND");
  return doc;
}

export function getActiveBylaw(): BylawDocument | null {
  return store.bylaws.find((b) => b.isActive) ?? null;
}

/** A new edition becomes the active one immediately. */
export function createBylaw(
  input: { title: string; edition?: string; notes?: string; text: string; fileName?: string },
  userId: number | null
): BylawDocument {
  if (!input.text.trim()) throw new CccError("Add the bylaws text.");
  store.bylaws.forEach((b) => (b.isActive = false));
  const doc: BylawDocument = {
    id: nextId(),
    title: input.title.trim(),
    edition: input.edition?.trim() ?? "",
    notes: input.notes?.trim() ?? "",
    fileName: input.fileName ?? "",
    textContent: input.text,
    isActive: true,
    structure: deriveStructure(input.text),
    createdAt: now(),
    createdBy: userId,
  };
  store.bylaws.push(doc);
  save();
  return doc;
}

export function setActiveBylaw(id: number): BylawDocument {
  const doc = getBylaw(id);
  store.bylaws.forEach((b) => (b.isActive = b.id === id));
  save();
  return doc;
}

export function deleteBylaw(id: number): BylawDocument {
  const doc = getBylaw(id);
  store.bylaws = store.bylaws.filter((b) => b.id !== id);
  save();
  return doc;
}

export function setBylawStructure(id: number, structure: BylawChapter[]): void {
  const doc = getBylaw(id);
  doc.structure = structure;
  save();
}

/**
 * Chapter/article index read from headings in the text, without AI. Matches
 * lines such as "Chapter 8 - General Assembly" and "Article 8.4 Majorities".
 * The AI index (when configured) replaces it with a richer one.
 */
export function deriveStructure(text: string): BylawChapter[] {
  const chapters: BylawChapter[] = [];
  let part = "Bylaws";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^constitution\b/i.test(line) && line.length < 80) part = "Constitution";
    else if (/^bylaws?\b/i.test(line) && line.length < 80) part = "Bylaws";
    const ch = line.match(/^(?:chapter|part)\s+([0-9IVXLC]+)\s*[:.\-–—]?\s*(.*)$/i);
    if (ch) {
      chapters.push({ part, number: ch[1], title: ch[2].trim() || `Chapter ${ch[1]}`, articles: [] });
      continue;
    }
    const art = line.match(/^(?:article|section|§)\s*([0-9]+(?:\.[0-9]+)*)\s*[:.\-–—]?\s*(.*)$/i);
    if (art && chapters.length) {
      const heading = art[2].trim().slice(0, 80);
      chapters[chapters.length - 1].articles.push(heading ? `${art[1]} ${heading}` : art[1]);
    }
  }
  return chapters;
}

// ── Validations ──────────────────────────────────────────────────────────

export function listValidations(limit = 100): ValidationRecord[] {
  return [...store.validations].sort((a, b) => b.id - a.id).slice(0, limit);
}

export function saveValidation(
  input: Omit<ValidationRecord, "id" | "createdAt">
): ValidationRecord {
  const record: ValidationRecord = { ...input, id: nextId(), createdAt: now() };
  store.validations.push(record);
  save();
  return record;
}

// ── NGA sessions ─────────────────────────────────────────────────────────

export function listSessions(): NgaSession[] {
  return [...store.sessions].sort((a, b) => b.id - a.id);
}

export function getSession(id: number): NgaSession {
  const s = store.sessions.find((x) => x.id === id);
  if (!s) throw new CccError("NGA session not found.", "NOT_FOUND");
  return s;
}

/** The active session, or the most recent one when none is active. */
export function currentSession(): NgaSession | null {
  const all = listSessions();
  return all.find((s) => s.status === "active") ?? all[0] ?? null;
}

export function scheduleSession(input: {
  title: string;
  kind?: AssemblyKind;
  edition?: string;
  venue?: string;
  scheduledFor?: string;
}): NgaSession {
  if (store.sessions.some((s) => s.status !== "concluded")) {
    throw new CccError("Conclude the current assembly before scheduling a new one.", "CONFLICT");
  }
  const session: NgaSession = {
    id: nextId(),
    kind: input.kind ?? "nga",
    title: input.title.trim(),
    edition: input.edition?.trim() ?? getActiveBylaw()?.edition ?? "",
    venue: input.venue?.trim() ?? "",
    scheduledFor: input.scheduledFor ?? "",
    status: "scheduled",
    startedAt: null,
    concludedAt: null,
    minutes: "",
    minutesUpdatedAt: null,
    createdAt: now(),
  };
  store.sessions.push(session);
  save();
  return session;
}

export function startSession(id: number): NgaSession {
  const s = getSession(id);
  if (s.status !== "scheduled") throw new CccError("Only a scheduled session can be started.");
  s.status = "active";
  s.startedAt = now();
  save();
  return s;
}

/** Concluding closes any open motion (recording its result) and unlocks minutes. */
export function concludeSession(id: number, userId: number | null): NgaSession {
  const s = getSession(id);
  if (s.status !== "active") throw new CccError("Only an active session can be concluded.");
  for (const m of store.motions.filter((x) => x.sessionId === id && x.status === "open")) {
    closeMotion(m.id, userId);
  }
  s.status = "concluded";
  s.concludedAt = now();
  save();
  return s;
}

export function saveMinutes(id: number, minutes: string): NgaSession {
  const s = getSession(id);
  if (s.status !== "concluded") throw new CccError("Minutes open once the session is concluded.");
  s.minutes = minutes;
  s.minutesUpdatedAt = now();
  save();
  return s;
}

function requireActive(sessionId: number): NgaSession {
  const s = getSession(sessionId);
  if (s.status !== "active") {
    throw new CccError("This works only while the NGA session is active.");
  }
  return s;
}

// ── Voter roster ─────────────────────────────────────────────────────────

export function listRoster(sessionId: number): RosterEntry[] {
  return store.roster.filter((r) => r.sessionId === sessionId);
}

/**
 * File a council's delegates. One member per line:
 * "name, email, phone, designation". Capped at the council type's limit.
 */
export function fileRoster(input: {
  sessionId: number;
  lcName: string;
  lcType: string;
  lines: string;
  limit?: number;
}): { added: number; skipped: number } {
  requireActive(input.sessionId);
  const lcName = input.lcName.trim();
  if (!lcName) throw new CccError("Enter the council's name.");
  const existing = listRoster(input.sessionId).filter(
    (r) => r.lcName.toLowerCase() === lcName.toLowerCase()
  );
  const room = Math.max((input.limit ?? 10) - existing.length, 0);
  const parsed = input.lines
    .split(/\r?\n/)
    .map((l) => l.split(",").map((p) => p.trim()))
    .filter((p) => p[0]);
  const toAdd = parsed.slice(0, room);
  for (const [name, email = "", phone = "", designation = ""] of toAdd) {
    store.roster.push({
      id: nextId(),
      sessionId: input.sessionId,
      lcName: existing[0]?.lcName ?? lcName,
      lcType: existing[0]?.lcType ?? input.lcType,
      memberName: name,
      memberEmail: email,
      memberPhone: phone,
      designation,
    });
  }
  save();
  return { added: toAdd.length, skipped: parsed.length - toAdd.length };
}

/** Put a delegation sent by its President on the voter list, in place of what was there for the council. */
export function replaceRoster(sessionId: number, lcName: string, lcType: string, same: (lcName: string) => boolean, people: Array<Pick<RosterEntry, "memberName" | "memberEmail" | "memberPhone" | "designation">>): void {
  getSession(sessionId);
  const old = listRoster(sessionId).filter((r) => r.lcName === lcName || same(r.lcName));
  store.roster = [...store.roster.filter((r) => !old.includes(r)), ...people.map((p) => ({ ...p, id: nextId(), sessionId, lcName: old[0]?.lcName ?? lcName, lcType }))];
  save();
}

export function removeRosterEntry(id: number): void {
  const entry = store.roster.find((r) => r.id === id);
  if (!entry) throw new CccError("Delegate not found.", "NOT_FOUND");
  requireActive(entry.sessionId);
  store.roster = store.roster.filter((r) => r.id !== id);
  save();
}

// ── Plenary voting links ─────────────────────────────────────────────────

export function listAccess(sessionId: number): LcPlenaryAccess[] {
  return store.access.filter((a) => a.sessionId === sessionId);
}

export function addCouncilAccess(input: {
  sessionId: number;
  lcName: string;
  lcEmail: string;
}): LcPlenaryAccess {
  getSession(input.sessionId);
  const lcName = input.lcName.trim();
  if (
    listAccess(input.sessionId).some(
      (a) => a.status !== "revoked" && a.lcName.toLowerCase() === lcName.toLowerCase()
    )
  ) {
    throw new CccError(`${lcName} already has a voting link.`, "CONFLICT");
  }
  const row: LcPlenaryAccess = {
    id: nextId(),
    sessionId: input.sessionId,
    lcName,
    lcEmail: input.lcEmail.trim(),
    token: randomBytes(24).toString("base64url"),
    status: "invited",
    linkSentAt: null,
    lastAccessAt: null,
  };
  store.access.push(row);
  save();
  return row;
}

export function getAccess(id: number): LcPlenaryAccess {
  const row = store.access.find((a) => a.id === id);
  if (!row) throw new CccError("Voting link not found.", "NOT_FOUND");
  return row;
}

export function revokeAccess(id: number): LcPlenaryAccess {
  const row = getAccess(id);
  row.status = "revoked";
  save();
  return row;
}

/** A new link for the council; the old one stops working. */
export function renewAccess(id: number, lcEmail: string): void {
  Object.assign(getAccess(id), { token: randomBytes(24).toString("base64url"), lcEmail, status: "invited", linkSentAt: null, lastAccessAt: null });
  save();
}

export function markLinkSent(id: number): void {
  getAccess(id).linkSentAt = now();
  save();
}

// ── Motions and ballots ──────────────────────────────────────────────────

export function listMotions(sessionId: number): PlenaryMotion[] {
  return store.motions.filter((m) => m.sessionId === sessionId).sort((a, b) => b.id - a.id);
}

export function listBallots(sessionId: number): PlenaryBallot[] {
  return store.ballots.filter((b) => b.sessionId === sessionId);
}

/** Councils with plenary voting rights = links that are not revoked. */
export function votingRights(sessionId: number): number {
  return listAccess(sessionId).filter((a) => a.status !== "revoked").length;
}

export function openMotion(input: {
  sessionId: number;
  title: string;
  text?: string;
  majorityType: MajorityType;
  slide?: string;
  counted?: PlenaryMotion["counted"];
}): PlenaryMotion {
  requireActive(input.sessionId);
  if (listMotions(input.sessionId).some((m) => m.status === "open")) {
    throw new CccError("Close the open motion before opening another.", "CONFLICT");
  }
  const motion: PlenaryMotion = {
    id: nextId(),
    sessionId: input.sessionId,
    title: input.title.trim(),
    text: input.text?.trim() ?? "",
    majorityType: input.majorityType,
    status: "open",
    openedAt: now(),
    closedAt: null,
    slide: input.slide,
    agendaItem: listAgenda(input.sessionId).find((a) => a.status === "current")?.id,
    counted: input.counted,
  };
  store.motions.push(motion);
  save();
  return motion;
}

export function tallyMotion(motionId: number) {
  const motion = store.motions.find((m) => m.id === motionId);
  if (!motion) throw new CccError("Motion not found.", "NOT_FOUND");
  const ballots = store.ballots.filter((b) => b.motionId === motionId);
  const count = (vote: PlenaryBallot["vote"]) => ballots.filter((b) => b.vote === vote).length;
  const { votesFor, votesAgainst, abstentions, present, totalRights } = motion.counted ?? { votesFor: count("for"), votesAgainst: count("against"), abstentions: count("abstain"), present: ballots.length, totalRights: votingRights(motion.sessionId) };
  const check = plenaryCheck({
    totalRights,
    present,
    votesFor,
    votesAgainst,
    abstentions,
    majority: motion.majorityType,
  });
  return { motion, ballots, present, votesFor, votesAgainst, abstentions, totalRights, check };
}

/** A vote called out in the hall, entered for the council by the plenary team. It counts like the one by link. */
export function enterBallot(motionId: number, council: string, vote: PlenaryBallot["vote"]): void {
  const { motion, ballots } = tallyMotion(motionId), access = listAccess(motion.sessionId).find((a) => a.status !== "revoked" && a.lcName === council);
  if (motion.status !== "open") throw new CccError("This vote is closed.");
  if (!access) throw new CccError("This council has no plenary vote.");
  if (ballots.some((b) => b.lcName === access.lcName)) throw new CccError(`${access.lcName} has already voted on this motion.`, "CONFLICT");
  store.ballots.push({ id: nextId(), sessionId: motion.sessionId, motionId, lcName: access.lcName, lcEmail: access.lcEmail, vote, castAt: now() });
  save();
}

/** A vote by show of placards: the count goes into the same record as the votes by link. */
export function recordCount(input: { sessionId: number; title: string; text?: string; majorityType: MajorityType; slide?: string; counted: NonNullable<PlenaryMotion["counted"]> }, userId: number | null): VoteRecord {
  const c = input.counted;
  if (c.votesFor + c.votesAgainst + c.abstentions > c.present) throw new CccError("There are more votes than councils present.");
  if (c.present > c.totalRights) throw new CccError("There are more councils present than councils with a plenary vote.");
  return closeMotion(openMotion(input).id, userId);
}

/** Close voting and save the result as a plenary vote record. */
export function closeMotion(motionId: number, userId: number | null): VoteRecord {
  const t = tallyMotion(motionId);
  if (t.motion.status !== "open") throw new CccError("This motion is already closed.");
  t.motion.status = "closed";
  t.motion.closedAt = now();
  const active = getActiveBylaw();
  return saveVoteRecord(
    {
      kind: "plenary",
      sessionId: t.motion.sessionId,
      title: t.motion.title,
      position: "",
      panel: [],
      candidates: [],
      totalVotingRights: t.totalRights,
      present: t.present,
      votesFor: t.votesFor,
      votesAgainst: t.votesAgainst,
      abstentions: t.abstentions,
      majorityType: t.motion.majorityType,
      outcome: t.check.outcome,
      summary: t.check.summary,
      bylawTitle: active ? bylawLabel(active) : "",
      checks: t.check.checks,
    },
    userId
  );
}

// ── Public ballot (the URL token is the credential) ──────────────────────

type Resolved =
  | { error: string }
  | { access: LcPlenaryAccess; session: NgaSession; motion: PlenaryMotion | null };

function resolveToken(token: string): Resolved {
  const access = store.access.find((a) => a.token === token);
  if (!access) return { error: "This voting link is not valid." };
  if (access.status === "revoked") return { error: "This voting link has been revoked by the CCC." };
  const session = store.sessions.find((s) => s.id === access.sessionId);
  if (!session || session.status !== "active") {
    return { error: "The NGA session is not open for voting right now." };
  }
  const motion =
    store.motions.find((m) => m.sessionId === session.id && m.status === "open") ?? null;
  return { access, session, motion };
}

export function getBallotContext(token: string) {
  const r = resolveToken(token);
  if ("error" in r) return { error: r.error };
  const { access, session, motion } = r;
  if (access.status === "invited") access.status = "active";
  access.lastAccessAt = now();
  save();
  if (!motion) return { lc: access.lcName, assembly: session.title, motion: null, voted: null };
  const existing = store.ballots.find(
    (b) => b.motionId === motion.id && b.lcName === access.lcName
  );
  return {
    lc: access.lcName,
    assembly: session.title,
    motion: {
      id: motion.id,
      title: motion.title,
      text: motion.text,
      majorityType: motion.majorityType,
      majorityLabel: MAJORITIES.find((m) => m.value === motion.majorityType)?.label ?? "",
    },
    voted: existing?.vote ?? null,
  };
}

/** One ballot per council per motion, enforced here, never in the browser. */
export function castBallot(token: string, vote: PlenaryBallot["vote"]) {
  const r = resolveToken(token);
  if ("error" in r) return { error: r.error };
  const { access, session, motion } = r;
  if (!motion) return { error: "No motion is open for voting right now." };
  const existing = store.ballots.find(
    (b) => b.motionId === motion.id && b.lcName === access.lcName
  );
  if (existing) {
    return { error: `${access.lcName} has already voted on this motion.`, voted: existing.vote };
  }
  store.ballots.push({
    id: nextId(),
    sessionId: session.id,
    motionId: motion.id,
    lcName: access.lcName,
    lcEmail: access.lcEmail,
    vote,
    castAt: now(),
  });
  save();
  return { lc: access.lcName, vote };
}

// ── Vote records ─────────────────────────────────────────────────────────

export function listVoteRecords(kind?: VoteRecord["kind"], limit = 20): VoteRecord[] {
  return store.votes
    .filter((v) => !kind || v.kind === kind)
    .sort((a, b) => b.id - a.id)
    .slice(0, limit);
}

export function saveVoteRecord(
  input: Omit<VoteRecord, "id" | "createdAt" | "createdBy">,
  userId: number | null
): VoteRecord {
  const record: VoteRecord = { ...input, id: nextId(), createdAt: now(), createdBy: userId };
  store.votes.push(record);
  save();
  return record;
}

// ── Minutes ──────────────────────────────────────────────────────────────

// ── Agenda ───────────────────────────────────────────────────────────────

export function listAgenda(sessionId: number): AgendaItem[] {
  return store.agenda.filter((a) => a.sessionId === sessionId).sort((a, b) => a.order - b.order);
}

export function addAgendaItem(input: { sessionId: number; title: string; kind?: string; minutesAllotted?: number }): AgendaItem {
  getSession(input.sessionId);
  const title = input.title.trim();
  if (!title) throw new CccError("Give the agenda item a title.");
  const items = listAgenda(input.sessionId);
  const item: AgendaItem = {
    id: nextId(),
    sessionId: input.sessionId,
    order: (items.at(-1)?.order ?? 0) + 1,
    title,
    kind: input.kind?.trim() || "plenary",
    minutesAllotted: Math.max(0, Math.round(input.minutesAllotted ?? 0)),
    status: "pending",
    updatedAt: now(),
  };
  store.agenda.push(item);
  save();
  return item;
}

/** Puts the standard plenary agenda around the items that are there; each of them keeps its place behind the point it matches, others come before the closing. */
export function useStandardAgenda(sessionId: number, points: Array<{ code: string; title: string; is: (i: AgendaItem) => boolean }>): void {
  getSession(sessionId);
  const there = listAgenda(sessionId);
  if (there.some((a) => a.point)) return;
  const free = new Set(there), all: AgendaItem[] = [];
  for (const p of points) {
    const old = there.find((a) => free.has(a) && p.is(a));
    if (old) { free.delete(old); old.point = p.code; all.push(old); continue; }
    const item: AgendaItem = { id: nextId(), sessionId, order: 0, title: p.title, kind: p.code === "elections" ? "election" : "plenary", minutesAllotted: 0, status: "pending", updatedAt: now(), point: p.code };
    store.agenda.push(item);
    all.push(item);
  }
  all.splice(-1, 0, ...Array.from(free));
  all.forEach((a, i) => { a.order = i + 1; });
  save();
}
/** Puts an item right behind another one; null is the start. */
export function placeAgendaItem(id: number, after: number | null): void {
  const item = getAgendaItem(id), rest = listAgenda(item.sessionId).filter((a) => a.id !== id);
  rest.splice(after === null ? 0 : rest.findIndex((a) => a.id === after) + 1, 0, item);
  rest.forEach((a, i) => { a.order = i + 1; });
  save();
}
export function renameAgendaItem(id: number, title: string): void {
  const item = getAgendaItem(id);
  if (!title.trim() || item.title === title.trim()) return;
  item.title = title.trim().slice(0, 300);
  item.updatedAt = now();
  save();
}

function getAgendaItem(id: number): AgendaItem {
  const item = store.agenda.find((a) => a.id === id);
  if (!item) throw new CccError("That agenda item no longer exists.", "NOT_FOUND");
  return item;
}

/** Only one item can be under discussion; taking one up puts the previous current item back to pending. */
export function setAgendaStatus(id: number, status: AgendaStatus): AgendaItem {
  const item = getAgendaItem(id);
  if (status === "current") {
    for (const other of listAgenda(item.sessionId)) {
      if (other.id !== id && other.status === "current") {
        other.status = "pending";
        other.updatedAt = now();
      }
    }
  }
  item.status = status;
  item.updatedAt = now();
  save();
  return item;
}

export function moveAgendaItem(id: number, direction: "up" | "down"): void {
  const item = getAgendaItem(id);
  const items = listAgenda(item.sessionId);
  const i = items.findIndex((a) => a.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= items.length) return;
  [items[i].order, items[j].order] = [items[j].order, items[i].order];
  save();
}

export function removeAgendaItem(id: number): void {
  getAgendaItem(id);
  store.agenda = store.agenda.filter((a) => a.id !== id);
  save();
}

// ── Roll call ────────────────────────────────────────────────────────────

/** Every council holding a voting link, with whether it has been marked present. */
export function rollCall(sessionId: number) {
  getSession(sessionId);
  const marks = new Map(store.attendance.filter((a) => a.sessionId === sessionId).map((a) => [a.lcName.toLowerCase(), a]));
  const councils = listAccess(sessionId)
    .filter((a) => a.status !== "revoked")
    .map((a) => {
      const mark = marks.get(a.lcName.toLowerCase());
      return { lcName: a.lcName, present: mark?.present ?? false, markedAt: mark?.markedAt ?? null };
    });
  const present = councils.filter((c) => c.present).length;
  const quorumNeeded = Math.ceil(councils.length / 3);
  return { councils, present, total: councils.length, quorumNeeded, quorumMet: councils.length > 0 && present >= quorumNeeded };
}

export function markAttendance(sessionId: number, lcName: string, present: boolean): void {
  const session = getSession(sessionId);
  if (session.status === "concluded") throw new CccError("This session has concluded; the roll call is closed.");
  const holdsLink = listAccess(sessionId).some((a) => a.status !== "revoked" && a.lcName.toLowerCase() === lcName.trim().toLowerCase());
  if (!holdsLink) throw new CccError("Only councils with a voting link can be marked present.", "NOT_FOUND");
  const existing = store.attendance.find((a) => a.sessionId === sessionId && a.lcName.toLowerCase() === lcName.trim().toLowerCase());
  if (existing) {
    existing.present = present;
    existing.markedAt = now();
  } else {
    store.attendance.push({ id: nextId(), sessionId, lcName: lcName.trim(), present, markedAt: now() });
  }
  save();
}

export function bylawLabel(doc: BylawDocument): string {
  return `${doc.title}${doc.edition ? ` (${doc.edition})` : ""}`;
}

/** Facts for the minutes, shared by the AI draft and the plain template. */
export function minutesFacts(sessionId: number) {
  const session = getSession(sessionId);
  const councils = new Map<string, { type: string; members: string[] }>();
  for (const r of listRoster(sessionId)) {
    const g = councils.get(r.lcName) ?? { type: r.lcType, members: [] };
    g.members.push(`${r.memberName}${r.designation ? ` (${r.designation})` : ""}`);
    councils.set(r.lcName, g);
  }
  const attendance =
    Array.from(councils.entries())
      .map(([name, g]) => `${name} — ${g.type}, ${g.members.length} delegate(s): ${g.members.join(", ")}`)
      .join("\n") || "No voter lists were filed.";
  const rights = votingRights(sessionId);
  const motionLines =
    listMotions(sessionId)
      .reverse()
      .map((m) => {
        const t = tallyMotion(m.id);
        return `- "${m.title}" (${m.majorityType} majority, ${m.status}) — for ${t.votesFor}, against ${t.votesAgainst}, abstaining ${t.abstentions}. ${t.motion.counted ? "Counted in the hall." : `Councils voting: ${t.ballots.map((b) => b.lcName).join(", ") || "none"}.`} Outcome: ${OUTCOME_LABEL[t.check.outcome]}. ${t.check.summary}`;
      })
      .join("\n") || "No plenary motions were put to the house.";
  const electionLines =
    listVoteRecords("election")
      .filter((v) => v.sessionId === sessionId || v.sessionId === null)
      .map((v) => `- ${v.title || v.position}: ${v.summary} (${OUTCOME_LABEL[v.outcome]}).`)
      .join("\n") || "No election results were recorded.";
  const validationLines =
    listValidations(20)
      .map((v) => `- ${v.itemType}: ${v.title || "(untitled)"} — ${v.verdict}.`)
      .join("\n") || "No items were validated.";
  const rc = rollCall(sessionId);
  const rollCallLine = rc.total
    ? `${rc.present} of ${rc.total} council(s) marked present (${rc.quorumNeeded} needed for quorum, ${rc.quorumMet ? "met" : "not met"}): ${rc.councils.filter((c) => c.present).map((c) => c.lcName).join(", ") || "none"}.`
    : "No roll call was taken.";
  const agendaLines =
    listAgenda(sessionId)
      .map((a, i) => `${i + 1}. ${a.title} (${a.status})`)
      .join("\n") || "No agenda was recorded.";
  return { session, rights, attendance, rollCallLine, agendaLines, motionLines, electionLines, validationLines };
}

/** A plain Markdown draft built only from the record (used when AI is off). */
export function templateMinutes(sessionId: number): string {
  const f = minutesFacts(sessionId);
  const s = f.session;
  const nr = (v: string | null | undefined) => v || "not recorded";
  const when = (v: string | null | undefined) =>
    v
      ? new Date(v).toLocaleString("en-GB", {
          timeZone: "Asia/Karachi",
          dateStyle: "long",
          timeStyle: "short",
        }) + " PKT"
      : "not recorded";
  return `# Minutes — ${s.title}

${s.edition ? `Bylaws edition in force: ${s.edition}  \n` : ""}Venue: ${nr(s.venue)}

## 1. Session and quorum
- Scheduled for: ${nr(s.scheduledFor)}
- Started: ${when(s.startedAt)}
- Concluded: ${when(s.concludedAt)}
- Councils with plenary voting rights: ${f.rights}

## 2. Agenda
${f.agendaLines}

## 3. Roll call
${f.rollCallLine}

### Voter panels filed
${f.attendance}

## 4. Elections
${f.electionLines}

## 5. Plenary motions
${f.motionLines}

## 6. CCC validations
${f.validationLines}

## 7. Close
The session was concluded at ${when(s.concludedAt)}.
`;
}
