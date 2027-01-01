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

export function addNationalOfficials(rows: NationalOfficialInput[]): void {
  const added = rows.map((o, i) => ({ ...o, id: state.nextId + i }));
  state = { nextId: state.nextId + rows.length, officials: [...state.officials, ...added] };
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
