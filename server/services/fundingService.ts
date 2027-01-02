/** Funding requests with their decisions, and officials' declarations of interest. */
import type { Choice } from "@shared/departures";
import type { FundingInput, FundingState, Level } from "@shared/funding";
import { registerSnapshotStore } from "./snapshotStore";

export type SavedFile = { key: string; name: string };
export type Funding = FundingInput & {
  id: number; state: FundingState; level: Level; askedOn: string;
  by: { id: number; name: string; position: string; council: string | null };
  files: SavedFile[]; receipts: SavedFile[];
  /** People who declared an interest in this request; they take no part in it. */
  recused: number[];
  votes: Array<{ userId: number; name: string; choice: Choice }>;
  decision: { ok: boolean; level: Level | "supco"; by: string; why: string; on: string; tally: string | null } | null;
  /** Both must agree before money leaves the account (15.4.4). */
  release: { president: string | null; vpf: string | null };
  payment: { on: string; note: string } | null; spent: number | null;
  log: Array<{ at: string; by: string; what: string }>;
};
export type Declaration = { userId: number; name: string; position: string; term: string; text: string; on: string };
type State = { nextId: number; requests: Funding[]; declarations: Declaration[] };
const initial = (): State => ({ nextId: 1, requests: [], declarations: [] });
let state = initial();
const save = registerSnapshotStore("funding", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
export function resetFundingForTests(): void { state = initial(); }

export const listFunding = (): Funding[] => [...state.requests].reverse();
export const findFunding = (id: number) => state.requests.find((r) => r.id === id);
export function addFunding(r: Omit<Funding, "id">): Funding {
  const row = { ...r, id: state.nextId };
  state = { ...state, nextId: state.nextId + 1, requests: [...state.requests, row] };
  save();
  return row;
}
export function updateFunding(id: number, change: Partial<Funding>, by: string, what: string): Funding {
  state = { ...state, requests: state.requests.map((r) => (r.id === id ? { ...r, ...change, log: [...r.log, { at: new Date().toISOString(), by, what }] } : r)) };
  save();
  return findFunding(id)!;
}
export const listDeclarations = () => state.declarations;
export function declare(d: Declaration): void {
  state = { ...state, declarations: [...state.declarations.filter((x) => !(x.userId === d.userId && x.term === d.term)), d] };
  save();
}
