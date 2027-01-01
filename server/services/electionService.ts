/**
 * Elections and votes: voters of each council, candidates, and rounds with a secret ballot.
 * A round keeps who has voted and, apart from that, only how many times each choice was made,
 * so nobody can find out what a person voted, whatever access they have.
 */
import type { CandidateState, CccReportInput, ElectionInput, ReportKind, ElectionStage, VoteItemInput } from "@shared/elections";
import { countRound, MAX_PROXIES } from "@shared/elections";
import type { LocalCouncilEntry } from "@shared/localCouncils";
import type { LcType } from "@shared/ccc/voteRules";
import { councilFor, councilTest, listCouncils } from "./localCouncilService";
import * as accounts from "./memberAccountService";
import { councilType, delegationOf, delegationRules, possibleDelegates } from "./ngaDelegationService";
import { registerSnapshotStore } from "./snapshotStore";

export type Candidate = {
  id: number; userId: number | null; name: string; council: string; state: CandidateState; remarks: string; at: string;
  motivation: string; plan: string; files: Array<{ key: string; name: string }>;
};
export type Round = {
  n: number; openedAt: string; closedAt: string | null; candidates: number[];
  /** Who casts each vote: "u12" for a voter, or "c" and the institute for a council's vote. */
  units: Record<string, number>; voted: string[]; tally: Record<string, number>;
  /** How each council voted, only on votes that are not secret. */
  open: Record<string, string> | null;
  voided: string | null; announced: boolean;
};
export type VoteItem = VoteItemInput & { id: number; candidates: Candidate[]; rounds: Round[] };
export type Register = { userIds: number[]; plenaryUserId: number | null; proxyTo: string | null; at: string; by: string };
export type Rights = { votes: number; plenary: boolean; reason: string };
export type Application = { userId: number; council: string; at: string; declined: string | null };
export type Election = ElectionInput & {
  id: number; stage: ElectionStage;
  /** The NGA or SGA it belongs to. Only an urgent online vote between assemblies has none (8.7.15). */
  sessionId?: number | null;
  items: VoteItem[]; createdAt: string; finishedAt: string | null;
  registers: Record<string, Register>; rights: Record<string, Rights>; applications: Application[];
  recorded: boolean;
  report?: CccReportInput; releases?: Release[];
};
/** A released CCC report. What it decided stays as it was, whatever the committee changes later. */
export type Release = { kind: ReportKind; at: string; by: string; decisions: Record<string, { state: CandidateState; remarks: string }>; file: { key: string; name: string } };
type State = { nextId: number; elections: Election[] };
type Account = NonNullable<ReturnType<typeof accounts.findUserById>>;

