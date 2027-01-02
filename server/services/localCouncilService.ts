/** The local council list, and the next free membership ID for each council. */
import {
  councilName,
  DEFAULT_COUNCILS,
  formatMembershipId,
  matchCouncil,
  MEMBERSHIP_ID_FORMAT,
  type LocalCouncilEntry,
} from "@shared/localCouncils";
import { COUNCIL_EVENTS, EMPTY_PROFILE, ONCE, personKey, STARTING_STATUS, type CouncilDocument, type CouncilDocumentInput, type CouncilEvent, type CouncilProfile, type CouncilStatus } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { allMembershipIds, councilOfficialAccounts, membersWithCouncil, nationalOfficialAccounts } from "./memberAccountService";
import { listNationalOfficials } from "./nationalOfficialService";
import { registerSnapshotStore } from "./snapshotStore";

type State = {
  councils: LocalCouncilEntry[];
  /** Highest number already issued per code, including IDs the portal never held. */
  issued: Record<string, number>;
  /** By institute. */
  profiles: Record<string, CouncilProfile>;
  /** NOCs, letters of support and the like, by institute. */
  documents: Record<string, CouncilDocument[]>;
  nextDocumentId: number;
  /** STARTING_STATUS has been filled in. */
  statuses?: boolean;
};
/** Fills in the known statuses once. LCWU was first listed as a Coordinator Institute; the President corrected it (Jan 2 2027). */
function withStatuses(s: State): State {
  if (s.statuses) return s;
  const profiles = { ...s.profiles };
  for (const { institute, short } of s.councils) {
    const known = Object.hasOwn(STARTING_STATUS, short) ? STARTING_STATUS[short] : null, p = Object.hasOwn(profiles, institute) ? profiles[institute] : EMPTY_PROFILE;
    if (known && (p.status === null || (known === "observer" && p.status === "coordinator"))) profiles[institute] = { ...p, status: known };
  }
  return { ...s, profiles, statuses: true };
}
const initial = (): State => withStatuses({ councils: structuredClone(DEFAULT_COUNCILS), issued: {}, profiles: {}, documents: {}, nextDocumentId: 1 });
let state = initial();
const save = registerSnapshotStore(
  "local-councils",
  () => state,
  (saved: Partial<State>) => {
    state = withStatuses({ ...initial(), statuses: false, ...saved });
    // The first list gave code A6 to two councils. The President kept it for
    // AUMDC and gave AVMC the free A8 (Jan 1 2027).
    const { councils } = state;
    const code = (short: string) => councils.find((c) => c.short === short)?.code;
    if (code("AUMDC") === "A6" && code("AVMC") === "A6" && !councils.some((c) => c.code === "A8")) {
      state.councils = councils.map((c) => (c.short === "AVMC" ? { ...c, code: "A8" } : c));
    }
  }
);

export function resetLocalCouncilsForTests(): void {
  state = initial();
}

export const listCouncils = (): LocalCouncilEntry[] => state.councils;

export function councilFor(...texts: Array<string | null | undefined>): LocalCouncilEntry | null {
  for (const text of texts) {
    const found = matchCouncil(text, state.councils);
    if (found) return found;
  }
  return null;
}

/** Hands out IDs one after another, never reusing a number a council code has had. */
export function membershipIdIssuer(alsoTaken: Iterable<string> = []) {
  const last: Record<string, number> = { ...state.issued };
  for (const ids of [allMembershipIds(), alsoTaken]) {
    for (const id of Array.from(ids)) {
      const m = MEMBERSHIP_ID_FORMAT.exec(id.toUpperCase());
      if (m) last[m[1]] = Math.max(last[m[1]] ?? 0, Number(m[2]));
    }
  }
  return (code: string, year = new Date().getFullYear()) => formatMembershipId(code, (last[code] = (last[code] ?? 0) + 1), year);
}

function renamed<T>(kept: Record<string, T>, from: string, to: string): Record<string, T> {
  if (from === to || !Object.hasOwn(kept, from)) return kept;
  const { [from]: value, ...rest } = kept;
  return { ...rest, [to]: value };
}

/** Add councils, or update the ones with the same institute or short name. Returns how many were new. */
export function saveCouncils(entries: Array<Omit<LocalCouncilEntry, "aliases"> & { aliases: string[] | null; issued: number | null }>): { added: number; updated: number } {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const councils = [...state.councils];
  const issued = { ...state.issued };
  let { profiles, documents } = state;
  let added = 0;
  for (const { issued: count, ...entry } of entries) {
    const i = councils.findIndex((c) => key(c.institute) === key(entry.institute) || key(c.short) === key(entry.short));
    if (i < 0) {
      councils.push({ ...entry, aliases: entry.aliases ?? [] });
      added++;
    } else {
      profiles = renamed(profiles, councils[i].institute, entry.institute);
      documents = renamed(documents, councils[i].institute, entry.institute);
      councils[i] = { ...entry, aliases: entry.aliases?.length ? entry.aliases : councils[i].aliases };
    }
    if (count) issued[entry.code] = Math.max(issued[entry.code] ?? 0, count);
  }
  councils.sort((a, b) => a.institute.localeCompare(b.institute));
  state = { ...state, councils, issued, profiles, documents };
  save();
  return { added, updated: entries.length - added };
}

