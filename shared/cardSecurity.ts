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
  return [0, 1, 2].map((k) => {
    const phase = (k * 2 * Math.PI) / 3;
    const points: string[] = [];
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * 2 * Math.PI;
      const rad = r * (0.42 + 0.26 * Math.cos(8 * a + phase));
      points.push(`${(x + rad * Math.cos(a)).toFixed(2)} ${(y + rad * Math.sin(a)).toFixed(2)}`);
    }
    return `M${points.join(" L")} Z`;
  });
}

export const SEAL_LETTER_SIZE = 2.7;

/** Letters around the seal's rim, each with its position and turn in degrees. */
export function sealLetters(): { ch: string; x: number; y: number; turn: number }[] {
  const text = "MSA PAKISTAN * GENUINE * ";
  const rim = SEAL.r * 0.775;
  return Array.from(text).flatMap((ch, i) => {
    if (ch === " ") return [];
    const a = (i / text.length) * 2 * Math.PI;
    return [{ ch, x: SEAL.x + rim * Math.sin(a), y: SEAL.y - rim * Math.cos(a), turn: (a * 180) / Math.PI }];
  });
}
