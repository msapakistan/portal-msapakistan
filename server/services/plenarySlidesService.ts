/** The plenary presentation of each assembly, once the plenary team changed it. Until then the portal makes it. */
import { eq } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import type { Slide } from "@shared/slideDesign";
import { registerSnapshotStore } from "./snapshotStore";

export type PlenaryEntry = { assembly: number; by: string; on: string };
let state: { decks: PlenaryEntry[] } = { decks: [] };
const save = registerSnapshotStore("plenary-slides", () => state, (saved: Partial<typeof state>) => { state = { decks: saved.decks ?? [] }; });
const memory = new Map<string, string>(), key = (assembly: number) => `plenary-slides:${assembly}`;
const database = async () => (await import("../db")).getDb();
export function resetPlenarySlidesForTests(): void { state = { decks: [] }; memory.clear(); }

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
  state = { decks: [...state.decks.filter((d) => d.assembly !== assembly), ...(data ? [{ assembly, by, on }] : [])] };
  save();
  if (!data) { if (db) await db.delete(portalSnapshots).where(eq(portalSnapshots.name, name)); else memory.delete(name); }
}
