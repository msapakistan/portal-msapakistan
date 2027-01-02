/**
 * The committee designs, drawn after the association's 2023-24 certificates:
 * a coloured side panel for coordinators, a two-part panel for the organizing
 * committee, and a patterned frame for participants. Everything is vector, so
 * it prints sharply at any size.
 */
import { COMMITTEES } from "@shared/activities";
import type { Pen } from "./certificatePdf";
import { checkAt, microtext, rosette, seal } from "./certificateSecurity";
import { EMBLEM_BOX, LOGO_PATHS } from "@shared/letterArt";

const W = 2000, H = 1414;
const INK = "#1F2A37", SOFT = "#5B6776", RULE = "#B8C2CC", DARK = "#232126";
/** Strong is for large text and panels, bright for accents, deep for shade. */
type Colours = { strong: string; bright: string; deep: string };
const COLOURS: Record<string, Colours> = {
  SCOPH: { strong: "#DD5A16", bright: "#F8A04B", deep: "#B9430B" },
  SCORA: { strong: "#B01C2A", bright: "#E05A64", deep: "#6E0F1A" },
  SCOME: { strong: "#37313D", bright: "#8B8394", deep: "#1C1820" },
  SCOPE: { strong: "#0677B5", bright: "#4DB4E6", deep: "#05507E" },
  SCORE: { strong: "#2D489B", bright: "#7088D6", deep: "#1B2C66" },
  SCORP: { strong: "#4C7D30", bright: "#93BF6E", deep: "#31541E" },
  SCOWA: { strong: "#7B3587", bright: "#BB82C5", deep: "#4F1E58" },
  GEN: { strong: "#106E5B", bright: "#4FB39B", deep: "#1B355E" },
};

export function drawCommitteeDesign(pen: Pen): void {
  const committee = pen.c.committee && Object.hasOwn(COMMITTEES, pen.c.committee) ? (pen.c.committee as keyof typeof COMMITTEES) : null;
  const look = { k: COLOURS[committee ?? "GEN"], short: committee, field: committee ? COMMITTEES[committee] : "" };
  ({ coordinator, committee: organizer, participant })[pen.c.role](pen, look);
}
type Look = { k: Colours; short: string | null; field: string };

const number = (pen: Pen) => pen.c.number ?? "Given when issued";
const issued = (pen: Pen) => pen.c.issuedOn.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

function emblem({ doc }: Pen, x: number, y: number, width: number, opacity: number, colour?: string) {
  doc.save().translate(x, y).scale(width / EMBLEM_BOX.w).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y).fillOpacity(opacity);
  LOGO_PATHS.slice(0, 13).forEach(([own, d]) => doc.path(d).fill(colour ?? own));
  doc.restore();
}
/** Text running upwards, its baseline on x. */
function upright(pen: Pen, t: string, x: number, bottom: number, font: Parameters<Pen["put"]>[3], size: number, colour: string, spacing = 0) {
  pen.doc.save().rotate(-90, { origin: [x, bottom] });
  pen.put(t, x, bottom, font, size, colour, spacing);
  pen.doc.restore();
}
/** The code on a white card, with how to use it. */
function scan(pen: Pen, x: number, y: number, side: number, colour: string, note: string) {
  const { doc, c } = pen;
  doc.roundedRect(x, y, side, side, 14).fill("#FFFFFF");
  if (c.verifyUrl) pen.qr(x + 14, y + 14, side - 28, INK);
  else pen.centred("QR code", x + side / 2, y + side / 2 + 8, "sans", 24, SOFT);
  pen.centred("Scan to verify", x + side / 2, y + side + 32, "sans", 23, note);
  void colour;
}

