/** National officials of every term, kept as one saved list. */
import { NATIONAL_GROUPS, type NationalOfficial, type NationalOfficialInput } from "@shared/nationalOfficials";
import { registerSnapshotStore } from "./snapshotStore";

type State = { nextId: number; officials: NationalOfficial[] };
const initial = (): State => ({ nextId: 1, officials: [] });
let state = initial();
const save = registerSnapshotStore("national-officials", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });

export function resetNationalOfficialsForTests(): void {
  state = initial();
}

const key = (o: Pick<NationalOfficialInput, "term" | "name" | "position">) => [o.term.replace("/", "-"), o.name, o.position].map((s) => s.trim().toLowerCase()).join("|");
export const hasNationalOfficial = (o: NationalOfficialInput, except?: number): boolean => state.officials.some((x) => x.id !== except && key(x) === key(o));
export const officialKey = key;

/** Newest term first, then by group, in the order they were added. */
export const listNationalOfficials = (): NationalOfficial[] =>
  [...state.officials].sort((a, b) => b.term.localeCompare(a.term) || NATIONAL_GROUPS.indexOf(a.group) - NATIONAL_GROUPS.indexOf(b.group) || a.id - b.id);

export const findNationalOfficial = (id: number) => state.officials.find((o) => o.id === id);

/** True when the same entry is saved without a council and this one has it. */
export const fillsCouncil = (o: NationalOfficialInput): boolean => Boolean(o.council) && state.officials.some((x) => !x.council && key(x) === key(o));

/** Adds the new entries; one that is already there without a council gets its council. */
export function addNationalOfficials(rows: NationalOfficialInput[]): void {
  const officials = [...state.officials];
  let { nextId } = state;
  for (const row of rows) {
    const at = officials.findIndex((x) => !x.council && key(x) === key(row));
    if (at >= 0 && row.council) officials[at] = { ...officials[at], council: row.council };
    else officials.push({ ...row, id: nextId++ });
  }
  state = { nextId, officials };
  save();
}

export function updateNationalOfficial(id: number, input: NationalOfficialInput): void {
  state = { ...state, officials: state.officials.map((o) => (o.id === id ? { ...input, id } : o)) };
  save();
}

export function removeNationalOfficial(id: number): void {
  state = { ...state, officials: state.officials.filter((o) => o.id !== id) };
  save();
}
