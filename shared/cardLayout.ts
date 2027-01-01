/**
 * Where everything sits on the membership card. The card on the screen
 * (client/src/components/MembershipCard.tsx) and the print PDF
 * (server/services/documentService.ts) both read it, so they stay the same.
 * Units: the face is 340 x 214.
 */
export const CARD = { w: 340, h: 214, pad: 16 };
export const CARD_PATHS = {
  headerNavy: "M0 0 H340 V30 C270 36 170 44 0 42 Z",
  headerGreen: "M150 42 C230 41 290 32 340 18 V30 C270 36 210 42 150 42 Z",
  headerGold: "M0 43.5 C170 45.5 270 37.5 340 31.5",
  // Front: a slim band along the bottom edge that answers the header.
  edgeNavy: "M0 205 C110 209 230 208 340 201 V214 H0 Z",
  edgeGreen: "M170 208 C240 207.4 295 204.4 340 200 V204.4 C295 208.4 240 210 170 208 Z",
  // Back: the full-width footer band.
  bandNavy: "M0 188 C120 186 240 182 340 172 V214 H0 Z",
  bandGreen: "M150 186 C230 184 300 179 340 170 V178 C290 185 220 188 150 188 Z",
};
/** The faint emblem behind the details. */
export const EMBLEM_AT = { x: 206, y: 50, w: 118 };

export const PHOTO = { x: 16, y: 53, w: 66, h: 84, r: 8 };
export const STATUS = { y: 143, h: 10 };
export const DETAILS = { x: 100, y: 50, w: 224, labels: 62, gap: 4.5 };
/** Both signatures get the same box, centred over lines of the same length. */
export const SIGN = { w: 88, left: 16, right: 236, line: 184, label: 188.5, box: { w: 78, h: 24 } };
export const VALID = { x: 118, w: 104, y: 172 };
export const QR = { x: 16, y: 54, size: 90, code: 78 };
export const BACK = { x: 126, w: 198, statement: 52, id: 77, dates: 104, second: 84, terms: 128, step: 11.5 };

export const BACK_TERMS = ["Valid only while the membership is active.", "Property of MSA Pakistan. Return it on request.", "Lost card: email vpm@msapakistan.org."];

/** The name on one line while it stays readable, else on two. */
export function nameSize(name: string): number {
  for (const [letters, size] of [[19, 16], [22, 14.5], [25, 13], [30, 11.5]]) if (name.length <= letters) return size;
  return name.length <= 52 ? 12 : 10;
}
/** Long colleges and degrees take more lines in smaller type. They are never cut. */
export function valueSize(value: string): number {
  return value.length <= 34 ? 7.8 : value.length <= 72 ? 7.2 : 6.2;
}
/** The degree in full, with the year of graduation or of study. */
export const programmeOf = (c: { discipline: string; graduationYear: number | null; yearOfStudy: string }): string =>
  [c.discipline, c.graduationYear ? String(c.graduationYear) : c.yearOfStudy].filter(Boolean).join(" – ") || "—";
