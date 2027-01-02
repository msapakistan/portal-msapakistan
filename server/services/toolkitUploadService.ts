/** Files of the National Office that replace or add to the toolkit, kept term by term. A new term starts with the files that the portal makes. */
import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { portalSnapshots } from "../../drizzle/schema";
import { hasWords, toolkitOf, toolOf, UPLOAD_TYPES, type ToolGroup, type ToolId, type ToolkitFile, type UploadInput, type UploadType } from "@shared/councilToolkit";
import type { WorkType } from "@shared/councilWork";
import type { ToolWords } from "@shared/toolkitWords";
import { registerSnapshotStore } from "./snapshotStore";

export type Upload = { id: string; term: string; types: WorkType[]; tool: ToolId | null; group: ToolGroup; title: string; text: string; name: string; format: UploadType; by: string; on: string; /** Words changed on the portal, kept as JSON; the portal still makes the file. */ words?: true };
type Hidden = { term: string; type: WorkType; tool: ToolId };
/** A council's own version of a Word file or slides, for one term. It goes before every version of the National Office. */
export type OwnCopy = { id: string; term: string; council: string; tool: ToolId; by: string; on: string };
let state: { uploads: Upload[]; hidden: Hidden[]; own: OwnCopy[] } = { uploads: [], hidden: [], own: [] };
const save = registerSnapshotStore("council-toolkit", () => state, (saved: Partial<typeof state>) => { state = { uploads: saved.uploads ?? [], hidden: saved.hidden ?? [], own: saved.own ?? [] }; });

// Each file is a row of its own, read only when someone opens it.
const memory = new Map<string, string>(), key = (id: string) => `toolkit:${id}`;
const database = async () => (await import("../db")).getDb();
async function keep(id: string, data: string) { const db = await database(); if (db) await db.insert(portalSnapshots).values({ name: key(id), data }); else memory.set(key(id), data); }
async function bytes(id: string): Promise<string | null> {
  const db = await database();
  if (!db) return memory.get(key(id)) ?? null;
  return (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, key(id))).limit(1))[0]?.data ?? null;
}
async function drop(ids: string[]) { if (!ids.length) return; const db = await database(); if (db) await db.delete(portalSnapshots).where(inArray(portalSnapshots.name, ids.map(key))); else ids.forEach((id) => memory.delete(key(id))); }
export function resetToolkitForTests(): void { state = { uploads: [], hidden: [], own: [] }; memory.clear(); }

export const uploadsOf = (term: string): Upload[] => state.uploads.filter((u) => u.term === term);
export const hiddenOf = (term: string): Hidden[] => state.hidden.filter((h) => h.term === term);
export const termsUsed = (): string[] => Array.from(new Set([...state.uploads, ...state.hidden].map((x) => x.term)));
export const findUpload = (id: string): Upload | undefined => state.uploads.find((u) => u.id === id);