const initial = (): State => ({ nextId: 1, elections: [] });
let state = initial();
export const save = registerSnapshotStore("elections", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
export function resetElectionsForTests(): void { state = initial(); }

/** One counter for elections, votes and candidates. */
export const nextId = () => state.nextId++;
export const listAll = (): Election[] => [...state.elections].sort((a, b) => b.on.localeCompare(a.on) || b.id - a.id);
export const electionsOf = (sessionId: number): Election[] => state.elections.filter((e) => e.sessionId === sessionId);
export const find = (id: number) => state.elections.find((e) => e.id === id);
export function add(e: Election): void { state.elections.push(e); save(); }
export function drop(id: number): void { state.elections = state.elections.filter((e) => e.id !== id); save(); }
export const itemFrom = (input: VoteItemInput): VoteItem => ({ ...input, id: nextId(), candidates: [], rounds: [] });

// ── Candidatures and the CCC ─────────────────────────────────

/** Candidatures of an assembly go to the CCC. Votes without a call for candidates, such as the plenary team, don't. */
export const needsReport = (e: Election, item: VoteItem) => Boolean(e.sessionId && item.candidatures);
const lastRelease = (e: Election, kind?: ReportKind) => [...(e.releases ?? [])].reverse().find((r) => !kind || r.kind === kind) ?? null;
/** What everyone outside the CCC knows about a candidature: the decision of the latest released report. */
export function publicState(e: Election, item: VoteItem, c: Candidate): { state: CandidateState; remarks: string } {
  if (c.state === "withdrawn" || !needsReport(e, item)) return { state: c.state, remarks: c.remarks };
  return lastRelease(e)?.decisions[c.id] ?? { state: "submitted", remarks: "" };
}
/** Who contests the election: the candidates found valid in the final report. */
export const contests = (e: Election, item: VoteItem, c: Candidate) =>
  c.state !== "withdrawn" && (needsReport(e, item) ? lastRelease(e, "final")?.decisions[c.id]?.state === "valid" : c.state === "valid");
export const finalReport = (e: Election) => lastRelease(e, "final");
/** Members of the committee named in the report work on it, whether or not they are officials. */
export const inCommittee = (e: Election, userId: number) => Boolean(e.report?.committee.some((m) => m.userId === userId));

// ── Councils and their voters ─────────────────────────────────

/** Election votes and plenary vote of a council: what its category gives, unless the commission changed it. */
export function rightsOf(e: Election, council: LocalCouncilEntry): Rights & { type: LcType | null } {
  const type = councilType(council), own = e.rights[council.institute], limit = type && delegationRules().limits[type];
  return own ? { ...own, type } : { type, votes: limit?.delegates ?? 0, plenary: limit?.plenary ?? false, reason: "" };
}
const works = (u: Account | undefined): u is Account => Boolean(u && u.active !== false && !(u.termEnd && u.role === "official" && new Date(u.termEnd) < new Date()));
/** Its President, or the Coordinator of an institute without a council. */
export function headOf(council: LocalCouncilEntry): Account | null {
  const ours = councilTest(council.institute);
  const heads = accounts.councilOfficialAccounts().filter((o) => ours(o.localCouncil)).map((o) => accounts.findUserById(o.id)).filter(works);
  return heads.find((u) => u.officialPosition === "lc-president") ?? heads.find((u) => u.officialPosition === "ci-coordinator") ?? null;
}
/** People who may be a voter of this council: anyone eligible for a single vote, otherwise applicants, the head and delegates already named. */
export function choices(e: Election, council: LocalCouncilEntry): Account[] {
  const all = possibleDelegates(council);
  if (rightsOf(e, council).votes <= 1) return all;
  const named = new Set([headOf(council)?.id, ...e.applications.filter((a) => a.council === council.institute).map((a) => a.userId), ...(delegationOf(council.institute)?.userIds ?? []), ...(e.registers[council.institute]?.userIds ?? [])]);
  return all.filter((u) => named.has(u.id));
}
/** The voters that count now. Until the council chooses, its President or Coordinator votes. */
export function votersOf(e: Election, council: LocalCouncilEntry): { userIds: number[]; plenaryUserId: number | null; proxyTo: string | null; chosen: boolean } {
  const rights = rightsOf(e, council), register = e.registers[council.institute], head = headOf(council);
  const able = new Set(possibleDelegates(council).map((u) => u.id));
  const userIds = (register?.userIds ?? (head ? [head.id] : [])).filter((id) => able.has(id)).slice(0, rights.votes);
  const plenaryUserId = rights.plenary ? (register ? register.plenaryUserId : head?.id ?? null) : null;
  return { userIds, plenaryUserId: plenaryUserId && able.has(plenaryUserId) ? plenaryUserId : null, proxyTo: rights.plenary ? register?.proxyTo ?? null : null, chosen: Boolean(register) };
}
/** Who casts which vote when a round of this item opens. */
export function unitsFor(e: Election, item: VoteItem): Record<string, number> {
  const units: Record<string, number> = {}, councils = listCouncils();
  if (item.electorate === "election") {
    for (const c of councils) for (const id of votersOf(e, c).userIds) units[`u${id}`] = id;
    return units;
  }
  const given = new Map<string, number>();
  for (const c of councils) {
    if (!rightsOf(e, c).plenary) continue;
    const voters = votersOf(e, c);
    if (item.electorate === "heads") {
      const head = headOf(c);
      if (head?.officialPosition === "lc-president") units[`c${c.institute}`] = head.id;
      continue;
    }
    const other = item.proxies && voters.proxyTo ? councilFor(voters.proxyTo) : null;
    if (!other) { if (voters.plenaryUserId) units[`c${c.institute}`] = voters.plenaryUserId; continue; }
    // The council holding the proxy has to vote itself, for one other council at most.
    const caster = rightsOf(e, other).plenary && !votersOf(e, other).proxyTo ? votersOf(e, other).plenaryUserId : null, held = given.get(other.institute) ?? 0;
    if (caster && held < MAX_PROXIES) { units[`c${c.institute}`] = caster; given.set(other.institute, held + 1); }
  }
  return units;
}

// ── Rounds ───────────────────────────────────────────────────

export const openRound = (item: VoteItem) => item.rounds.find((r) => !r.closedAt) ?? null;
/** The round that decides: the last one that was closed and not declared void. */
export const lastRound = (item: VoteItem) => [...item.rounds].reverse().find((r) => r.closedAt && !r.voided) ?? null;
export const electedIn = (item: VoteItem): number[] =>
  item.rounds.filter((r) => r.closedAt && !r.voided).flatMap((r) => countRound({ ...item, seats: seatsIn(item, r) }, r.candidates, r.tally).rows.filter((x) => x.elected).map((x) => x.id));
/** Seats still free when this round was held. */
export function seatsIn(item: VoteItem, round: Round): number {
  let free = item.seats;
  for (const r of item.rounds) {
    if (r.n >= round.n) break;
    if (r.closedAt && !r.voided) free -= countRound({ ...item, seats: free }, r.candidates, r.tally).rows.filter((x) => x.elected).length;
  }
  return Math.max(free, 0);
}
export const resultOf = (item: VoteItem, round: Round) => countRound({ ...item, seats: Math.max(seatsIn(item, round), 1) }, round.candidates, round.tally);
/** Adds one vote. The choice is counted and not kept beside the voter. */
export function cast(round: Round, unit: string, choice: string): void {
  round.voted = [...round.voted, unit].sort();
  round.tally = Object.fromEntries(Object.entries({ ...round.tally, [choice]: (round.tally[choice] ?? 0) + 1 }).sort(([a], [b]) => a.localeCompare(b)));
  if (round.open) round.open[unit] = choice;
  save();
}
/** Whether this person stands in the election, so can't run it (Annex 3.1). */
export const standsIn = (e: Election, userId: number) => e.items.some((i) => i.candidates.some((c) => c.userId === userId && (c.state === "submitted" || c.state === "valid")));
/** Results are kept for six months (13.9.4). */
export const keepUntil = (e: Election): Date | null => {
  const closed = e.items.flatMap((i) => i.rounds.map((r) => r.closedAt ?? r.openedAt)).sort().pop();
  if (!closed) return null;
  const d = new Date(closed);
  d.setMonth(d.getMonth() + 6);
  return d;
};