/** Add one council, or change the one whose institute is `previous`. False when the name is taken. */
export function saveCouncil(previous: string | null, entry: LocalCouncilEntry): boolean {
  const others = state.councils.filter((c) => c.institute !== previous);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (others.some((c) => same(c.institute, entry.institute) || same(c.short, entry.short))) return false;
  const profiles = previous ? renamed(state.profiles, previous, entry.institute) : state.profiles;
  const documents = previous ? renamed(state.documents, previous, entry.institute) : state.documents;
  state = { ...state, profiles, documents, councils: [...others, entry].sort((a, b) => a.institute.localeCompare(b.institute)) };
  save();
  return true;
}

export function removeCouncil(institute: string): void {
  const { [institute]: _gone, ...profiles } = state.profiles;
  const { [institute]: _papers, ...documents } = state.documents;
  state = { ...state, profiles, documents, councils: state.councils.filter((c) => c.institute !== institute) };
  save();
}

/** A council without a recorded status is a Coordinator Institute (the President, Jan 2 2027). */
export function councilProfile(institute: string): CouncilProfile & { status: CouncilStatus } {
  const profile = Object.hasOwn(state.profiles, institute) ? state.profiles[institute] : EMPTY_PROFILE;
  return { ...profile, status: profile.status ?? "coordinator" };
}

const byDate = (a: { on: string | null }, b: { on: string | null }) => (a.on ?? "9999").localeCompare(b.on ?? "9999");

export function saveCouncilProfile(institute: string, profile: CouncilProfile): void {
  state = { ...state, profiles: { ...state.profiles, [institute]: { ...profile, history: [...profile.history].sort(byDate) } } };
  save();
}

/** One line of a council history list. */
export type CouncilRecord =
  | { kind: "status"; status: CouncilStatus }
  | { kind: "location"; city: string; province: string }
  | { kind: "firstMember"; on: string; name: string }
  | { kind: "official"; term: string; name: string; position: string }
  | { kind: "event"; event: CouncilEvent; on: string | null; note: string };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The profile with the record added; the same object when it was already there. */
export function withRecord(p: CouncilProfile, r: CouncilRecord): CouncilProfile {
  switch (r.kind) {
    case "status":
      return p.status === r.status ? p : { ...p, status: r.status };
    case "location":
      return p.city === r.city && p.province === r.province ? p : { ...p, city: r.city, province: r.province };
    case "firstMember":
      return p.firstMember?.on === r.on && p.firstMember.name === r.name ? p : { ...p, firstMember: { on: r.on, name: r.name } };
    case "official": {
      const { term, name, position } = r;
      return p.officials.some((o) => same(o.term, term) && same(o.name, name) && same(o.position, position)) ? p : { ...p, officials: [...p.officials, { term, name, position }] };
    }
    case "event": {
      const { event, on, note } = r;
      if (p.history.some((h) => h.event === event && h.on === on && same(h.note, note))) return p;
      return { ...p, history: [...(ONCE.includes(event) ? p.history.filter((h) => h.event !== event) : p.history), { event, on, note }] };
    }
  }
}

export function saveCouncilRecords(rows: Array<{ institute: string; record: CouncilRecord }>): void {
  const profiles = { ...state.profiles };
  for (const { institute, record } of rows) profiles[institute] = withRecord(Object.hasOwn(profiles, institute) ? profiles[institute] : EMPTY_PROFILE, record);
  for (const { institute } of rows) profiles[institute] = { ...profiles[institute], history: [...profiles[institute].history].sort(byDate) };
  state = { ...state, profiles };
  save();
}

// ── Documents ───────────────────────────────────────────────────────────

/** Newest version first within each type. */
export const councilDocuments = (institute: string): CouncilDocument[] =>
  [...(Object.hasOwn(state.documents, institute) ? state.documents[institute] : [])].sort((a, b) => b.version - a.version || (b.on ?? "").localeCompare(a.on ?? "") || b.id - a.id);

export const hasDocumentLink = (institute: string, type: CouncilDocument["type"], link: string): boolean => councilDocuments(institute).some((d) => d.type === type && d.link === link);