/** Everything right of a side panel: the two appreciation designs share it. */
function body(pen: Pen, x: number, top: number, k: Colours) {
  const { c, doc } = pen;
  pen.put("This certificate is proudly presented to", x, top, "sansBold", 36, INK);
  const size = pen.fit(c.name, "name", 150, 1230, 64);
  pen.put(c.name, x, top + 140, "name", size, k.deep);
  doc.rect(x, top + 176, 1230, 3).fill(RULE);
  doc.rect(x, top + 174, 170, 7).fill(k.strong);
  microtext(pen, x, top + 190, 1230, k.strong);
  pen.sentence({ x, y: top + 238, width: 1230, height: 190, size: 36, centre: false, text: "sans", bold: "sansBold", colour: INK });
  const n = Math.min(3, c.signatories.length), width = n === 3 ? 350 : 400, step = n === 3 ? 440 : 560;
  pen.signatures({ places: [0, 1, 2].map((i) => x + width / 2 + i * step), width, y: 1168, name: "sansBold", nameSize: 30, text: "sans", colour: SOFT, nameColour: INK, line: RULE, thick: 3, last: 1340 });
  pen.put(`Issued ${issued(pen)}`, x, 1380, "sans", 24, SOFT);
}

function coordinator(pen: Pen, { k, short, field }: Look) {
  const { doc } = pen;
  const P = 540, x = 665;
  doc.rect(0, 0, W, H).fill("#FFFFFF");
  doc.rect(P, 0, W - P, H).fill(pen.fade(P, 0, W, H, [0, "#FFFFFF"], [1, "#EEF1F4"]));
  emblem(pen, 1290, 560, 980, 0.05, INK);
  rosette(pen, 1280, 860, 520, k.bright);

  doc.rect(0, 0, P, H).fill(pen.fade(0, 0, P, H, [0, k.strong], [0.55, k.strong], [1, k.deep]));
  doc.save().rect(0, 0, P, H).clip();
  emblem(pen, -210, 430, 900, 0.1, "#FFFFFF");
  // Slanted bands, as on the older panels but without photographs.
  doc.fillOpacity(0.07);
  for (const [y, h] of [[250, 90], [1010, 180]] as const) doc.moveTo(0, y + 190).lineTo(P, y).lineTo(P, y + h).lineTo(0, y + h + 190).closePath().fill("#FFFFFF");
  doc.restore();
  doc.rect(P, 0, 10, H).fill(k.bright);

  ["MEDICAL", "STUDENTS\u2019", "ASSOCIATION", "OF PAKISTAN"].forEach((t, i) => pen.put(t, 78, 112 + i * 44, "sansBold", 31, "#FFFFFF", 9));
  pen.put("REFERENCE NO.", 78, 334, "sansBold", 20, "#FFFFFF", 5);
  pen.put(number(pen), 78, 372, "sansBold", pen.fit(number(pen), "sansBold", 32, 400, 20), "#FFFFFF");
  pen.put(checkAt(pen), 78, 406, "sans", 19, "#FFFFFF");
  seal(pen, 395, 650, 120);
  const name = short ?? "MSAP";
  upright(pen, name, 186, 1330, "sansBold", 132, "#FFFFFF", 2);
  upright(pen, field || "Medical students nationwide", 238, 1330, "sans", 30, "#FFFFFF", 1);
  scan(pen, 290, 1096, 190, k.deep, "#FFFFFF");

  pen.logo(1565, 72, 345);
  pen.put("CERTIFICATE", x - 6, 452, "head", 262, k.strong, 5);
  const wide = pen.widthOf("CERTIFICATE", "head", 262, 5) - 5;
  const line = pen.c.wording.line.toUpperCase();
  const size = pen.fit(line, "head", 104, wide - 40, 40);
  // Spaced out to the width of the word above it, when it is not too short for that.
  const gap = Math.min(26, (wide - pen.widthOf(line, "head", size)) / Math.max(1, line.length - 1));
  pen.put(line, x, 556, "head", size, k.bright, gap);
  body(pen, x, 660, k);
}

