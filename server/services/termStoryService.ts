/** Messages and chosen activities of each term's report. Photos are rows of their own and only read when shown. */
import { randomUUID } from "crypto";
import { MAX_HIGHLIGHTS, MESSAGE_POST_IDS, type Highlight, type messageInput, type MessagePost, type highlightInput, type Picture, type PictureInput, type StoryMessage, type TermStory, type termStoryPart } from "@shared/termStory";
import type { z } from "zod";
import { deleteEvidence, readEvidence, saveEvidence } from "./memberEditRequestService";
import { registerSnapshotStore } from "./snapshotStore";

let stories: Record<string, TermStory> = {};
const save = registerSnapshotStore("activity-report-stories", () => stories, (saved: Record<string, TermStory>) => { stories = { ...saved }; });
/** Terms whose national report has messages or activities, also before its activities are imported. */
export const storyTerms = (): string[] => Object.entries(stories).filter(([k, s]) => k.endsWith("|") && (s.highlights.length || Object.keys(s.messages).length)).map(([k]) => k.slice(0, -1));
const keyOf = (term: string, council: string) => `${term}|${council}`;
const empty = (): TermStory => ({ messages: {}, highlights: [] });
export const termStory = (term: string, council: string): TermStory => stories[keyOf(term, council)] ?? empty();
const change = (term: string, council: string, to: (s: TermStory) => TermStory) => { stories = { ...stories, [keyOf(term, council)]: to(termStory(term, council)) }; save(); };
const drop = (pictures: Picture[]) => deleteEvidence(pictures.map(({ key, name }) => ({ key, name })));

/** Keeps the pictures of `old` that are still named, and saves the new ones. Returns the ones to delete too. */
async function pictures(next: PictureInput[], old: Picture[]): Promise<{ now: Picture[]; gone: Picture[] }> {
  const now: Picture[] = [];
  for (const p of next) {
    const caption = p.caption, kept = p.key ? old.find((o) => o.key === p.key) : undefined;
    if (kept) now.push({ ...kept, caption });
    else if (p.data) { const [f] = await saveEvidence([{ name: p.name || "Photo", data: p.data }]); now.push({ ...f, caption }); }
  }
  return { now, gone: old.filter((o) => !now.some((n) => n.key === o.key)) };
}

export async function saveMessage(term: string, council: string, post: MessagePost, input: z.infer<typeof messageInput>, by: string): Promise<void> {
  const old = termStory(term, council).messages[post], { now, gone } = await pictures(input.photo ? [input.photo] : [], old?.photo ? [old.photo] : []);
  const same = old?.agreed && old.text === input.text && old.name === input.name;
  const message: StoryMessage = { name: input.name, position: input.position, text: input.text, photo: now[0] ?? null, agreed: input.agreed && input.text ? (same ? old.agreed : { by, at: new Date().toISOString() }) : null };
  change(term, council, (s) => ({ ...s, messages: { ...s.messages, [post]: message } }));
  await drop(gone);
}

export async function saveHighlight(term: string, council: string, id: string | null, input: z.infer<typeof highlightInput>): Promise<void> {
  const old = termStory(term, council).highlights.find((h) => h.id === id);
  if (id && !old) throw new Error("This activity is no longer in the report. Please reload the page.");
  if (!old && termStory(term, council).highlights.length >= MAX_HIGHLIGHTS) throw new Error(`A report shows up to ${MAX_HIGHLIGHTS} activities. Remove one first.`);
  const { now, gone } = await pictures(input.photos, old?.photos ?? []);
  const next: Highlight = { id: old?.id ?? randomUUID(), title: input.title, line: input.line, text: input.text, photos: now };
  change(term, council, (s) => ({ ...s, highlights: old ? s.highlights.map((h) => (h.id === old.id ? next : h)) : [...s.highlights, next] }));
  await drop(gone);
}

export async function removeHighlight(term: string, council: string, id: string): Promise<void> {
  const old = termStory(term, council).highlights.find((h) => h.id === id);
  if (!old) return;
  change(term, council, (s) => ({ ...s, highlights: s.highlights.filter((h) => h.id !== id) }));
  await drop(old.photos);
}

export function moveHighlight(term: string, council: string, id: string, by: -1 | 1): void {
  change(term, council, (s) => {
    const list = [...s.highlights], from = list.findIndex((h) => h.id === id), to = from + by;
    if (from >= 0 && to >= 0 && to < list.length) [list[from], list[to]] = [list[to], list[from]];
    return { ...s, highlights: list };
  });
}

/** Adds what a content file has and the report does not have yet. Nothing already written is replaced, and its messages wait as drafts. */
export async function addStory(part: z.infer<typeof termStoryPart>, by: string): Promise<{ messages: number; highlights: number }> {
  const { term, council } = part, done = { messages: 0, highlights: 0 };
  for (const post of MESSAGE_POST_IDS) {
    const m = part.messages[post];
    if (!m || termStory(term, council).messages[post]?.text) continue;
    await saveMessage(term, council, post, { ...m, agreed: false }, by);
    done.messages++;
  }
  for (const h of part.highlights) {
    const now = termStory(term, council).highlights;
    if (now.length >= MAX_HIGHLIGHTS || now.some((o) => o.title.toLowerCase() === h.title.toLowerCase())) continue;
    await saveHighlight(term, council, null, h);
    done.highlights++;
  }
  return done;
}

const all = (s: TermStory) => [...Object.values(s.messages).flatMap((m) => (m?.photo ? [m.photo] : [])), ...s.highlights.flatMap((h) => h.photos)];
/** Only pictures of these reports, never another file that is kept the same way. */
export async function storyPicture(key: string): Promise<string | null> {
  return Object.values(stories).some((s) => all(s).some((p) => p.key === key)) ? readEvidence(key) : null;
}
export async function storyPictures(s: TermStory): Promise<Map<string, Buffer>> {
  const found = new Map<string, Buffer>();
  for (const p of all(s)) { const data = await readEvidence(p.key); if (data) found.set(p.key, Buffer.from(data.slice(data.indexOf(",") + 1), "base64")); }
  return found;
}
export function resetStoriesForTests(): void { stories = {}; }
