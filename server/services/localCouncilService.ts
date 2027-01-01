/** The local council list, and the next free membership ID for each council. */
import {
  councilName,
  DEFAULT_COUNCILS,
  formatMembershipId,
  matchCouncil,
  MEMBERSHIP_ID_FORMAT,
  type LocalCouncilEntry,
} from "@shared/localCouncils";
import { EMPTY_PROFILE, ONCE, type CouncilEvent, type CouncilProfile, type CouncilStatus } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { allMembershipIds, councilOfficialAccounts, membersWithCouncil } from "./memberAccountService";
import { registerSnapshotStore } from "./snapshotStore";

type State = {
  councils: LocalCouncilEntry[];
  /** Highest number already issued per code, including IDs the portal never held. */
  issued: Record<string, number>;
  /** By institute. */
  profiles: Record<string, CouncilProfile>;
};
const initial = (): State => ({ councils: structuredClone(DEFAULT_COUNCILS), issued: {}, profiles: {} });
let state = initial();
const save = registerSnapshotStore(
  "local-councils",
  () => state,
  (saved: Partial<State>) => {
    state = { ...initial(), ...saved };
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

function renamed(profiles: State["profiles"], from: string, to: string): State["profiles"] {
  if (from === to || !Object.hasOwn(profiles, from)) return profiles;
  const { [from]: profile, ...rest } = profiles;
  return { ...rest, [to]: profile };
}

/** Add councils, or update the ones with the same institute or short name. Returns how many were new. */
export function saveCouncils(entries: Array<Omit<LocalCouncilEntry, "aliases"> & { aliases: string[] | null; issued: number | null }>): { added: number; updated: number } {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const councils = [...state.councils];
  const issued = { ...state.issued };
  let profiles = state.profiles;
  let added = 0;
  for (const { issued: count, ...entry } of entries) {
    const i = councils.findIndex((c) => key(c.institute) === key(entry.institute) || key(c.short) === key(entry.short));
    if (i < 0) {
      councils.push({ ...entry, aliases: entry.aliases ?? [] });
      added++;
    } else {
      profiles = renamed(profiles, councils[i].institute, entry.institute);
      councils[i] = { ...entry, aliases: entry.aliases?.length ? entry.aliases : councils[i].aliases };
    }
    if (count) issued[entry.code] = Math.max(issued[entry.code] ?? 0, count);
  }
  councils.sort((a, b) => a.institute.localeCompare(b.institute));
  state = { councils, issued, profiles };
  save();
  return { added, updated: entries.length - added };
}

/** Add one council, or change the one whose institute is `previous`. False when the name is taken. */
export function saveCouncil(previous: string | null, entry: LocalCouncilEntry): boolean {
  const others = state.councils.filter((c) => c.institute !== previous);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (others.some((c) => same(c.institute, entry.institute) || same(c.short, entry.short))) return false;
  const profiles = previous ? renamed(state.profiles, previous, entry.institute) : state.profiles;
  state = { ...state, profiles, councils: [...others, entry].sort((a, b) => a.institute.localeCompare(b.institute)) };
  save();
  return true;
}

export function removeCouncil(institute: string): void {
  const { [institute]: _gone, ...profiles } = state.profiles;
  state = { ...state, profiles, councils: state.councils.filter((c) => c.institute !== institute) };
  save();
}

export const councilProfile = (institute: string): CouncilProfile =>
  Object.hasOwn(state.profiles, institute) ? state.profiles[institute] : EMPTY_PROFILE;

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

/** Everything the council page shows: the saved profile plus what the portal's own accounts say. */
export function councilOverview(council: LocalCouncilEntry) {
  const profile = councilProfile(council.institute);
  // Thousands of members share a few dozen spellings.
  const known = new Map<string, boolean>();
  const ours = (c: string | null) => {
    if (!c) return false;
    if (!known.has(c)) known.set(c, councilFor(c)?.institute === council.institute);
    return known.get(c)!;
  };
  const members = membersWithCouncil().filter((m) => ours(m.localCouncil));
  const first = members.reduce<(typeof members)[number] | null>((a, m) => (!a || m.joined < a.joined ? m : a), null);
  const fromPortal = first && { on: pakistanDay(first.joined), name: first.name };
  return {
    council: { ...council, name: councilName(council) },
    profile,
    members: members.length,
    firstMember: fromPortal && (!profile.firstMember || fromPortal.on < profile.firstMember.on) ? fromPortal : profile.firstMember,
    accounts: councilOfficialAccounts().filter((o) => ours(o.localCouncil)).map(({ name, position }) => ({ name, position })),
  };
}

export { councilName };