function organizer(pen: Pen, { k, short, field }: Look) {
  const { doc } = pen;
  const P = 560, split = 400, x = 690;
  doc.rect(0, 0, W, H).fill("#FFFFFF");
  emblem(pen, 1150, 330, 760, 0.045, INK);
  rosette(pen, 1290, 760, 520, k.bright);
  doc.rect(0, 0, P, split).fill(pen.fade(0, 0, P, split, [0, k.strong], [1, k.deep]));
  doc.save().rect(0, 0, P, split).clip();
  emblem(pen, 250, 20, 480, 0.12, "#FFFFFF");
  doc.restore();
  doc.rect(0, split, P, H - split).fill(DARK);
  doc.rect(W - 40, 0, 40, split).fill(k.strong);
  doc.rect(W - 40, split, 40, H - split).fill(DARK);

  const name = short ?? "MSA-Pakistan";
  pen.put(name, 74, 158, "sansBold", pen.fit(name, "sansBold", 104, 420, 50), "#FFFFFF");
  pen.put(field || "Medical students nationwide", 78, 208, "sans", 28, "#FFFFFF");
  pen.put("REFERENCE NO.", 78, 302, "sansBold", 20, "#FFFFFF", 5);
  pen.put(number(pen), 78, 342, "sansBold", pen.fit(number(pen), "sansBold", 32, 410, 20), "#FFFFFF");

  pen.put(checkAt(pen), 78, 374, "sans", 19, "#FFFFFF");
  seal(pen, 445, 850, 98);
  upright(pen, "CERTIFICATE", 232, 1340, "head", 222, "#FFFFFF", 4);
  const long = pen.widthOf("CERTIFICATE", "head", 222, 4) - 4, line = pen.c.wording.line.toUpperCase();
  // Shorter than the word beside it, which leaves the corner for the code.
  upright(pen, line, 322, 1340, "head", pen.fit(line, "head", 92, long - 250, 40), k.bright, 3);
  scan(pen, 330, 450, 176, k.deep, "#FFFFFF");

  pen.logo(x - 8, 92, 385);
  const title = "Organizing Committee";
  pen.put(title, 1880 - pen.widthOf(title, "sansBold", 34), 178, "sansBold", 34, k.strong);
  doc.rect(1880 - 120, 202, 120, 6).fill(k.bright);
  body(pen, x, 470, k);
}

function participant(pen: Pen, { k, short }: Look) {
  const { doc, c } = pen;
  doc.rect(0, 0, W, H).fill(k.strong);
  // The sheet, its corners cut round where the frame is plain.
  doc.path(`M0 270C0 200 60 150 150 150H1700V600H${W}V1120C${W} 1210 1940 1262 1850 1262H300V964H0Z`).fill("#FFFFFF");
  emblem(pen, 660, 360, 680, 0.045, INK);
  rosette(pen, 1000, 700, 530, k.bright);
  pattern(pen, k);

  pen.put("MEDICAL STUDENTS\u2019 ASSOCIATION OF PAKISTAN", 96, 86, "sansBold", 31, "#FFFFFF", 7);
  const motto = "medical students nationwide";
  pen.put(motto, 1890 - pen.widthOf(motto, "sansBold", 36), 1352, "sansBold", 36, "#FFFFFF");
  pen.put("REFERENCE NO.", 150, 232, "sansBold", 20, k.strong, 5);
  pen.put(number(pen), 150, 270, "sansBold", 30, INK);
  pen.put(checkAt(pen), 150, 300, "sans", 19, SOFT);
  seal(pen, 300, 490, 128);

  pen.logo(840, 170, 320);
  pen.centred("CERTIFICATE", 1000, 476, "head", 172, k.strong, 4);
  const line = c.wording.line.toUpperCase();
  pen.centred(line, 1000, 542, "head", pen.fit(line, "head", 68, 560, 34), k.deep, 11);
  [-2, -1, 0, 1, 2].forEach((i) => doc.save().translate(1000 + i * 44, 578).rotate(45).rect(-6, -6, 12, 12).fill(i % 2 ? k.bright : k.strong).restore());
  pen.centred("This certificate is proudly presented to", 1000, 632, "sansBold", 30, INK);
  pen.centred(c.name, 1000, 742, "name", pen.fit(c.name, "name", 132, 1180, 56), k.deep);
  doc.rect(400, 772, 1200, 3).fill(RULE);
  microtext(pen, 400, 785, 1200, k.strong);
  pen.sentence({ x: 1000, y: 820, width: 1190, height: 134, size: 32, centre: true, text: "sans", bold: "sansBold", colour: INK });

  const n = Math.min(3, c.signatories.length);
  pen.signatures({ places: { 1: [1000], 2: [720, 1280], 3: [560, 960, 1360] }[n] ?? [], width: 340, y: 1086, name: "sansBold", nameSize: 29, text: "sans", colour: SOFT, nameColour: INK, line: RULE, thick: 3, last: 1256 });
  if (short) upright(pen, short, 1932, 960, "sansBold", 92, k.strong, 2);
  scan(pen, 1745, 1000, 176, k.deep, SOFT);
  const date = `Issued ${issued(pen)}`;
  pen.put(date, 1660 - pen.widthOf(date, "sans", 24), 250, "sans", 24, SOFT);
}

