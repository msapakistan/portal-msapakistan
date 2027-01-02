/** What the plenary team changed on the presentation of each assembly, its logo and colours, and the team itself. The portal makes the rest of the slides. */
import { eq } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import { noWork, type DeckWork } from "@shared/plenaryDeck";
import type { PlenarySeat } from "@shared/plenaryTeam";
import { pictureType, type Slide } from "@shared/slideDesign";
import type { SlideBrand, SlidePicture } from "./deckFile";
import { registerSnapshotStore } from "./snapshotStore";

export type PlenaryEntry = { assembly: number; by: string; on: string };
export type Brand = { main: string; second: string; logo: boolean; back: boolean; /** Goes up with every change. */ version: number };
type State = { decks: PlenaryEntry[]; teams: Record<string, PlenarySeat[]>; brands: Record<string, Brand> };
const initial = (): State => ({ decks: [], teams: {}, brands: {} });
let state = initial();
const save = registerSnapshotStore("plenary-slides", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
const memory = new Map<string, string>(), key = (assembly: number) => `plenary-slides:${assembly}`, file = (assembly: number, what: "logo" | "back") => `assembly-${what}:${assembly}`;
const database = async () => (await import("../db")).getDb();
/** What was read from the database last, so that screens that ask every few seconds don't. */
const works = new Map<number, DeckWork>(), brandFiles = new Map<number, SlideBrand>();
export function resetPlenarySlidesForTests(): void { state = initial(); memory.clear(); works.clear(); brandFiles.clear(); }

async function read(name: string): Promise<string | null> { const db = await database(); return (db ? (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, name)).limit(1))[0]?.data : memory.get(name)) ?? null; }
async function write(name: string, data: string | null): Promise<void> {
  const db = await database();
  if (!db) { if (data === null) memory.delete(name); else memory.set(name, data); return; }
  if (data === null) await db.delete(portalSnapshots).where(eq(portalSnapshots.name, name)); else await db.insert(portalSnapshots).values({ name, data }).onDuplicateKeyUpdate({ set: { data } });
}

export const plenaryEntry = (assembly: number): PlenaryEntry | null => state.decks.find((d) => d.assembly === assembly) ?? null;
/** A presentation that was saved as a whole, before slides had keys, stays as it was. */
function asWork(saved: DeckWork | Slide[]): DeckWork {
  if (!Array.isArray(saved)) return { ...noWork(), ...saved };
  const own = saved.map((_, i) => `own:old-${i + 1}`);
  return { ...noWork(), only: true, own, edits: Object.fromEntries(own.map((k, i) => [k, saved[i]])), moves: own.map((k, i) => [k, i ? own[i - 1] : null]) };
}
export async function plenaryWork(assembly: number): Promise<DeckWork> {
  const known = works.get(assembly);
  if (known) return known;
  let work = noWork();
  if (plenaryEntry(assembly)) {
    const data = await read(key(assembly));
    if (!data) throw new Error(`The plenary slides of assembly ${assembly} are missing`);
    work = asWork(JSON.parse(data) as DeckWork | Slide[]);
  }
  works.set(assembly, work);
  return work;
}
/** Null goes back to the slides that the portal makes. */
export async function savePlenaryWork(assembly: number, work: DeckWork | null, by: string, on: string): Promise<void> {
  await write(key(assembly), work && JSON.stringify(work));
  works.set(assembly, work ?? noWork());
  const old = plenaryEntry(assembly);
  if (work ? old?.by === by && old.on === on : !old) return;
  state = { ...state, decks: [...state.decks.filter((d) => d.assembly !== assembly), ...(work ? [{ assembly, by, on }] : [])] };
  save();
}
/** One change after the other, so that two people who save at the same moment don't lose each other's work. */
let queue: Promise<unknown> = Promise.resolve();
export function inTurn<T>(work: () => Promise<T>): Promise<T> { const next = queue.then(work, work); queue = next.catch(() => undefined); return next; }

// ---- The logo and colours of an assembly
export const brandOf = (assembly: number): Brand | null => state.brands[assembly] ?? null;
const picture = (data: string | null): SlidePicture | undefined => { const type = data && pictureType(data); return type ? { data: Buffer.from(data, "base64"), type } : undefined; };
export async function slideBrand(assembly: number): Promise<SlideBrand | undefined> {
  const b = brandOf(assembly);
  if (!b) return undefined;
  let found = brandFiles.get(assembly);
  if (!found) { found = { main: b.main, second: b.second, logo: b.logo ? picture(await read(file(assembly, "logo"))) : undefined, back: b.back ? picture(await read(file(assembly, "back"))) : undefined }; brandFiles.set(assembly, found); }
  return found;
}
export async function saveBrand(assembly: number, b: { main: string; second: string; logo?: string | null; back?: string | null } | null): Promise<void> {
  const old = brandOf(assembly);
  for (const what of ["logo", "back"] as const) { const data = b ? b[what] : null; if (data !== undefined && (data || old?.[what])) await write(file(assembly, what), data); }
  const { [assembly]: _, ...brands } = state.brands, has = (what: "logo" | "back") => (b?.[what] === undefined ? Boolean(old?.[what]) : Boolean(b[what]));
  brandFiles.delete(assembly);
  state = { ...state, brands: b ? { ...brands, [assembly]: { main: b.main.toUpperCase(), second: b.second.toUpperCase(), logo: has("logo"), back: has("back"), version: (old?.version ?? 0) + 1 } } : brands };
  save();
}

// ---- The team
export const teamOf = (assembly: number): PlenarySeat[] => state.teams[assembly] ?? [];
export function setSeat(assembly: number, seat: PlenarySeat | { userId: number; role: null }): void {
  const others = teamOf(assembly).filter((s) => s.userId !== seat.userId);
  state = { ...state, teams: { ...state.teams, [assembly]: seat.role ? [...others, seat] : others } };
  save();
}
/** What was prepared before the assembly was set up in the portal (0) goes to the assembly, once. */
export async function adoptDraft(assembly: number): Promise<boolean> {
  const draft = plenaryEntry(0), early = teamOf(0), brand = brandOf(0);
  if (!assembly || (!draft && !early.length && !brand)) return false;
  if (draft && !plenaryEntry(assembly)) { await savePlenaryWork(assembly, await plenaryWork(0), draft.by, draft.on); await savePlenaryWork(0, null, draft.by, draft.on); }
  if (brand && !brandOf(assembly)) { await saveBrand(assembly, { ...brand, logo: brand.logo ? await read(file(0, "logo")) : null, back: brand.back ? await read(file(0, "back")) : null }); await saveBrand(0, null); }
  if (!early.length) return true;
  const { 0: _, ...rest } = state.teams;
  state = { ...state, teams: { ...rest, [assembly]: [...teamOf(assembly), ...early.filter((s) => !teamOf(assembly).some((x) => x.userId === s.userId))] } };
  save();
  return true;
}
