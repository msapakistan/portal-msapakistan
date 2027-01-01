/**
 * Saved designs of the membership letter, one set per term: the live version, earlier versions,
 * and the pictures and fonts they use. Signatures and stamps live only here
 * (in the database), never in the public repository.
 */
import { createHash } from "crypto";
import PDFDocument from "pdfkit";
import { DEFAULT_LETTER_DESIGN, LETTER_FILE_FORMAT, letterAssetIds, type LetterDesign } from "@shared/letterDesign";
import { DEFAULT_LETTER_TERMS, termForDate, termUntil, type LetterTerm } from "@shared/letterTerms";
import { registerSnapshotStore } from "./snapshotStore";

export class LetterDesignError extends Error {}

type Version = { id: number; termId: number; savedAt: string; savedBy: string; design: LetterDesign };
/** Versions are newest first; a term's first one is what its members get. */
type State = { nextId: number; terms: LetterTerm[]; versions: Version[]; termDates?: number };
type Asset = { dataUrl: string; addedAt: string };

/** Per term, so a busy term never pushes out an old one. */
const KEEP_VERSIONS = 15;
/** Uploads that were never saved into a design are dropped after a day. */
const UNUSED_ASSET_MS = 24 * 60 * 60 * 1000;
const MAX_ASSET_CHARS = 4_000_000;
const MAX_PIXELS = 12_000_000;

const initial = (): State => ({ nextId: 1, terms: DEFAULT_LETTER_TERMS, versions: [], termDates: 1 });
let state = initial();
let assets: Record<string, Asset> = {};

const save = registerSnapshotStore(
  "letter-design",
  () => state,
  (saved: Partial<State>) => {
    state = { ...initial(), ...saved };
    // 2026-27 first started on 31 October; move it once, then leave dates to the editor.
    if (saved.termDates === undefined) {
      state.terms = state.terms.map((t) => (t.name === "2026-27" && t.from === "2026-10-31" ? { ...t, from: "2026-10-01" } : t));
      state.termDates = 1;
    }
    // Designs saved before terms, and before the two seal settings, existed.
    const newest = state.terms[state.terms.length - 1].id;
    state.versions = state.versions.map((v) => ({ ...v, termId: v.termId ?? state.terms.find((t) => t.name === v.design.term)?.id ?? newest, design: { ...v.design, sealStyle: v.design.sealStyle ?? "faint", sealImage: v.design.sealImage ?? null } }));
  }
);
// Apart from the designs, so changing a word doesn't rewrite every picture.
const saveAssets = registerSnapshotStore(
  "letter-design-assets",
  () => assets,
  (saved: Record<string, Asset> | null) => { assets = saved ?? {}; }
);

export function resetLetterDesignForTests(): void {
  state = initial();
  assets = {};
}

export function letterTermFor(joined: Date): LetterTerm {
  return termForDate(state.terms, joined);
}

/** The design used for members who joined in this term; null until one has been saved. */
export function savedLetterDesign(termId: number): LetterDesign | null {
  const term = state.terms.find((t) => t.id === termId);
  const version = state.versions.find((v) => v.termId === termId);
  return term && version ? { ...version.design, term: term.name } : null;
}

function termOrThrow(id: number): LetterTerm {
  const term = state.terms.find((t) => t.id === id);
  if (!term) throw new LetterDesignError("That term no longer exists. Please reload the page.");
  return term;
}

export function letterDesignForEditing(termId = letterTermFor(new Date()).id) {
  const term = termOrThrow(termId);
  const saved = savedLetterDesign(termId);
  return {
    termId,
    terms: state.terms.map((t) => ({ ...t, until: termUntil(state.terms, t.id), saved: state.versions.some((v) => v.termId === t.id) })),
    design: saved ?? { ...DEFAULT_LETTER_DESIGN, term: term.name },
    saved: Boolean(saved),
    versions: state.versions.filter((v) => v.termId === termId).map(({ id, savedAt, savedBy }) => ({ id, savedAt, savedBy })),
  };
}

export function saveLetterTerms(terms: LetterTerm[]): void {
  const lost = state.terms.find((t) => !terms.some((n) => n.id === t.id) && state.versions.some((v) => v.termId === t.id));
  if (lost) throw new LetterDesignError(`Term ${lost.name} has a saved letter, so it can't be removed.`);
  state.terms = terms;
  save();
}

export function letterVersion(id: number): LetterDesign | null {
  const version = state.versions.find((v) => v.id === id);
  return version ? { ...version.design, term: termOrThrow(version.termId).name } : null;
}