/** What a kind of council gets in a term, in the order of the page. */
export function filesFor(type: WorkType, term: string, council?: string): ToolkitFile[] {
  const mine = uploadsOf(term).filter((u) => u.types.includes(type)), hidden = new Set(hiddenOf(term).filter((h) => h.type === type).map((h) => h.tool));
  const own = (u: Upload) => ({ name: u.name, by: u.by, on: u.on });
  return [
    ...toolkitOf(type).filter((id) => !hidden.has(id)).map((id): ToolkitFile => { const t = toolOf(id), u = mine.find((x) => x.tool === id); return { id, group: t.group, title: t.title, text: t.text, format: u?.format ?? t.format, own: u ? own(u) : null, ...(council && hasWords(id) && { council: ownFile(council, term, id) }) }; }).map((f) => (f.council ? { ...f, format: toolOf(f.id as ToolId).format } : f)),
    ...mine.filter((u) => !u.tool).map((u): ToolkitFile => ({ id: u.id, group: u.group, title: u.title, text: u.text, format: u.format, own: own(u) })),
  ];
}
const behind = (type: WorkType, term: string, id: string) => uploadsOf(term).find((x) => x.types.includes(type) && (x.tool ? x.tool === id : x.id === id));
/** The words changed on the portal, or null. */
export async function savedWords(type: WorkType, term: string, id: string): Promise<ToolWords | null> {
  const u = behind(type, term, id);
  if (!u?.words) return null;
  const data = await bytes(u.id);
  if (!data) throw new Error(`The words of ${u.id} are missing`);
  return wordsFrom(data);
}
function wordsFrom(data: string): ToolWords {
  const words = JSON.parse(data) as ToolWords;
  // Slides saved before they had layouts only knew "cover".
  return "slides" in words ? { slides: words.slides.map(({ cover, ...s }: (typeof words.slides)[number] & { cover?: boolean }) => (cover ? { ...s, layout: "cover" } : s)) } : words;
}
const ownCopy = (council: string, term: string, tool: string) => state.own.find((o) => o.council === council && o.term === term && o.tool === tool);
const ownFile = (council: string, term: string, tool: string) => { const o = ownCopy(council, term, tool); return o ? { by: o.by, on: o.on } : null; };
/** The words that a council changed for itself, or null. */
export async function ownWords(council: string, term: string, tool: string): Promise<ToolWords | null> {
  const o = ownCopy(council, term, tool);
  if (!o) return null;
  const data = await bytes(o.id);
  if (!data) throw new Error(`The words of ${o.id} are missing`);
  return wordsFrom(data);
}
/** Keeps a council's own words; null goes back to the version of the National Office. */
export async function saveOwnWords(council: string, term: string, tool: ToolId, words: ToolWords | null, by: string, on: string): Promise<void> {
  const old = ownCopy(council, term, tool), id = randomUUID();
  if (words) await keep(id, JSON.stringify(words));
  state = { ...state, own: [...state.own.filter((o) => o !== old), ...(words ? [{ id, term, council, tool, by, on }] : [])] };
  save();
  if (old) await drop([old.id]);
}
/** The uploaded file behind an entry, or null when the portal makes it. */
export async function uploadedFile(type: WorkType, term: string, id: string): Promise<{ data: Buffer; format: UploadType; mime: string } | null> {
  const u = behind(type, term, id);
  if (!u || u.words) return null;
  const data = await bytes(u.id);
  if (!data) throw new Error(`The uploaded file ${u.id} is missing`);
  return { data: Buffer.from(data, "base64"), format: u.format, mime: UPLOAD_TYPES[u.format] };
}

/** Takes these kinds away from uploads; an upload that nobody uses any more is deleted. */
async function release(match: (u: Upload) => boolean, types: readonly WorkType[]): Promise<void> {
  const gone: string[] = [];
  const uploads = state.uploads.flatMap((u) => { if (!match(u)) return [u]; const left = u.types.filter((t) => !types.includes(t)); if (!left.length) { gone.push(u.id); return []; } return [{ ...u, types: left }]; });
  state = { ...state, uploads };
  save();
  await drop(gone);
}
export async function addUpload(v: UploadInput, format: UploadType, by: string, on: string, words?: true): Promise<Upload> {
  const id = randomUUID(), types = Array.from(new Set(v.types));
  await keep(id, v.data);
  if (v.tool) { await release((u) => u.term === v.term && u.tool === v.tool, types); setHidden(v.term, types, v.tool, false); }
  const t = v.tool ? toolOf(v.tool) : v, u: Upload = { id, term: v.term, types, tool: v.tool, group: t.group, title: t.title, text: t.text, name: v.name, format, by, on, ...(words && { words }) };
  state = { ...state, uploads: [...state.uploads, u] };
  save();
  return u;
}
export const removeUpload = (id: string, types: readonly WorkType[]): Promise<void> => release((u) => u.id === id, types);
export function setHidden(term: string, types: readonly WorkType[], tool: ToolId, hide: boolean): void {
  const rest = state.hidden.filter((h) => !(h.term === term && h.tool === tool && types.includes(h.type)));
  state = { ...state, hidden: hide ? [...rest, ...types.map((type) => ({ term, type, tool }))] : rest };
  save();
}
/** Copies the uploads and hidden files of an earlier term. What the new term already has stays. */
export async function copyTerm(from: string, to: string, by: string, on: string): Promise<number> {
  const hidden = [...state.hidden];
  let copied = 0;
  for (const u of uploadsOf(from)) {
    const types = u.types.filter((t) => !uploadsOf(to).some((x) => x.types.includes(t) && (u.tool ? x.tool === u.tool : !x.tool && x.title === u.title)) && !(u.tool && hidden.some((h) => h.term === to && h.type === t && h.tool === u.tool)));
    const data = types.length ? await bytes(u.id) : null;
    if (!data) continue;
    const id = randomUUID();
    await keep(id, data);
    state = { ...state, uploads: [...state.uploads, { ...u, id, term: to, types, by, on }] };
    copied++;
  }
  const more = hidden.filter((h) => h.term === from && !hidden.some((x) => x.term === to && x.type === h.type && x.tool === h.tool) && !uploadsOf(to).some((u) => u.tool === h.tool && u.types.includes(h.type)));
  state = { ...state, hidden: [...state.hidden, ...more.map((h) => ({ ...h, term: to }))] };
  save();
  return copied;
}