/** Tiles of 150 around two corners. */
function pattern({ doc }: Pen, k: Colours) {
  const S = 150;
  const tile = (x: number, y: number, ground: string, draw: () => void) => {
    doc.save().rect(x, y, S, S).clip();
    doc.rect(x, y, S, S).fill(ground);
    doc.translate(x, y);
    draw();
    doc.restore();
  };
  const quarter = (cx: number, cy: number, r: number, colour: string) => doc.circle(cx, cy, r).fill(colour);
  const half = (colour: string) => doc.moveTo(0, 0).lineTo(S, 0).lineTo(0, S).closePath().fill(colour);
  const dots = (colour: string) => { for (let i = 0; i < 9; i++) doc.circle(28 + (i % 3) * 47, 28 + Math.floor(i / 3) * 47, 18).fill(colour); };
  const arrows = (a: string, b: string) => { doc.moveTo(0, 0).lineTo(75, 75).lineTo(0, 150).closePath().fill(a); doc.moveTo(75, 0).lineTo(150, 75).lineTo(75, 150).closePath().fill(b); };
  const ring = (ground: string, colour: string) => { doc.circle(75, 75, 70).fill(colour); doc.circle(75, 75, 32).fill(ground); };
  const leaf = (colour: string) => doc.moveTo(0, S).quadraticCurveTo(0, 0, S, 0).quadraticCurveTo(S, S, 0, S).fill(colour);
  const bars = (colour: string) => { for (let i = 0; i < 4; i++) doc.rect(i * 40 + 6, 0, 18, S).fill(colour); };
  const w = "#FFFFFF";

  // Top right, going round the corner.
  tile(1400, 0, k.strong, () => bars(k.bright));
  tile(1550, 0, k.strong, () => { doc.moveTo(S, 0).lineTo(75, 75).lineTo(S, S).closePath().fill(k.deep); doc.moveTo(75, 0).lineTo(0, 75).lineTo(75, S).closePath().fill(k.bright); });
  tile(1700, 0, k.deep, () => { quarter(0, S, 150, k.bright); quarter(0, S, 75, k.deep); });
  tile(1850, 0, k.bright, () => { doc.circle(75, 75, 75).fill(w); doc.rect(0, 0, 75, S).fill(k.strong); });
  tile(1700, 150, k.strong, () => half(k.deep));
  tile(1850, 150, k.strong, () => { quarter(75, 0, 75, k.bright); quarter(75, S, 75, w); });
  tile(1700, 300, w, () => dots(k.strong));
  tile(1850, 300, k.bright, () => leaf(k.deep));
  tile(1850, 450, k.deep, () => ring(k.deep, w));

  // Bottom left.
  tile(0, 664, w, () => ring(w, k.bright));
  tile(0, 814, w, () => { for (let i = 0; i < 4; i++) doc.rect(0, i * 40 + 6, S, 18).fill(k.bright); });
  tile(0, 964, w, () => arrows(k.strong, k.deep));
  tile(150, 964, k.deep, () => { doc.rect(48, 48, 54, 54).fill(w); });
  tile(0, 1114, k.bright, () => leaf(k.strong));
  tile(150, 1114, k.bright, () => { quarter(0, 75, 75, k.deep); quarter(S, 75, 75, k.strong); });
  tile(0, 1264, k.strong, () => { quarter(0, S, 150, k.deep); quarter(0, S, 75, k.bright); });
  tile(150, 1264, k.deep, () => half(k.bright));
  tile(300, 1264, k.strong, () => quarter(0, S, 150, k.deep));
  tile(450, 1264, k.strong, () => half(k.bright));
  tile(600, 1264, k.strong, () => { doc.moveTo(0, 75).lineTo(75, 0).lineTo(S, 75).closePath().fill(w); doc.moveTo(0, S).lineTo(75, 75).lineTo(S, S).closePath().fill(k.deep); });
}
