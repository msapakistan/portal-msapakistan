/** The local council list, and the next free membership ID for each council. */
import {
  councilName,
  DEFAULT_COUNCILS,
  formatMembershipId,
  matchCouncil,
  MEMBERSHIP_ID_FORMAT,
  type LocalCouncilEntry,
} from "@shared/localCouncils";
import { allMembershipIds } from "./memberAccountService";
import { registerSnapshotStore } from "./snapshotStore";

type State = {
  councils: LocalCouncilEntry[];
  /** Highest number already issued per code, including IDs the portal never held. */
  issued: Record<string, number>;
};
const initial = (): State => ({ councils: structuredClone(DEFAULT_COUNCILS), issued: {} });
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

/** Add councils, or update the ones with the same institute or short name. Returns how many were new. */
export function saveCouncils(entries: Array<LocalCouncilEntry & { issued: number | null }>): { added: number; updated: number } {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const councils = [...state.councils];
  const issued = { ...state.issued };
  let added = 0;
  for (const { issued: count, ...entry } of entries) {
    const i = councils.findIndex((c) => key(c.institute) === key(entry.institute) || key(c.short) === key(entry.short));
    if (i < 0) {
      councils.push(entry);
      added++;
    } else {
      councils[i] = { ...entry, aliases: entry.aliases.length ? entry.aliases : councils[i].aliases };
    }
    if (count) issued[entry.code] = Math.max(issued[entry.code] ?? 0, count);
  }
  councils.sort((a, b) => a.institute.localeCompare(b.institute));
  state = { councils, issued };
  save();
  return { added, updated: entries.length - added };
}

/** Add one council, or change the one whose institute is `previous`. False when the name is taken. */
export function saveCouncil(previous: string | null, entry: LocalCouncilEntry): boolean {
  const others = state.councils.filter((c) => c.institute !== previous);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (others.some((c) => same(c.institute, entry.institute) || same(c.short, entry.short))) return false;
  state = { ...state, councils: [...others, entry].sort((a, b) => a.institute.localeCompare(b.institute)) };
  save();
  return true;
}

export function removeCouncil(institute: string): void {
  state = { ...state, councils: state.councils.filter((c) => c.institute !== institute) };
  save();
}

export { councilName };
