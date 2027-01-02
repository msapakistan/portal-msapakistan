/**
 * What makes a printed certificate hard to imitate: fine-line patterns and a
 * seal drawn from its own number, so no two are alike, and lettering too small
 * for most copiers. They support the check by number, they don't replace it.
 */
import { createHash } from "node:crypto";
import type { Pen } from "./certificatePdf";
import { EMBLEM_BOX, LOGO_PATHS } from "@shared/letterArt";

/** The same number always gives the same row of values from 0 to 1. */
function valuesOf(seed: string): () => number {
  let bytes = createHash("sha256").update(seed).digest(), at = 0;
  return () => {
    if (at + 2 > bytes.length) { bytes = createHash("sha256").update(bytes).digest(); at = 0; }
    at += 2;
    return bytes.readUInt16BE(at - 2) / 65_536;
  };
}
const seedOf = (pen: Pen) => pen.c.number ?? "sample";
const whole = (v: number, from: number, to: number) => from + Math.floor(v * (to - from + 1));

/** One closed line whose distance from the middle swings `waves` times. */
function ring({ doc }: Pen, cx: number, cy: number, r: number, swing: number, waves: number, phase: number) {
  const steps = Math.max(160, waves * 20);
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2, d = r + swing * Math.cos(waves * a + phase), x = cx + d * Math.cos(a), y = cy + d * Math.sin(a);
    if (i) doc.lineTo(x, y); else doc.moveTo(x, y);
  }
  doc.closePath();
}

/** The large pattern behind the text. Its petals, turns and rings come from the number. */
export function rosette(pen: Pen, cx: number, cy: number, radius: number, colour: string, opacity = 0.2) {
  const next = valuesOf(`rosette|${seedOf(pen)}`), { doc } = pen;
  doc.save().lineWidth(0.9).strokeOpacity(opacity);
  for (const [r, swing] of [[0.84, 0.16], [0.56, 0.16], [0.3, 0.12]] as const) {
    const waves = whole(next(), 8, 19), turn = next() * Math.PI, lines = whole(next(), 9, 12);
    for (let i = 0; i < lines; i++) ring(pen, cx, cy, r * radius, swing * radius, waves, turn + (i / lines) * Math.PI * 2);
  }
  doc.stroke(colour).restore();
}

/** A line of tiny repeated text with the name and the number. It stands for every rule on the page, and looks like one until it is enlarged. */
export function microtext(pen: Pen, x: number, y: number, width: number, colour: string) {
  const { doc, c } = pen, size = 6, once = `MSA-PAKISTAN \u00b7 ${c.name.toUpperCase()} \u00b7 ${c.number ?? "SAMPLE"} \u00b7 `;
  const times = Math.min(60, Math.ceil(width / pen.widthOf(once, "sansBold", size)) + 1);
  doc.save().rect(x, y - size, width, size * 1.4).clip();
  pen.put(once.repeat(times), x, y, "sansBold", size, colour);
  doc.restore();
}

/** Letters along a circle; `top` reads over it, otherwise under it. */
function around(pen: Pen, t: string, cx: number, cy: number, r: number, size: number, colour: string, top: boolean, spacing: number) {
  const widths = Array.from(t, (l) => pen.widthOf(l, "sansBold", size) + spacing), total = widths.reduce((a, b) => a + b, 0);
  let gone = -total / 2;
  Array.from(t).forEach((l, i) => {
    const turn = ((gone + widths[i] / 2) / r) * (180 / Math.PI) * (top ? 1 : -1);
    gone += widths[i];
    pen.doc.save().rotate(turn, { origin: [cx, cy] });
    pen.put(l, cx - (widths[i] - spacing) / 2, top ? cy - r : cy + r, "sansBold", size, colour);
    pen.doc.restore();
  });
}

const GOLD = { light: "#F7E3A1", mid: "#D2A33C", dark: "#8A6217", ink: "#5E410B" };
/** The gold seal: the association's name above, this certificate's number below. */
export function seal(pen: Pen, cx: number, cy: number, r: number) {
  const { doc } = pen, next = valuesOf(`seal|${seedOf(pen)}`);
  const gold = () => pen.fade(cx - r, cy - r, cx + r, cy + r, [0, GOLD.light], [0.35, GOLD.mid], [0.55, GOLD.light], [1, GOLD.dark]);
  ring(pen, cx, cy, r * 0.97, r * 0.03, 48, 0);
  doc.fill(gold());
  doc.circle(cx, cy, r * 0.9).fill("#FFF9E6");
  doc.save().lineWidth(r * 0.012).circle(cx, cy, r * 0.87).stroke(GOLD.dark).circle(cx, cy, r * 0.62).stroke(GOLD.dark).restore();
  const waves = whole(next(), 11, 23), turn = next() * Math.PI;
  doc.save().lineWidth(r * 0.006).strokeOpacity(0.8);
  for (let i = 0; i < 6; i++) ring(pen, cx, cy, r * 0.53, r * 0.075, waves, turn + (i / 6) * Math.PI * 2);
  doc.stroke(GOLD.mid).restore();
  around(pen, "MEDICAL STUDENTS\u2019 ASSOCIATION OF PAKISTAN", cx, cy, r * 0.71, r * 0.094, GOLD.ink, true, 0);
  around(pen, pen.c.number ?? "SAMPLE", cx, cy, r * 0.785, r * 0.094, GOLD.ink, false, 0);
  const width = r * 0.66, k = width / EMBLEM_BOX.w;
  doc.save().translate(cx - width / 2, cy - (EMBLEM_BOX.h * k) / 2).scale(k).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y);
  LOGO_PATHS.slice(0, 13).forEach(([, d]) => doc.path(d).fill(GOLD.dark));
  doc.restore();
}

/** Where anyone can check the number, for those who can't scan. */
export const checkAt = ({ c }: Pen): string => (c.verifyUrl ? `Check it at ${new URL(c.verifyUrl).host}/verify` : "");