export function addCouncilDocument(institute: string, input: CouncilDocumentInput, file: CouncilDocument["file"], addedBy: string, byCouncil = false): CouncilDocument {
  const before = councilDocuments(institute);
  const version = input.version ?? Math.max(0, ...before.filter((d) => d.type === input.type).map((d) => d.version)) + 1;
  const doc: CouncilDocument = { ...input, version, file, id: state.nextDocumentId, addedBy, addedAt: new Date().toISOString(), ...(byCouncil && { byCouncil }) };
  state = { ...state, nextDocumentId: doc.id + 1, documents: { ...state.documents, [institute]: [...before, doc] } };
  noteInHistory(institute, doc);
  save();
  return doc;
}
/** The document's date belongs in the council's history too. */
function noteInHistory(institute: string, { type, on, title }: CouncilDocument): void {
  const profile = councilProfile(institute);
  if (type !== "other" && type in COUNCIL_EVENTS && on && !profile.history.some((h) => h.event === type && h.on === on)) saveCouncilProfile(institute, withRecord(profile, { kind: "event", event: type as CouncilEvent, on, note: title }));
}
/** When a council corrects or removes its own upload, the line it put into the history goes with it. */
function dropFromHistory(institute: string, { type, on, title, byCouncil }: CouncilDocument): void {
  const profile = councilProfile(institute), history = profile.history.filter((h) => !(h.event === type && h.on === on && h.note === title));
  if (byCouncil && type !== "other" && history.length < profile.history.length && !councilDocuments(institute).some((d) => d.type === type && d.on === on)) saveCouncilProfile(institute, { ...profile, history });
}

/** The document as it was, or undefined when it is gone. */
export function updateCouncilDocument(institute: string, id: number, input: CouncilDocumentInput, file?: CouncilDocument["file"]): CouncilDocument | undefined {
  const before = councilDocuments(institute).find((d) => d.id === id);
  if (!before) return undefined;
  const after = { ...before, ...input, version: input.version ?? before.version, ...(file !== undefined && { file }) };
  state = { ...state, documents: { ...state.documents, [institute]: state.documents[institute].map((d) => (d.id === id ? after : d)) } };
  if (before.byCouncil) { dropFromHistory(institute, before); noteInHistory(institute, after); }
  save();
  return before;
}

export function removeCouncilDocument(institute: string, id: number): CouncilDocument | undefined {
  const before = councilDocuments(institute).find((d) => d.id === id);
  if (before) {
    state = { ...state, documents: { ...state.documents, [institute]: state.documents[institute].filter((d) => d.id !== id) } };
    dropFromHistory(institute, before);
    save();
  }
  return before;
}

/** True for every spelling of this council's name. Remembers them, because thousands of members share a few dozen. */
export function councilTest(institute: string): (text: string | null | undefined) => boolean {
  const known = new Map<string, boolean>();
  return (text) => {
    if (!text) return false;
    if (!known.has(text)) known.set(text, councilFor(text)?.institute === institute);
    return known.get(text)!;
  };
}

/** Member by name, leaving out names that two members of the council share. */
export function membersByName(members: Array<{ id: number; name: string }>): Record<string, number> {
  const ids = new Map<string, number | null>();
  for (const m of members) {
    const key = personKey(m.name);
    if (key) ids.set(key, ids.has(key) ? null : m.id);
  }
  return Object.fromEntries(Array.from(ids).filter((e): e is [string, number] => e[1] !== null));
}

/** Everything the council page shows: the saved profile plus what the portal's own accounts say. */
export function councilOverview(council: LocalCouncilEntry) {
  const profile = councilProfile(council.institute);
  const ours = councilTest(council.institute);
  const members = membersWithCouncil().filter((m) => ours(m.localCouncil));
  const first = members.reduce<(typeof members)[number] | null>((a, m) => (!a || m.joined < a.joined ? m : a), null);
  const fromPortal = first && { on: pakistanDay(first.joined), name: first.name };
  const byName = membersByName(members);
  const national = listNationalOfficials().filter((o) => ours(o.council));
  const inOffice = nationalOfficialAccounts().filter((o) => ours(o.localCouncil));
  const named = [...profile.officials, ...national, ...inOffice, ...(profile.firstMember ? [profile.firstMember] : [])].map((o) => personKey(o.name));
  return {
    council: { ...council, name: councilName(council) },
    profile,
    members: members.length,
    memberList: members.map(({ id, name, membershipId, status, joined }) => ({ id, name, membershipId, status, joined })).sort((a, b) => a.name.localeCompare(b.name)),
    firstMember: fromPortal && (!profile.firstMember || fromPortal.on < profile.firstMember.on) ? fromPortal : profile.firstMember,
    accounts: councilOfficialAccounts().filter((o) => ours(o.localCouncil)).map(({ name, position }) => ({ name, position })),
    national: national.map(({ term, group, name, position, until }) => ({ term, group, name, position, until })),
    nationalAccounts: inOffice.map(({ name, position, group }) => ({ name, position, group })),
    documents: councilDocuments(council.institute),
    /** Members the officials' names lead to, by personKey. */
    people: Object.fromEntries(named.filter((k) => Object.hasOwn(byName, k)).map((k) => [k, byName[k]])),
  };
}

export { councilName };