export function letterAssetUrl(id: string): string | null {
  return Object.hasOwn(assets, id) ? assets[id].dataUrl : null;
}

export function letterAssetBuffer(id: string | null): Buffer | null {
  const url = id ? letterAssetUrl(id) : null;
  return url ? Buffer.from(url.slice(url.indexOf(",") + 1), "base64") : null;
}

function pixelsOf(buf: Buffer): number {
  if (buf.subarray(1, 4).toString("latin1") === "PNG") return buf.readUInt32BE(16) * buf.readUInt32BE(20);
  // JPEG: the size is in the first start-of-frame marker.
  for (let i = 2; i + 9 < buf.length && buf[i] === 0xff; i += 2 + buf.readUInt16BE(i + 2)) {
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return buf.readUInt16BE(i + 5) * buf.readUInt16BE(i + 7);
    }
  }
  return Infinity;
}

/** Store a picture or font after checking that a letter can really use it. */
export function addLetterAsset(dataUrl: string, kind: "image" | "font"): string {
  const pattern = kind === "image" ? /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/ : /^data:[\w./+-]*;base64,[A-Za-z0-9+/]+=*$/;
  if (dataUrl.length > MAX_ASSET_CHARS) throw new LetterDesignError("That file is too large. Please use one under 3 MB.");
  if (!pattern.test(dataUrl)) {
    throw new LetterDesignError(kind === "image" ? "Please use a PNG or JPEG picture." : "Please use a TTF or OTF font file.");
  }
  const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  try {
    const doc = new PDFDocument();
    if (kind === "image") {
      if (pixelsOf(buf) > MAX_PIXELS) throw new Error("too many pixels");
      doc.image(buf, 0, 0, { width: 10 });
    } else {
      doc.font(buf).text("Aa");
    }
  } catch {
    throw new LetterDesignError(kind === "image" ? "That picture can't be used. Try saving it again as PNG." : "That font file can't be used.");
  }
  const id = createHash("sha256").update(dataUrl).digest("hex").slice(0, 32);
  if (!Object.hasOwn(assets, id)) {
    assets[id] = { dataUrl, addedAt: new Date().toISOString() };
    saveAssets();
  }
  return id;
}

function requireAssets(design: LetterDesign): void {
  if (letterAssetIds(design).some((id) => !letterAssetUrl(id))) {
    throw new LetterDesignError("A picture or font in this design is missing. Please upload it again.");
  }
}

export function saveLetterDesign(termId: number, design: LetterDesign, savedBy: string): void {
  const { name } = termOrThrow(termId);
  requireAssets(design);
  const own = state.versions.filter((v) => v.termId === termId).slice(0, KEEP_VERSIONS - 1);
  state.versions = [
    { id: state.nextId++, termId, savedAt: new Date().toISOString(), savedBy, design: { ...design, term: name } },
    ...own,
    ...state.versions.filter((v) => v.termId !== termId),
  ];
  save();

  const used = new Set(state.versions.flatMap((v) => letterAssetIds(v.design)));
  const cutoff = Date.now() - UNUSED_ASSET_MS;
  const kept = Object.entries(assets).filter(([id, a]) => used.has(id) || Date.parse(a.addedAt) > cutoff);
  if (kept.length !== Object.keys(assets).length) {
    assets = Object.fromEntries(kept);
    saveAssets();
  }
}

export function exportLetterDesign(design: LetterDesign) {
  requireAssets(design);
  return {
    format: LETTER_FILE_FORMAT,
    design,
    assets: Object.fromEntries(letterAssetIds(design).map((id) => [id, letterAssetUrl(id)!])),
  };
}

/** Take in a design file. Its pictures are checked and stored like any upload. */
export function importLetterDesign(file: { design: LetterDesign; assets: Record<string, string> }): LetterDesign {
  const { design } = file;
  const take = (id: string | null, kind: "image" | "font") => {
    if (!id) return null;
    if (!Object.hasOwn(file.assets, id)) throw new LetterDesignError("This design file is incomplete.");
    return addLetterAsset(file.assets[id], kind);
  };
  return {
    ...design,
    background: take(design.background, "image"),
    sealImage: take(design.sealImage, "image"),
    fonts: {
      text: take(design.fonts.text, "font"),
      italic: take(design.fonts.italic, "font"),
      bold: take(design.fonts.bold, "font"),
      heading: take(design.fonts.heading, "font"),
      script: take(design.fonts.script, "font"),
    },
    officials: design.officials.map((o) => ({ ...o, signature: take(o.signature, "image"), stamp: take(o.stamp, "image") })),
  };
}
