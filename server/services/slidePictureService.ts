/** Pictures for the slides: photos, mascots and partners' logos that officials add on the portal. The code is public, so none of them is kept in it. */
import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import { BOX_PICTURES, pictureName, type Slide } from "@shared/slideDesign";
import type { SlidePicture } from "./deckFile";
import { registerSnapshotStore } from "./snapshotStore";

export type PictureEntry = { name: string; id: string; type: "png" | "jpg"; by: string; on: string; /** The institute it belongs to; without one it is for everyone. */ council?: string };
let state: { pictures: PictureEntry[] } = { pictures: [] };
const save = registerSnapshotStore("slide-pictures", () => state, (saved: Partial<typeof state>) => { state = { pictures: saved.pictures ?? [] }; });
const memory = new Map<string, string>(), key = (id: string) => `slide-picture:${id}`;
const database = async () => (await import("../db")).getDb();
export function resetPicturesForTests(): void { state = { pictures: [] }; memory.clear(); }

/** The pictures for everyone, and those of this council. */
export const listPictures = (council?: string | null): PictureEntry[] => state.pictures.filter((p) => !p.council || p.council === council).sort((a, b) => a.name.localeCompare(b.name));
async function drop(id: string) { const db = await database(); if (db) await db.delete(portalSnapshots).where(eq(portalSnapshots.name, key(id))); else memory.delete(key(id)); }
/** A picture with the same name takes the place of the old one. */
export async function savePicture(p: { name: string; type: "png" | "jpg"; data: string }, by: string, on: string, council?: string): Promise<void> {
  const id = randomUUID(), old = state.pictures.find((x) => x.name === p.name), db = await database();
  if (db) await db.insert(portalSnapshots).values({ name: key(id), data: p.data }); else memory.set(key(id), p.data);
  state = { pictures: [...state.pictures.filter((x) => x.name !== p.name), { name: p.name, id, type: p.type, by, on, ...(council && { council }) }] };
  save();
  if (old) await drop(old.id);
}
export const findPicture = (name: string): PictureEntry | undefined => state.pictures.find((x) => x.name === name);
export async function removePicture(name: string): Promise<boolean> {
  const old = state.pictures.find((x) => x.name === name);
  if (!old) return false;
  state = { pictures: state.pictures.filter((x) => x !== old) };
  save();
  await drop(old.id);
  return true;
}
async function read(entries: PictureEntry[]): Promise<Array<[string, string]>> {
  if (!entries.length) return [];
  const db = await database();
  if (!db) return entries.flatMap((e) => { const d = memory.get(key(e.id)); return d ? [[e.name, d] as [string, string]] : []; });
  const rows = new Map((await db.select().from(portalSnapshots).where(inArray(portalSnapshots.name, entries.map((e) => key(e.id))))).map((r) => [r.name, r.data]));
  return entries.flatMap((e) => { const d = rows.get(key(e.id)); return d ? [[e.name, d] as [string, string]] : []; });
}
export const readPicture = async (name: string): Promise<{ type: "png" | "jpg"; data: string } | null> => { const e = state.pictures.find((x) => x.name === name), [found] = e ? await read([e]) : []; return found ? { type: e!.type, data: found[1] } : null; };
/** The pictures that these slides show. A picture of another council is left out. */
export async function slidePictures(slides: Slide[], council?: string): Promise<Map<string, SlidePicture>> {
  const wanted = new Set(slides.flatMap((s) => [s.picture, ...(s.layout && BOX_PICTURES[s.layout] ? (s.cards ?? []).map(([t]) => `${BOX_PICTURES[s.layout!]}-${pictureName(t)}`) : []), ...(s.layout === "pair" && !s.picture ? ["logo-ifmsa"] : [])]));
  const entries = listPictures(council).filter((p) => wanted.has(p.name)), types = new Map(entries.map((e) => [e.name, e.type]));
  return new Map((await read(entries)).map(([name, data]) => [name, { type: types.get(name)!, data: Buffer.from(data, "base64") }]));
}
