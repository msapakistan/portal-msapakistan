/** The plenary presentation of each assembly and the team that works with it. Until someone changes the slides, the portal makes them. */
import { eq } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import type { PlenarySeat } from "@shared/plenaryTeam";
import type { Slide } from "@shared/slideDesign";
import { registerSnapshotStore } from "./snapshotStore";

export type PlenaryEntry = { assembly: number; by: string; on: string; /** Goes up with every change, so that open screens follow. */ version: number };
type State = { decks: PlenaryEntry[]; teams: Record<string, PlenarySeat[]>; version: number };
const initial = (): State => ({ decks: [], teams: {}, version: 0 });
let state = initial();
const save = registerSnapshotStore("plenary-slides", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved, decks: (saved.decks ?? []).map((d) => ({ ...d, version: d.version ?? 1 })) }; });
const memory = new Map<string, string>(), key = (assembly: number) => `plenary-slides:${assembly}`;
const database = async () => (await import("../db")).getDb();
export function resetPlenarySlidesForTests(): void { state = initial(); memory.clear(); }

export const plenaryEntry = (assembly: number): PlenaryEntry | null => state.decks.find((d) => d.assembly === assembly) ?? null;
export async function savedPlenary(assembly: number): Promise<Slide[] | null> {
  if (!plenaryEntry(assembly)) return null;
  const db = await database(), data = db ? (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, key(assembly))).limit(1))[0]?.data : memory.get(key(assembly));
  if (!data) throw new Error(`The plenary slides of assembly ${assembly} are missing`);
  return JSON.parse(data) as Slide[];
}
/** Null goes back to the slides that the portal makes. */
export async function savePlenary(assembly: number, slides: Slide[] | null, by: string, on: string): Promise<void> {
  const db = await database(), data = slides && JSON.stringify(slides), name = key(assembly);
  if (data) { if (db) await db.insert(portalSnapshots).values({ name, data }).onDuplicateKeyUpdate({ set: { data } }); else memory.set(name, data); }
  const version = state.version + 1;
  state = { ...state, version, decks: [...state.decks.filter((d) => d.assembly !== assembly), ...(data ? [{ assembly, by, on, version }] : [])] };
  save();
  if (!data) { if (db) await db.delete(portalSnapshots).where(eq(portalSnapshots.name, name)); else memory.delete(name); }
}
/** One change after the other, so that two people who save at the same moment don't lose each other's work. */
let queue: Promise<unknown> = Promise.resolve();
export function inTurn<T>(work: () => Promise<T>): Promise<T> { const next = queue.then(work, work); queue = next.catch(() => undefined); return next; }

export const teamOf = (assembly: number): PlenarySeat[] => state.teams[assembly] ?? [];
export function setSeat(assembly: number, seat: PlenarySeat | { userId: number; role: null }): void {
  const others = teamOf(assembly).filter((s) => s.userId !== seat.userId);
  state = { ...state, teams: { ...state.teams, [assembly]: seat.role ? [...others, seat] : others } };
  save();
}
/** What was prepared before the assembly was set up in the portal (0) goes to the assembly, once. */
export async function adoptDraft(assembly: number): Promise<void> {
  if (!assembly || (!plenaryEntry(0) && !teamOf(0).length)) return;
  const draft = plenaryEntry(0), slides = await savedPlenary(0);
  if (slides && draft && !plenaryEntry(assembly)) { await savePlenary(assembly, slides, draft.by, draft.on); await savePlenary(0, null, draft.by, draft.on); }
  const { 0: early = [], ...rest } = state.teams;
  state = { ...state, teams: { ...rest, [assembly]: [...teamOf(assembly), ...early.filter((s) => !teamOf(assembly).some((x) => x.userId === s.userId))] } };
  save();
}
