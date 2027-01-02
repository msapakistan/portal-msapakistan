/**
 * Security print on the membership card, shared by the on-screen card
 * (client/src/components/MembershipCard.tsx) and the print PDF
 * (server/services/documentService.ts) so both draw the same marks.
 * All sizes are in card units: the face is 340 x 214 (1 unit = 0.252 mm).
 */
export const MICROTEXT_WORD = "MSAPAKISTAN";

/** Repeated word that fills a line of `width` units at `size` units high. */
export function microtext(width: number, size: number): string {
  // 0.72 em is the word's average letter width in the card's bold type.
  const count = Math.max(1, Math.round(width / (MICROTEXT_WORD.length * size * 0.72)));
  return MICROTEXT_WORD.repeat(count);
}

/** The same for one member's own text, such as the name and the ID. The last repeat is cut where the line ends. */
export function ownMicrotext(own: string, width: number, size: number): string {
  const letters = Math.max(1, Math.floor(width / (size * 0.72)));
  return own.repeat(Math.ceil(letters / own.length)).slice(0, letters).trimEnd();
}
export const microtextOf = (name: string, id: string): string => `${[MICROTEXT_WORD, name.trim().toUpperCase(), id.trim()].filter(Boolean).join(" \u00b7 ")} \u00b7 `;

/** The same ID always gives the same row of values from 0 to 1. Not secret: it only makes each card's pattern its own. */
function valuesOf(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** One closed line around (x, y) whose distance from it swings `waves` times, as true curves that stay smooth at any zoom. */
function ring(x: number, y: number, r: number, swing: number, waves: number, phase: number, steps: number): string {
  const step = (2 * Math.PI) / steps, show = (px: number, py: number) => `${px.toFixed(3)} ${py.toFixed(3)}`;
  /** The point at an angle, moved along the line's direction there. */
  const at = (i: number, along: number) => {
    const a = i * step, d = r + swing * Math.cos(waves * a + phase), turn = -swing * waves * Math.sin(waves * a + phase), k = (along * step) / 3;
    return show(x + d * Math.cos(a) + k * (turn * Math.cos(a) - d * Math.sin(a)), y + d * Math.sin(a) + k * (turn * Math.sin(a) + d * Math.cos(a)));
  };
  return `M${at(0, 0)}${Array.from({ length: steps }, (_, i) => `C${at(i, 1)} ${at(i + 1, -1)} ${at(i + 1, 0)}`).join("")}Z`;
}

/** The large fine-line pattern behind the text, drawn from the member's ID. Each entry is one band. */
export function cardRosette(id: string, x: number, y: number, r: number): string[] {
  const next = valuesOf(`rosette|${id}`);
  return [[0.82, 0.18], [0.44, 0.18]].map(([at, swing]) => {
    const waves = 8 + Math.floor(next() * 9), turn = next() * Math.PI;
    return Array.from({ length: 8 }, (_, i) => ring(x, y, at * r, swing * r, waves, turn + (i / 8) * 2 * Math.PI, waves * 8)).join("");
  });
}
export const ROSETTE_AT = { x: 222, y: 118, r: 92 };

/** The gold seal on the back. */
export const GOLD_SEAL = { x: 301, y: 97, r: 21 };
export const GOLD = { light: "#F7E3A1", mid: "#D2A33C", dark: "#8A6217", ink: "#5E410B", paper: "#FFF9E6" };
export function goldSeal(id: string) {
  const { x, y, r } = GOLD_SEAL, next = valuesOf(`seal|${id}`), waves = 11 + Math.floor(next() * 11), turn = next() * Math.PI;
  return {
    edge: ring(x, y, r * 0.965, r * 0.035, 40, 0, 320),
    pattern: Array.from({ length: 5 }, (_, i) => ring(x, y, r * 0.53, r * 0.08, waves, turn + (i / 5) * 2 * Math.PI, waves * 8)).join(""),
    letters: rimLetters(`MSA PAKISTAN * ${id || "SAMPLE"} * `, x, y, r * 0.75), size: 2.9, emblem: r * 0.66,
  };
}

/** Heights of the faint microtext rows printed among the wave lines. */
export const MICROTEXT_ROWS = [60, 81, 102, 123, 144, 165];

/**
 * Seal centred on the photo's right edge: half on the photo, half on the card,
 * in the gap before the member's details, so it never touches text. A swapped
 * photo breaks the pattern.
 */
export const SEAL = { x: 82, y: 113, r: 12.6 };

/** Interlaced rosette curves of the seal, as closed SVG path data. */
export function sealRosette(): string[] {
  const { x, y, r } = SEAL;
  return [0, 1, 2].map((k) => ring(x, y, r * 0.42, r * 0.26, 8, (k * 2 * Math.PI) / 3, 64));
}

export const SEAL_LETTER_SIZE = 2.7;

/** Letters around the seal's rim, each with its position and turn in degrees. */
export function sealLetters(): { ch: string; x: number; y: number; turn: number }[] {
  return rimLetters("MSA PAKISTAN * GENUINE * ", SEAL.x, SEAL.y, SEAL.r * 0.775);
}
function rimLetters(text: string, x: number, y: number, rim: number): { ch: string; x: number; y: number; turn: number }[] {
  return Array.from(text).flatMap((ch, i) => {
    if (ch === " ") return [];
    const a = (i / text.length) * 2 * Math.PI;
    return [{ ch, x: x + rim * Math.sin(a), y: y - rim * Math.cos(a), turn: (a * 180) / Math.PI }];
  });
}
