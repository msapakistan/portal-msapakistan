/** The plenary presentation: the portal makes its slides from the assembly, and the team's work lies on top, so that new agenda points, motions and results still come in. */
import { z } from "zod";
import type { Slide } from "./slideDesign";

/** A slide with a name of its own that stays the same when slides come in before it. */
export type DeckSlide = Slide & { key: string };
export type DeckWork = {
  /** Slides with other words than the portal's, and the team's own slides. */
  edits: Record<string, Slide>;
  own: string[];
  /** In the order in which they were moved: a slide and the one it stands behind; null is the start. */
  moves: Array<[key: string, after: string | null]>;
  removed: string[];
  /** Goes up with every change to a slide, so that nobody saves over somebody else's words. */
  revs: Record<string, number>;
  /** A presentation from before slides had keys: only the team's own slides are shown. */
  only?: boolean;
};
export const noWork = (): DeckWork => ({ edits: {}, own: [], moves: [], removed: [], revs: {} });
export const slideKey = z.string().regex(/^[a-zA-Z0-9:.-]{1,120}$/);
export const MAX_DECK = 300;

/** All slides in order, also the deleted ones. */
function arranged(portal: DeckSlide[], w: DeckWork): DeckSlide[] {
  const base = w.only ? [] : portal, all = new Map<string, DeckSlide>(base.map((s) => [s.key, w.edits[s.key] ? { ...w.edits[s.key], key: s.key } : s]));
  for (const key of w.own) if (w.edits[key]) all.set(key, { ...w.edits[key], key });
  const order = base.map((s) => s.key);
  for (const [key, after] of w.moves) {
    if (!all.has(key)) continue;
    const from = order.indexOf(key), to = after === null ? 0 : order.indexOf(after) + 1;
    // What it stood behind is gone: a slide of the portal goes to its usual place, an own one to the end.
    if (after !== null && !to) { if (from < 0) order.push(key); continue; }
    if (from >= 0) order.splice(from, 1);
    order.splice(after === null ? 0 : order.indexOf(after) + 1, 0, key);
  }
  for (const key of w.own) if (all.has(key) && !order.includes(key)) order.push(key);
  return order.map((k) => all.get(k)!);
}
export const deletedSlides = (portal: DeckSlide[], w: DeckWork): DeckSlide[] => arranged(portal, w).filter((s) => w.removed.includes(s.key));
export const deckSlides = (portal: DeckSlide[], w: DeckWork): DeckSlide[] => numbered(arranged(portal, w).filter((s) => !w.removed.includes(s.key)));

/** Agenda points and motions are counted in the order in which they stand. */
export function numbered(slides: DeckSlide[]): DeckSlide[] {
  const count: Record<string, number> = {};
  return slides.map((s) => {
    const kind = s.title.match(/^(Agenda point|Procedural motion|Motion)( \d+)?$/i)?.[1];
    if (!kind) return s;
    const n = (count[kind.toLowerCase()] = (count[kind.toLowerCase()] ?? 0) + 1);
    return { ...s, title: `${kind} ${n}`, ...(s.mark && /^agenda/i.test(kind) ? { mark: `${n}. ${s.mark.replace(/^\d+\.\s*/, "")}` } : {}) };
  });
}

const colour = z.string().regex(/^[0-9A-F]{6}$/i, "Choose a colour");
export const brandInput = z.object({ main: colour, second: colour, /** Base64; null takes it away, without one it stays. */ logo: z.string().max(2_000_000, "The logo can be 1.5 MB at most").nullable().optional(), back: z.string().max(2_800_000, "The background can be 2 MB at most").nullable().optional() });
export const MSAP_COLOURS = { main: "1F4788", second: "0F7F68" } as const;
/** The colour itself, or as much darker as white paper needs for its words. */
export function readable(hex: string): string {
  let c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = () => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  while (1.05 / (light() + 0.05) < 4.5) c = c.map((v) => Math.floor(v * 0.94));
  return c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}
