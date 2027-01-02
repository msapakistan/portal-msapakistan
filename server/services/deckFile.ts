/** PowerPoint files in the design of the Introduction Manual: every word, box and picture can be edited, and everything comes in with an animation. */
import fs from "fs";
import path from "path";
import { BOX_PICTURES, pictureName, type Slide, type SlideLook } from "@shared/slideDesign";
import { readable } from "@shared/plenaryDeck";
import type { Scene, SceneItem, SceneSource } from "@shared/slideScene";
import { MSAP_ASSETS_DIR } from "./documentService";
import { core, coreType, CORE, esc, HEAD, pack, REL, rels, types } from "./officeFiles";

export type SlidePicture = { data: Buffer; type: "png" | "jpg" };
/** The logo and colours of an assembly, in the place of those of MSA-Pakistan. */
export type SlideBrand = { main: string; second: string; logo?: SlidePicture; back?: SlidePicture };
export type DeckOptions = { brand?: SlideBrand; /** Pictures by name; without one a drawn panel takes its place. */ pictures?: Map<string, SlidePicture>; /** At the bottom of every slide. */ foot?: string };
type Box = [x: number, y: number, w: number, h: number];
type Effect = "fade" | "wipe" | "rise" | "zoom";
type Style = { size: number; colour?: string; grad?: [string, string]; bold?: boolean; italic?: boolean; font?: "head" | "tall"; caps?: boolean; align?: "l" | "ctr" | "r"; after?: number; wide?: number; bullet?: boolean; line?: number };
type Para = Style & { text: string };
type ShapeOptions = { name: string; words?: Para[]; fill?: string; clear?: number; grad?: [string, string]; edge?: string; form?: "rect" | "round" | "leaf" | "ellipse" | "pill" | "arch" | "slant"; anchor?: "t" | "ctr" | "b"; inset?: number | [number, number]; holder?: string; effect?: Effect; at?: number; to?: number };

const PX = 9525, W = 1280, H = 720, FILL_IN = "FFF2CC", NAVY = "14284A", GREEN = "0F7F68", INK = "1B2A3F";
const DRAW = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const GROUP = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;
const asset = (name: string) => fs.readFileSync(path.join(MSAP_ASSETS_DIR, name));
const COMMITTEES = { scome: ["050507", "3A2160"], scoph: ["E2592F", "F5A042"], scorp: ["5F8F35", "93C83F"], scora: ["8C1D26", "E01540"], score: ["182D6B", "1E5FB0"], scope: ["0B6FA0", "00AEE8"], scowa: ["3A1F5C", "8A3A94"] } as const;
type Committee = keyof typeof COMMITTEES;
const committeeOf = (t: string): Committee | null => { const k = t.trim().slice(0, 5).toLowerCase(); return Object.hasOwn(COMMITTEES, k) ? (k as Committee) : null; };

/** Colours that go with a background. */
function palette(look: SlideLook) {
  const light = look === "white" || look === "mist" || look === "plenary", own = Object.hasOwn(COMMITTEES, look);
  return light
    ? { light, ink: NAVY, soft: "4A5D75", grad: ["17488C", GREEN] as [string, string], panel: "EFF6F4", clear: 0, edge: "CFE0DB", lead: "33475F", pill: [NAVY, GREEN] as [string, string] }
    : { light, ink: "FFFFFF", soft: "D5E0EA", grad: (own ? ["FFFFFF", "FFFFFF"] : ["6FB4FF", "3FE0B4"]) as [string, string], panel: "FFFFFF", clear: 90, edge: own ? "FFFFFF" : "2FBF9B", lead: "E9F1F6", pill: (own ? ["FFFFFF", "FFFFFF"] : ["17488C", "12937A"]) as [string, string] };
}

const solid = (c: string, clear = 0) => `<a:solidFill><a:srgbClr val="${c}">${clear ? `<a:alpha val="${(100 - clear) * 1000}"/>` : ""}</a:srgbClr></a:solidFill>`;
const gradient = ([a, b]: [string, string], angle = 0) => `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${a}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${b}"/></a:gs></a:gsLst><a:lin ang="${angle * 60_000}" scaled="0"/></a:gradFill>`;
const FACE = { head: "Montserrat Black", tall: "Bebas Neue" } as const;
/** About how wide a letter is, as a part of its size. */
const LETTER = { head: 0.72, tall: 0.42, body: 0.59 } as const;
/** Lines that a text takes in a box of `w` pixels at `size` points. */
function linesOf(text: string, w: number, size: number, s: Partial<Style>): number {
  const letter = size * (4 / 3) * (s.caps && s.font === "head" ? 0.8 : LETTER[s.font ?? "body"] * (s.bold && !s.font ? 1.06 : 1)), most = Math.max(1, Math.floor(w / letter));
  return text.replace(/\*\*/g, "").split("\n").reduce((all, l) => { let lines = 1, at = 0; for (const word of l.split(" ")) { if (at && at + word.length > most) { lines++; at = 0; } at += word.length + 1; } return all + lines; }, 0);
}
/** The largest size up to `p.size` at which these paragraphs fit, all made smaller alike. */
function fitted(words: Para[], w: number, h: number): Para[] {
  const tall = (k: number) => words.reduce((s, p) => s + linesOf(p.text, w - (p.bullet ? 22 : 0), p.size * k, p) * p.size * k * (4 / 3) * (p.line ?? (p.font === "tall" ? 1.05 : 1.24)) + (p.after ?? 4) * (4 / 3) * k, 0);
  let k = 1;
  while (k > 0.5 && tall(k) > h) k -= 0.03;
  return k === 1 ? words : words.map((p) => ({ ...p, size: Math.max(9, Math.round(p.size * k * 2) / 2), after: Math.round((p.after ?? 4) * k) }));
}

const URDU = /[\u0600-\u06ff]/;
function runs(p: Para, dark: boolean, link: (url: string) => string): string {
  const paint = p.grad ? gradient(p.grad) : solid(p.colour ?? INK);
  return p.text.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\])/).filter(Boolean).map((part) => {
    const strong = part.startsWith("**") && part.length > 4, t = strong ? part.slice(2, -2) : part, fill = part.startsWith("["), urdu = URDU.test(t), url = /^(https?:\/\/)?[a-z0-9.-]+\.(org|com|pk)(\/\S*)?$/i.test(t) && !p.grad ? link(t) : "", mail = /^[\w.-]+@[\w.-]+$/.test(t) ? link(`mailto:${t}`) : "";
    const face = p.font ? FACE[p.font] : "+mn-lt";
    return `<a:r><a:rPr lang="${urdu ? "ur-PK" : "en-GB"}" sz="${Math.round(p.size * 100)}"${p.bold || strong || p.font === "head" ? ` b="1"` : ` b="0"`}${p.italic ? ` i="1"` : ""}${p.caps ? ` cap="all"` : ""}${p.wide ? ` spc="${p.wide * 100}"` : ""} dirty="0">${fill ? solid(dark ? "1B2A3F" : p.colour ?? INK) : paint}${fill ? `<a:highlight><a:srgbClr val="${FILL_IN}"/></a:highlight>` : ""}<a:latin typeface="${face}"/>${urdu ? `<a:cs typeface="Urdu Typesetting"/>` : ""}${url || mail}</a:rPr><a:t>${esc(t)}</a:t></a:r>`;
  }).join("");
}

const FORM = { rect: ["rect", ""], round: ["roundRect", `<a:gd name="adj" fmla="val 9000"/>`], leaf: ["round2DiagRect", `<a:gd name="adj1" fmla="val LEAF"/><a:gd name="adj2" fmla="val 0"/>`], ellipse: ["ellipse", ""], pill: ["roundRect", `<a:gd name="adj" fmla="val 50000"/>`], arch: ["round2SameRect", `<a:gd name="adj1" fmla="val 50000"/><a:gd name="adj2" fmla="val 0"/>`], slant: ["round2DiagRect", `<a:gd name="adj1" fmla="val 50000"/><a:gd name="adj2" fmla="val 0"/>`] } as const;
const FORM_OF = (form: keyof typeof FORM, w: number, h: number) => { const [name, guides] = FORM[form]; return `<a:prstGeom prst="${name}"><a:avLst>${guides.replace("LEAF", String(Math.min(50_000, Math.round((28 / Math.min(w, h)) * 100_000))))}</a:avLst></a:prstGeom>`; };
const frame = ([x, y, w, h]: Box) => `<a:xfrm><a:off x="${Math.round(x * PX)}" y="${Math.round(y * PX)}"/><a:ext cx="${Math.round(w * PX)}" cy="${Math.round(h * PX)}"/></a:xfrm>`;

/** Width and height of a PNG or JPEG. */
export function pictureSize({ data, type }: SlidePicture): [number, number] {
  if (type === "png") return [data.readUInt32BE(16), data.readUInt32BE(20)];
  for (let i = 2; i + 9 < data.length;) {
    if (data[i] !== 0xff) { i++; continue; }
    const m = data[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [data.readUInt16BE(i + 7), data.readUInt16BE(i + 5)];
    i += m === 0xff || (m >= 0xd0 && m <= 0xd9) || m === 0x01 ? (m === 0xff ? 1 : 2) : 2 + data.readUInt16BE(i + 2);
  }
  throw new Error("This picture can't be read");
}

/** The blues and greens of MSA-Pakistan on light slides, for an assembly with colours of its own. */
const BLUES = [NAVY, "1F4788", "17488C", "17305A", "10294F"], GREENS = [GREEN, "12937A", "2B6B2F", "0E6E5C"];
function painted<T extends { fill?: string; colour?: string; edge?: string; grad?: [string, string] }>(o: T, b: SlideBrand): T {
  const c = (x: string) => (BLUES.includes(x) ? readable(b.main) : GREENS.includes(x) ? readable(b.second) : x);
  return { ...o, ...(o.fill && { fill: c(o.fill) }), ...(o.colour && { colour: c(o.colour) }), ...(o.edge && { edge: c(o.edge) }), ...(o.grad && { grad: [c(o.grad[0]), c(o.grad[1])] }) };
}

/** Pictures of the whole file, each kept once. */
class Media {
  readonly files = new Map<string, Buffer>();
  constructor(private readonly given: Map<string, SlidePicture>, readonly brand?: SlideBrand) {}
  find(name: string): SlidePicture | null { return this.given.get(name) ?? null; }
  own(name: string): { file: string; picture: SlidePicture } { const picture: SlidePicture = { data: asset(name), type: name.endsWith("png") ? "png" : "jpg" }; return { file: this.keep(name.replace(/.*\//, "own-"), picture), picture }; }
  keep(name: string, p: SlidePicture): string { const file = /\.(png|jpg)$/.test(name) ? name : `${name}.${p.type}`; if (!this.files.has(file)) this.files.set(file, p.data); return file; }
}

/** One slide while it is drawn. */
class Page {
  private parts: string[] = [];
  /** The same drawing for the screen. */
  readonly items: SceneItem[] = [];
  private moves: Array<{ id: number; effect: Effect; at: number; shape: boolean; filled: boolean }> = [];
  readonly rels: Array<[string, string, string]> = [];
  private ids = 1;
  get branded(): boolean { return Boolean(this.media.brand?.logo); }
  readonly c: ReturnType<typeof palette>;
  constructor(readonly s: Slide, readonly n: number, readonly look: SlideLook, private media: Media) { this.c = palette(look); }
  private rel(type: string, target: string): string { const old = this.rels.find((r) => r[1] === type && r[2] === target); if (old) return old[0]; const id = `rId${this.rels.length + 10}`; this.rels.push([id, type, target]); return id; }
  private link = (t: string) => `<a:hlinkClick r:id="${this.rel("hyperlink", t.startsWith("mailto:") || t.startsWith("http") ? t : `https://${t}`)}"/>`;
  /** When something comes in, in milliseconds after the slide opens. */
  private move(id: number, effect: Effect | undefined, at: number | undefined, shape: boolean, filled: boolean) { if (effect) this.moves.push({ id, effect, at: at ?? 0, shape, filled }); }

  box(b: Box, given: ShapeOptions): void {
    const brand = this.media.brand, o = brand && this.c.light ? { ...painted(given, brand), words: given.words?.map((p) => painted(p, brand)) } : given;
    const id = ++this.ids, [ix, iy] = typeof o.inset === "number" ? [o.inset, o.inset] : o.inset ?? [0, 0], [, , w, h] = b;
    const words = fitted((o.words ?? []).filter((p) => p.text.trim()), w - 2 * ix, h - 2 * iy), dark = !this.c.light;
    this.items.push({ kind: "box", box: b, words, form: o.form, fill: o.fill, grad: o.grad, clear: o.clear, edge: o.edge, anchor: o.anchor, inset: [ix, iy], effect: o.effect, at: o.at });
    const fill = o.grad ? gradient(o.grad, 20) : o.fill ? solid(o.fill, o.clear) : "<a:noFill/>";
    const para = (p: Para) => { const urdu = /^[\s*]*[\u0600-\u06ff]/.test(p.text); return p.text.split("\n").map((l) => `<a:p><a:pPr algn="${urdu && (p.align ?? "l") === "l" ? "r" : p.align ?? "l"}"${urdu ? ` rtl="1"` : ""}${p.bullet ? ` marL="209550" indent="-209550"` : ""}><a:lnSpc><a:spcPct val="${Math.round((p.line ?? 1) * 100_000)}"/></a:lnSpc><a:spcAft><a:spcPts val="${Math.round((p.after ?? 4) * 100)}"/></a:spcAft>${p.bullet ? `<a:buFont typeface="Arial"/><a:buChar char="•"/>` : "<a:buNone/>"}</a:pPr>${runs({ ...p, text: l }, dark, this.link)}</a:p>`).join(""); };
    this.parts.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(o.name)}"/><p:cNvSpPr${o.words && !o.fill && !o.grad && !o.holder ? ` txBox="1"` : ""}/><p:nvPr>${o.holder ? `<p:ph type="${o.holder}"/>` : ""}</p:nvPr></p:nvSpPr><p:spPr>${frame(b)}${FORM_OF(o.form ?? "rect", w, h)}${fill}<a:ln${o.edge ? ` w="15875"` : ""}>${o.edge ? solid(o.edge) : "<a:noFill/>"}</a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${ix * PX}" tIns="${iy * PX}" rIns="${ix * PX}" bIns="${iy * PX}" anchor="${o.anchor ?? "t"}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${words.map(para).join("") || "<a:p/>"}</p:txBody></p:sp>`);
    this.move(id, o.effect, o.at, true, Boolean(o.fill || o.grad));
  }
  /** `cover` fills the box and cuts off what is too much; otherwise the whole picture stands in it. */
  picture([x, y, w, h]: Box, file: string, p: SlidePicture, o: { name: string; cover?: boolean; form?: keyof typeof FORM; effect?: Effect; at?: number; clear?: number; soft?: number }): void {
    const [pw, ph] = pictureSize(p), id = ++this.ids, k = o.cover ? Math.max(w / pw, h / ph) : Math.min(w / pw, h / ph), ow = pw * k, oh = ph * k;
    const b: Box = o.cover ? [x, y, w, h] : [x + (w - ow) / 2, y + (h - oh) / 2, ow, oh], cut = (all: number, want: number) => (o.cover ? Math.max(0, Math.round(((all - want) / 2 / all) * 100_000)) : 0);
    this.items.push({ kind: "picture", box: b, file, name: o.name, cover: o.cover, form: o.form, clear: o.clear, soft: o.soft, effect: o.effect, at: o.at });
    this.parts.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${esc(o.name)}" descr="${esc(o.name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${this.rel("image", `../media/${file}`)}">${o.clear ? `<a:alphaModFix amt="${(100 - o.clear) * 1000}"/>` : ""}</a:blip>${o.cover ? `<a:srcRect l="${cut(ow, w)}" t="${cut(oh, h)}" r="${cut(ow, w)}" b="${cut(oh, h)}"/>` : ""}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${frame(b)}${FORM_OF(o.form ?? "rect", b[2], b[3])}${o.soft ? `<a:effectLst><a:softEdge rad="${o.soft * PX}"/></a:effectLst>` : ""}</p:spPr></p:pic>`);
    this.move(id, o.effect, o.at, false, false);
  }
  own(b: Box, name: string, o: Omit<Parameters<Page["picture"]>[3], "name"> & { name?: string }): void { const { file, picture } = this.media.own(name); this.picture(b, file, picture, { name: "MSA-Pakistan", ...o }); }
  /** The logo of the assembly when it has one, otherwise that of MSA-Pakistan. */
  emblem(b: Box, o: Omit<Parameters<Page["picture"]>[3], "name">): void { const logo = this.media.brand?.logo; if (logo) this.picture(b, this.media.keep("brand-logo", logo), logo, { name: "Logo of the assembly", ...o }); else this.own(b, "logo-vertical-colored.png", o); }
  /** A picture from the portal's list. False when nobody has added it yet. */
  named(b: Box, name: string, o: Parameters<Page["picture"]>[3]): boolean { const p = this.media.find(name); if (!p) return false; this.picture(b, this.media.keep(`picture-${name}`, p), p, o); return true; }
  /** Stands in for a picture that is not there. */
  panel(b: Box, form: keyof typeof FORM, o: { effect?: Effect; at?: number } = {}): void {
    const sc = committeeOf(this.look), [x, y, w, h] = b, s = Math.min(w, h) * 0.56;
    this.box(b, { name: "Place for a picture", form, grad: sc ? [COMMITTEES[sc][1], COMMITTEES[sc][0]] : ["12937A", "10294F"], ...o });
    this.own([x + (w - s) / 2, y + (h - s) / 2, s, s], sc ? `slides/ring-${sc}.png` : "logo-vertical-white.png", { clear: 55, effect: "fade", at: (o.at ?? 0) + 300 });
  }
  /** An entry of the contents that jumps to its slide. */
  jump([x, y, w, h]: Box, text: string, page: number, at: number): void {
    const before = this.parts.length, drawn = this.items.length, rid = this.rel("slide", `slide${page}.xml`);
    this.box([x, y, w - 60, h], { name: `Go to ${text}`, anchor: "ctr", words: [{ text, size: 15, colour: this.c.ink }], effect: "fade", at });
    this.parts[before] = this.parts[before].replace(/(<p:cNvPr id="\d+" name="[^"]*")\/>/, `$1><a:hlinkClick r:id="${rid}" action="ppaction://hlinksldjump"/></p:cNvPr>`);
    this.box([x + w - 60, y, 60, h], { name: `Page of ${text}`, anchor: "ctr", words: [{ text: String(page), size: 15, colour: this.c.ink, bold: true, align: "r" }], effect: "fade", at });
    this.items.slice(drawn).forEach((i) => { if (i.kind === "box") i.goTo = page; });
  }
  title(b: Box, o: Partial<Para> = {}, more: Partial<ShapeOptions> = {}): void {
    this.box(b, { name: "Title", holder: "title", anchor: "ctr", effect: "wipe", words: [{ text: this.s.title, size: 30, grad: this.c.grad, font: "head", italic: true, caps: true, line: 0.95, ...o }], ...more });
  }
  foot(text: string): void {
    const { light, soft, edge } = this.c;
    this.own([60, 666, 138, 34], light ? "logo-office.png" : "logo-office-white.png", {});
    const right = this.s.layout === "split" ? 770 : 1220, left = light && this.media.brand?.logo ? 290 : 220;
    if (left > 220) this.emblem([212, 658, 64, 46], {});
    this.box([left, 682, right - 400 - left, 2], { name: "Line", fill: light ? NAVY : edge, clear: light ? 0 : 30 });
    this.box([right - 384, 670, 320, 26], { name: "Council", anchor: "ctr", words: [{ text, size: 10.5, colour: soft, align: "r" }] });
    this.box([right - 50, 670, 50, 26], { name: "Page", anchor: "ctr", words: [{ text: String(this.n), size: 12, colour: light ? NAVY : "FFFFFF", bold: true, align: "r" }] });
  }

  /** Everything enters by itself, one after the other, without a click. */
  private timing(): string {
    if (!this.moves.length) return "";
    let id = 4;
    const next = () => ++id, target = (n: number) => `<p:tgtEl><p:spTgt spid="${n}"/></p:tgtEl>`;
    const one = ({ id: shape, effect, at, shape: isShape }: (typeof this.moves)[number]) => {
      const [preset, sub, filter, length] = { fade: [10, 0, "fade", 500], wipe: [22, 8, "wipe(left)", 600], rise: [42, 0, "fade", 700], zoom: [53, 16, "fade", 500] }[effect] as [number, number, string, number];
      const change = (attr: string, from: string, to: string) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr><p:cTn id="${next()}" dur="${length}" fill="hold"/>${target(shape)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
      const outer = next(), set = next();
      const more = effect === "rise" ? change("ppt_x", "#ppt_x", "#ppt_x") + change("ppt_y", "#ppt_y+.1", "#ppt_y") : effect === "zoom" ? change("ppt_w", "0", "#ppt_w") + change("ppt_h", "0", "#ppt_h") : "";
      const show = `<p:animEffect transition="in" filter="${filter}"><p:cBhvr><p:cTn id="${next()}" dur="${length}"/>${target(shape)}</p:cBhvr></p:animEffect>`;
      return `<p:par><p:cTn id="${outer}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold"${isShape ? ` grpId="0"` : ""} nodeType="withEffect"><p:stCondLst><p:cond delay="${Math.round(at)}"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${set}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${target(shape)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>${effect === "zoom" ? more + show : show + more}</p:childTnLst></p:cTn></p:par>`;
    };
    const builds = this.moves.filter((m) => m.shape).map((m) => `<p:bldP spid="${m.id}" grpId="0"${m.filled ? ` animBg="1"` : ""}/>`).join("");
    return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst><p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${this.moves.map(one).join("")}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${builds ? `<p:bldLst>${builds}</p:bldLst>` : ""}</p:timing>`;
  }
  /** The file of the background. */
  back(): string { const own = this.media.brand?.back; if (own && (this.look === "plenary" || this.look === "white")) return this.media.keep("brand-back", own); return this.media.own(`slides/bg-${this.look === "plenary" ? "white" : this.look}.jpg`).file; }
  xml(): string {
    const back = this.rel("image", `../media/${this.back()}`);
    const change = { split: `<p:push dir="l"/>`, numbers: `<p:push dir="u"/>`, mascot: `<p:circle/>`, cover: "<p:fade/>", pillars: `<p:push dir="u"/>` }[this.s.layout as string] ?? "<p:fade/>";
    return `${HEAD}<p:sld ${DRAW}><p:cSld><p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${back}"/><a:srcRect/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}${this.parts.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr><p:transition spd="med">${change}</p:transition>${this.timing()}</p:sld>`;
  }
}

/** Where the provinces stand on the map, as parts of its width and height. */
const PROVINCES: Array<[RegExp, number, number]> = [[/^(kpk|khyber)/i, 0.6, 0.12], [/^(ajk|azad)/i, 0.69, 0.215], [/^(ict|islamabad)/i, 0.65, 0.275], [/^gilgit/i, 0.78, 0.07], [/^punjab/i, 0.68, 0.42], [/^baloch/i, 0.12, 0.6], [/^sindh/i, 0.34, 0.9]];
const leadWords = (s: Slide, p: Partial<Para>): Para[] => (s.lead ?? "").split(/\n\n+/).filter(Boolean).map((text) => ({ text, size: 17, after: 8, ...p }));
/** Lines that start with a hyphen are points of a list. */
const points = (text: string, p: Partial<Para> & { size: number }): Para[] => text.split("\n").filter((l) => l.trim()).map((l) => (/^[-•] /.test(l) ? { ...p, text: l.slice(2), bullet: true, after: 2 } : { ...p, text: l }));
const VOTES: Array<[RegExp, string, string]> = [[/favour|favor/i, "C9E7C0", "1F5B2A"], [/against/i, "F4B6B0", "7A1F1A"], [/abst/i, "C6D8F7", "1D3F7A"]];

const DRAWN: Record<NonNullable<Slide["layout"]>, (p: Page, s: Slide, all: Slide[]) => void> = {
  cover(p, s) {
    const c = p.c;
    if (p.look === "plenary") {
      if (p.branded) p.own([60, 44, 210, 70], "logo-office.png", { effect: "fade" });
      p.emblem([470, 60, 340, 380], { effect: "zoom" });
      p.title([100, 450, 1080, 80], { size: 46, align: "ctr", italic: false }, { at: 500 });
      p.box([100, 536, 1080, 110], { name: "Lines", words: leadWords(s, { size: 22, colour: GREEN, bold: true, align: "ctr" }), effect: "rise", at: 900 });
      return;
    }
    p.own([820, 120, 380, 480], c.light ? "logo-vertical-colored.png" : "logo-vertical-white.png", { clear: 90, effect: "fade" });
    p.own([80, 66, 350, 86], c.light ? "logo-office.png" : "logo-office-white.png", { effect: "fade", at: 200 });
    p.title([80, 220, 1040, 170], { size: 52, font: undefined, bold: true, italic: false, caps: false, grad: undefined, colour: c.ink, line: 0.95 }, { anchor: "b", at: 500 });
    p.box([80, 408, 900, 170], { name: "Lines", words: (s.lead ?? "").split("\n").map((text, i) => ({ text, size: i ? 18 : 24, bold: !i, colour: i ? c.lead : c.ink, after: 6 })), effect: "rise", at: 900 });
    p.box([80, 628, 600, 40], { name: "Motto", anchor: "ctr", words: [{ text: "medical students nationwide", size: 18, bold: true, grad: ["3FE0B4", "2FBF9B"] }], effect: "wipe", at: 1300 });
  },
  cards(p, s) {
    const c = p.c, cards = s.cards ?? [], across = s.across ?? 2, down = Math.max(1, Math.ceil(cards.length / across)), top = s.lead ? 196 : 146, gap = 20, w = (1160 - gap * (across - 1)) / across, h = Math.min(down === 1 ? 420 : 240, (640 - top - gap * (down - 1)) / down), short = cards.every(([, x]) => x.length <= 45 && !x.includes("\n")), size = across > 3 ? 15 : down === 1 ? 24 : 20;
    p.title([60, 46, 1160, 70]);
    if (s.lead) p.box([60, 120, 1160, 62], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: URDU.test(s.lead) ? 30 : 18, bold: URDU.test(s.lead), colour: c.lead, align: URDU.test(s.lead) ? "ctr" : "l", after: 2 }), effect: "fade", at: 300 });
    cards.forEach(([title, text], i) => {
      const x = 60 + (i % across) * (w + gap), y = top + Math.floor(i / across) * (h + gap), at = 450 + i * 180, left = s.numbered ? 76 : 24;
      p.box([x, y, w, h], { name: `Box ${i + 1}`, form: "leaf", fill: c.panel, clear: c.clear, edge: c.edge, effect: "rise", at });
      if (s.numbered) p.box([x + 20, y + 20, 44, 44], { name: `Number ${i + 1}`, form: "slant", grad: ["17488C", "12937A"], anchor: "ctr", words: [{ text: String(i + 1), size: 18, colour: "FFFFFF", font: "head", italic: true, align: "ctr", after: 0 }], effect: "zoom", at: at + 200 });
      p.box([x + left, y + 20, w - left - 20, h - 36], { name: `Text ${i + 1}`, words: [{ text: title, size, bold: true, colour: c.ink }, ...points(text, { size: across > 3 ? 13 : short ? 24 : down === 1 ? 20 : 18, colour: c.lead })], effect: "fade", at: at + 150 });
    });
  },
  words(p, s) {
    const c = p.c, cards = s.cards ?? [], few = !cards.length && (s.lead ?? "").length < 140;
    p.title([90, few ? 170 : 96, 1100, 120], { size: few ? 84 : 64, font: "tall", italic: false, align: "ctr" });
    p.box([150, few ? 310 : 236, 980, cards.length ? 110 : few ? 320 : 390], { name: "Text", anchor: cards.length ? "ctr" : "t", words: leadWords(s, { size: few ? 26 : 20, colour: c.lead, align: "ctr", after: 14 }), effect: "fade", at: 400 });
    const h = Math.min(130, 290 / Math.max(1, cards.length));
    cards.forEach(([title, text], i) => p.box([150, 356 + i * h, 980, h - 8], { name: `Text ${i + 1}`, anchor: "ctr", words: [{ text: title, size: 18, bold: true, colour: c.ink, align: "ctr", after: 2 }, ...points(text, { size: 16, colour: c.lead, align: "ctr" })], effect: "rise", at: 650 + i * 250 }));
  },
  split(p, s) {
    const c = p.c, sc = committeeOf(p.look), cards = s.cards ?? [], qr = s.picture === "qr";
    if (qr) { p.box([800, 0, 480, 720], { name: "Panel", fill: "FFFFFF", effect: "wipe" }); if (!p.named([860, 170, 360, 360], "qr", { name: "QR code", effect: "zoom", at: 500 })) p.panel([860, 170, 360, 360], "leaf"); p.box([840, 548, 400, 40], { name: "Scan", anchor: "ctr", words: [{ text: "SCAN HERE", size: 22, font: "head", italic: true, grad: [NAVY, GREEN], align: "ctr" }], effect: "fade", at: 900 }); }
    else if (!s.picture || !p.named([800, 0, 480, 720], s.picture, { name: s.title, cover: true, effect: "wipe" })) p.panel([800, 0, 480, 720], "rect", { effect: "wipe" });
    if (sc) p.own([60, 54, 110, 110], `slides/ring-${sc}.png`, { name: s.title, effect: "zoom", at: 250 });
    p.title([sc ? 186 : 60, 54, sc ? 590 : 716, 110], sc ? { size: 44, italic: false, caps: false, grad: undefined, colour: c.ink, font: undefined, bold: true } : {}, { at: 250 });
    const lead = leadWords(s, { size: 18, colour: c.lead, after: 11 });
    p.box([60, 184, 690, 468], { name: "Text", words: [...lead, ...cards.flatMap(([t, x]): Para[] => [{ text: x ? `**${t}** ${x}` : t, size: 18, colour: c.lead, bullet: true, after: 9 }])], effect: "fade", at: 500 });
  },
  mascot(p, s) {
    const c = p.c, sc = committeeOf(p.look), mascot = Boolean(s.picture), x = mascot ? 150 : 350;
    if (sc) p.own([x, 216, 190, 190], `slides/ring-${sc}.png`, { name: s.title, effect: "zoom" });
    p.title([x + 210, 236, 440, 90], { size: 54, font: undefined, bold: true, italic: false, caps: false, grad: undefined, colour: c.ink }, { anchor: "b", at: 200 });
    p.box([x + 214, 330, 430, 70], { name: "Field", words: leadWords(s, { size: 20, bold: true, colour: c.lead }), effect: "fade", at: 400 });
    if (mascot) {
      p.box([782, 190, 4, 250], { name: "Line", fill: "FFFFFF", effect: "fade", at: 500 });
      if (!p.named([816, 146, 340, 340], s.picture!, { name: `Mascot of ${s.title}`, cover: true, soft: 30, effect: "rise", at: 700 })) p.panel([830, 166, 300, 300], "leaf", { effect: "rise", at: 700 });
    }
    (s.cards ?? []).slice(0, 1).forEach(([a, b]) => p.box([140, 530, 1000, 60], { name: "Line below", anchor: "ctr", words: [{ text: [a, b && `**${b}**`].filter(Boolean).join(" "), size: 28, colour: c.ink, align: "ctr" }], effect: "rise", at: 1200 }));
  },
  pair(p, s) {
    const c = p.c, [a, b] = s.cards ?? [];
    p.title([60, 46, 1160, 70], { align: "ctr" });
    if (s.lead) p.box([140, 120, 1000, 50], { name: "Lead", anchor: "ctr", words: leadWords(s, { colour: c.lead, align: "ctr" }), effect: "fade", at: 200 });
    if (!p.named([170, 200, 380, 250], s.picture ?? "logo-ifmsa", { name: a?.[0] ?? "Logo", effect: "zoom", at: 400 })) p.box([170, 250, 380, 150], { name: "Name", anchor: "ctr", words: [{ text: a?.[0] ?? "", size: 48, font: "head", grad: c.grad, align: "ctr" }], effect: "zoom", at: 400 });
    p.box([638, 200, 3, 380], { name: "Line", fill: c.edge, effect: "fade", at: 500 });
    p.own([730, 200, 380, 250], c.light ? "logo-vertical-colored.png" : "logo-vertical-white.png", { effect: "zoom", at: 700 });
    [a, b].forEach((x, i) => x && p.box([i ? 700 : 140, 480, 440, 130], { name: `Text ${i + 1}`, words: [{ text: x[0], size: 20, bold: true, colour: c.ink, align: "ctr" }, ...points(x[1], { size: 16, colour: c.lead, align: "ctr" })], effect: "rise", at: 900 + i * 250 }));
  },
  numbers(p, s) {
    const c = p.c, cards = s.cards ?? [], big = cards.filter(([t]) => /^[\d.,]+\s*[+%]?$/.test(t.trim())), rest = cards.filter((x) => !big.includes(x)), map = s.picture === "map-pakistan";
    p.title([60, 46, 600, 190], { size: 38 }, { anchor: "ctr" });
    if (s.lead) p.box([60, 244, 560, 80], { name: "Lead", words: leadWords(s, { size: 17, colour: c.lead }), effect: "fade", at: 300 });
    const top = s.lead ? 340 : 270, h = Math.min(88, (640 - top) / Math.max(1, big.length));
    big.forEach(([t, x], i) => {
      p.box([60, top + i * h, 190, h - 14], { name: `Number ${i + 1}`, form: "slant", grad: ["17305A", "12937A"], anchor: "ctr", words: [{ text: t, size: 32, font: "head", italic: true, colour: "FFFFFF", align: "ctr", after: 0 }], effect: "wipe", at: 500 + i * 250 });
      p.box([268, top + i * h, 370, h - 14], { name: `What ${i + 1}`, anchor: "ctr", words: [{ text: x, size: 20, font: "head", italic: true, caps: true, colour: c.ink, after: 0 }], effect: "fade", at: 700 + i * 250 });
    });
    if (map) {
      const [mx, my, mw] = [640, 70, 590], [pw, ph] = pictureSize({ data: asset("slides/map-pakistan.png"), type: "png" }), mh = (mw * ph) / pw;
      p.own([mx, my, mw, mh], "slides/map-pakistan.png", { name: "Map of Pakistan", effect: "zoom", at: 400 });
      rest.forEach(([t, x], i) => { const at = PROVINCES.find(([r]) => r.test(t)); if (!at) return; const px = mx + at[1] * mw, py = my + at[2] * mh, w = Math.min(232, 40 + (t.length + x.length + 2) * 7.2); p.box([px - 7, py - 7, 14, 14], { name: `Pin ${t}`, form: "ellipse", fill: NAVY, edge: "FFFFFF", effect: "zoom", at: 900 + i * 120 }); p.box([Math.min(px + 12, 1256 - w), py - 13, w, 26], { name: t, form: "pill", fill: NAVY, clear: 10, anchor: "ctr", inset: [10, 0], words: [{ text: `**${t}** ${x}`, size: 11, colour: "FFFFFF", after: 0 }], effect: "fade", at: 1000 + i * 120 }); });
    } else {
      if (!s.picture || !p.named([660, 90, 580, 520], s.picture, { name: s.title, effect: "zoom", at: 400 })) p.panel([760, 110, 420, 440], "leaf", { effect: "zoom", at: 400 });
      rest.forEach(([t, x], i) => p.box([660, 560 + i * 40, 560, 38], { name: t, words: [{ text: `**${t}** ${x}`, size: 14, colour: c.lead }], effect: "fade", at: 900 }));
    }
  },
  pillars(p, s) {
    const c = p.c, cards = s.cards ?? [], n = Math.max(1, cards.length), gap = 14, w = Math.min(170, (1160 - gap * (n - 1)) / n), x0 = (W - n * w - gap * (n - 1)) / 2;
    p.title([60, 46, 1160, 70], { align: "ctr" });
    if (s.lead) p.box([140, 122, 1000, 76], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 18, colour: c.lead, align: "ctr" }), effect: "fade", at: 200 });
    cards.forEach(([t, x], i) => {
      const sc = committeeOf(t), at = 400 + i * 150, left = x0 + i * (w + gap);
      p.box([left, 226, w, 410], { name: t, form: "arch", grad: sc ? [COMMITTEES[sc][1], COMMITTEES[sc][0]] : ["12937A", NAVY], effect: "rise", at });
      if (sc) p.own([left + w / 2 - 54, 250, 108, 108], `slides/ring-${sc}.png`, { name: t, effect: "zoom", at: at + 250 });
      p.box([left + 8, 380, w - 16, 240], { name: `Text ${i + 1}`, words: [{ text: t, size: 19, bold: true, colour: "FFFFFF", align: "ctr", after: 6 }, ...points(x, { size: 14, colour: "FFFFFF", align: "ctr" })], effect: "fade", at: at + 300 });
    });
  },
  logos(p, s) {
    const c = p.c, cards = s.cards ?? [], n = Math.max(1, cards.length), across = n <= 4 ? n : n <= 10 ? 5 : Math.ceil(n / Math.ceil(n / 6)), down = Math.ceil(n / across), gap = 16, top = 176, w = (1160 - gap * (across - 1)) / across, h = Math.min(150, (640 - top - gap * (down - 1)) / down);
    p.box([0, 0, W, 148], { name: "Band", grad: [NAVY, "0E6E5C"] });
    p.title([60, 20, 1160, 66], { align: "ctr", grad: ["7CC0FF", "55EBC3"] });
    if (s.lead) p.box([100, 88, 1080, 44], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 16, colour: "FFFFFF", align: "ctr", after: 0 }), effect: "fade", at: 200 });
    cards.forEach(([t, x], i) => {
      const row = Math.floor(i / across), inRow = Math.min(across, n - row * across), left = 60 + (1160 - inRow * w - gap * (inRow - 1)) / 2 + (i % across) * (w + gap), y = top + row * (h + gap), at = 350 + i * 70;
      p.box([left, y, w, h], { name: `Tile ${t}`, form: "leaf", fill: "FFFFFF", edge: c.edge, effect: "fade", at });
      if (!p.named([left + 18, y + 12, w - 36, h - 24], `${BOX_PICTURES.logos}-${pictureName(t)}`, { name: t, effect: "zoom", at: at + 100 })) p.box([left + 10, y + 8, w - 20, h - 16], { name: t, anchor: "ctr", words: [{ text: t, size: 14, bold: true, colour: NAVY, align: "ctr", after: 2 }, ...(x ? [{ text: x, size: 11, colour: "4A5D75", align: "ctr" as const }] : [])], effect: "zoom", at: at + 100 });
    });
  },
  covers(p, s) {
    const c = p.c, cards = s.cards ?? [], n = Math.max(1, cards.length), w = Math.min(236, (1160 - 24 * (n - 1)) / n), h = w * 1.4, x0 = (W - n * w - 24 * (n - 1)) / 2;
    p.title([60, 40, 1160, 90], { size: 46, align: "ctr" });
    cards.forEach(([t, x], i) => {
      const b: Box = [x0 + i * (w + 24), 156, w, h], at = 400 + i * 200;
      if (!p.named(b, `${BOX_PICTURES.covers}-${pictureName(t)}`, { name: t, cover: true, form: "round", effect: "rise", at })) p.box(b, { name: t, form: "round", grad: ["12937A", "10294F"], edge: c.edge, anchor: "ctr", inset: 14, words: [{ text: t, size: 22, font: "head", colour: "FFFFFF", align: "ctr" }], effect: "rise", at });
      p.box([b[0], 160 + h, w, 42], { name: `Name ${i + 1}`, anchor: "ctr", words: [{ text: x || t, size: 13, colour: c.lead, align: "ctr" }], effect: "fade", at: at + 200 });
    });
    if (s.lead) p.box([140, 562, 1000, 80], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 19, bold: true, italic: true, colour: c.ink, align: "ctr" }), effect: "fade", at: 1100 });
  },
  list(p, s) {
    const c = p.c, cards = s.cards ?? [], h = Math.min(62, 440 / Math.max(1, cards.length));
    p.title([60, 46, 1160, 76], { align: "ctr" });
    if (s.lead) p.box([140, 124, 1000, 64], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 18, colour: c.lead, align: "ctr" }), effect: "fade", at: 250 });
    cards.forEach(([t, x], i) => p.box([100, 204 + i * h, 1080, h - 4], { name: `Line ${i + 1}`, anchor: "ctr", words: [{ text: t, size: 32, font: "tall", grad: c.light ? c.grad : ["FFFFFF", "BFF3E3"], align: "ctr", after: 0 }, ...(x ? [{ text: x, size: 13, colour: c.lead, align: "ctr" as const, after: 0 }] : [])], effect: "wipe", at: 450 + i * 200 }));
  },
  path(p, s) {
    const c = p.c, cards = s.cards ?? [], n = Math.max(1, cards.length), gap = 44, w = (1160 - gap * (n - 1)) / n;
    p.title([60, 46, 1160, 70]);
    if (s.lead) p.box([60, 124, 1160, 80], { name: "Lead", words: leadWords(s, { size: 18, colour: c.lead }), effect: "fade", at: 250 });
    const top = s.lead ? 224 : 156;
    cards.forEach(([t, x], i) => {
      const here = /we are here/i.test(x), left = 60 + i * (w + gap), at = 450 + i * 300, ink = here ? "FFFFFF" : c.ink;
      p.box([left, top, w, 380], { name: `Step ${i + 1}`, form: "leaf", ...(here ? { grad: ["17488C", "12937A"] as [string, string] } : { fill: c.panel, clear: c.clear, edge: c.edge }), effect: "rise", at });
      p.box([left + 20, top + 20, 48, 48], { name: `Number ${i + 1}`, form: "ellipse", fill: here ? "FFFFFF" : GREEN, anchor: "ctr", words: [{ text: String(i + 1), size: 18, font: "head", colour: here ? NAVY : "FFFFFF", align: "ctr", after: 0 }], effect: "zoom", at: at + 150 });
      p.box([left + 20, top + 82, w - 40, 282], { name: `Text ${i + 1}`, words: [{ text: t, size: 20, bold: true, colour: ink, after: 6 }, ...points(x, { size: 15, colour: here ? "FFFFFF" : c.lead })], effect: "fade", at: at + 200 });
      if (i < n - 1) p.box([left + w + 4, top + 160, 36, 40], { name: `Arrow ${i + 1}`, anchor: "ctr", words: [{ text: "»", size: 30, font: "head", grad: c.light ? c.grad : ["3FE0B4", "3FE0B4"], align: "ctr", after: 0 }], effect: "fade", at: at + 250 });
    });
  },
  team(p, s) {
    const c = p.c, cards = s.cards ?? [], across = cards.length > 12 ? 4 : cards.length > 4 ? 3 : 2, down = Math.max(1, Math.ceil(cards.length / across)), top = s.lead ? 186 : 140, gap = 14, w = (1160 - gap * (across - 1)) / across, h = Math.min(110, (646 - top - gap * (down - 1)) / down);
    p.title([60, 46, 1160, 70]);
    if (s.lead) p.box([60, 120, 1160, 54], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 16, colour: c.lead }), effect: "fade", at: 250 });
    cards.forEach(([t, x], i) => p.box([60 + (i % across) * (w + gap), top + Math.floor(i / across) * (h + gap), w, h], { name: t, form: "leaf", fill: c.panel, clear: c.clear, edge: c.edge, anchor: "ctr", inset: [18, 6], words: [{ text: x || t, size: 17, bold: true, colour: c.ink, after: 2 }, ...(x ? [{ text: t, size: 12, colour: c.soft, after: 0 }] : [])], effect: "rise", at: 400 + i * 90 }));
  },
  contents(p, s, all) {
    const c = p.c, marks = all.flatMap((x, i) => (x.mark ? [{ text: x.mark, page: i + 1 }] : [])), half = Math.ceil(marks.length / 2), h = Math.min(40, 440 / Math.max(1, half));
    p.box([110, 70, 1060, 570], { name: "Frame", form: "leaf", fill: c.panel, clear: 94, edge: c.edge, effect: "fade" });
    p.title([160, 92, 960, 70], { size: 28, font: undefined, bold: true, italic: false, wide: 8, align: "ctr", grad: undefined, colour: c.ink });
    p.box([639, 190, 2, 410], { name: "Line", fill: c.edge, effect: "fade", at: 300 });
    marks.forEach((m, i) => p.jump([i < half ? 170 : 690, 186 + (i % half) * h, 420, h], m.text, m.page, 350 + i * 40));
  },
  credits(p, s) {
    const c = p.c, cards = s.cards ?? [], h = 190;
    p.title([140, 56, 1000, 60], { size: 24, align: "ctr" });
    cards.forEach(([t, x], i) => { const [name, ...more] = x.split("\n"), y = 130 + i * h; p.box([460, y, 360, 36], { name: `Part ${i + 1}`, form: "slant", grad: ["17305A", "17488C"], anchor: "ctr", words: [{ text: t, size: 13, caps: true, wide: 2, bold: true, colour: "FFFFFF", align: "ctr", after: 0 }], effect: "wipe", at: 300 + i * 400 }); p.box([140, y + 44, 1000, h - 52], { name: `Name ${i + 1}`, words: [{ text: name, size: 25, caps: true, wide: 4, colour: c.ink, align: "ctr" }, { text: more.join("\n"), size: 12, colour: c.soft, align: "ctr" }], effect: "fade", at: 500 + i * 400 }); });
    if (s.lead) p.box([160, 130 + cards.length * h, 960, 650 - 140 - cards.length * h], { name: "Text", anchor: "ctr", words: leadWords(s, { size: 13, colour: c.soft, align: "ctr" }), effect: "fade", at: 1100 });
  },
  links(p, s) {
    const c = p.c, cards = s.cards ?? [], h = Math.min(64, 430 / Math.max(1, cards.length));
    p.own([-60, 130, 560, 640], c.light ? "logo-vertical-colored.png" : "logo-vertical-white.png", { clear: 93, effect: "fade" });
    p.title([440, 70, 760, 110], { size: 64, font: "tall", italic: false, grad: undefined, colour: c.ink });
    if (s.lead) p.box([440, 172, 760, 40], { name: "Lead", words: leadWords(s, { size: 16, colour: c.lead }), effect: "fade", at: 250 });
    cards.forEach(([t, x], i) => { const y = 218 + i * h, at = 400 + i * 150; p.box([440, y, 200, h - 14], { name: t, form: "slant", grad: ["17488C", "12937A"], anchor: "ctr", words: [{ text: t, size: 14, bold: true, colour: "FFFFFF", align: "ctr", after: 0 }], effect: "wipe", at }); p.box([662, y, 540, h - 14], { name: `Address ${i + 1}`, anchor: "ctr", words: [{ text: x, size: 20, colour: c.ink, after: 0 }], effect: "fade", at: at + 120 }); });
  },
  cloud(p, s) {
    const c = p.c, spots: Array<[number, number, number]> = [[90, 90, 24], [420, 60, 32], [800, 84, 22], [1010, 120, 30], [70, 200, 34], [330, 176, 20], [930, 210, 22], [90, 330, 22], [1030, 320, 36], [60, 440, 30], [1040, 440, 22], [170, 540, 26], [440, 520, 22], [700, 540, 32], [960, 540, 24], [620, 150, 24], [330, 590, 18], [840, 604, 18], [560, 608, 22], [1060, 606, 20]];
    (s.cards ?? []).slice(0, spots.length).forEach(([t], i) => { const [x, y, size] = spots[i]; p.box([x, y, 220, 56], { name: t, anchor: "ctr", words: [{ text: t, size, bold: i % 2 === 0, colour: i % 3 ? c.soft : "3FE0B4", align: "ctr", after: 0 }], effect: "zoom", at: 500 + i * 70 }); });
    p.title([240, 236, 800, 190], { size: 92, font: "tall", italic: false, align: "ctr", grad: undefined, colour: c.ink }, { effect: "zoom" });
    if (s.lead) p.box([240, 420, 800, 90], { name: "Lead", anchor: "ctr", words: leadWords(s, { size: 20, colour: c.lead, align: "ctr" }), effect: "fade", at: 400 });
  },
  agenda(p, s) {
    p.emblem([440, 90, 400, 540], { clear: 93 });
    p.title([110, 190, 1060, 90], { size: 46, font: undefined, bold: true, italic: false, align: "ctr", grad: undefined, colour: "1F4788", caps: true });
    p.box([150, 296, 980, 260], { name: "Point", words: leadWords(s, { size: 32, bold: true, colour: "2B6B2F", align: "ctr" }), effect: "rise", at: 350 });
  },
  motion(p, s) {
    const cards = s.cards ?? [], count = VOTES.map(([r, fill, ink]) => ({ card: cards.find(([t]) => r.test(t)), fill, ink })), rest = cards.filter((x) => !count.some((v) => v.card === x)), votes = count.some((v) => v.card), h = Math.min(190, 30 * rest.length);
    p.emblem([440, 90, 400, 540], { clear: 95 });
    p.title([500, 24, 720, 56], { size: 28, font: undefined, bold: true, italic: false, caps: false, align: "r", grad: undefined, colour: "1F4788" });
    p.box([60, 84, 1160, 2], { name: "Line", fill: "1F4788" });
    p.box([60, 104, 1160, 430 - h], { name: "Motion", words: leadWords(s, { size: (s.lead ?? "").length < 220 ? 30 : 22, colour: INK, after: 8 }), effect: "fade", at: 250 });
    p.box([60, 546 - h, 1160, h], { name: "Details", anchor: "b", words: rest.map(([t, x]) => ({ text: `**${t}:** ${x}`, size: 17, colour: INK, after: 3 })), effect: "fade", at: 500 });
    if (votes) count.forEach(({ card, fill, ink }, i) => { if (!card) return; const x = 60 + i * 390; p.box([x, 572, 270, 64], { name: card[0], fill, anchor: "ctr", inset: [16, 0], words: [{ text: card[0], size: 17, bold: true, caps: true, colour: ink, after: 0 }], effect: "wipe", at: 700 + i * 150 }); p.box([x + 270, 572, 110, 64], { name: `Votes ${card[0].toLowerCase()}`, fill: "FFF6DC", edge: fill, anchor: "ctr", words: [{ text: card[1] || " ", size: 24, bold: true, colour: INK, align: "ctr", after: 0 }], effect: "fade", at: 850 + i * 150 }); });
  },
  results(p, s) {
    const cards = s.cards ?? [], h = Math.min(150, 440 / Math.max(1, cards.length));
    p.title([500, 24, 720, 56], { size: 28, font: undefined, bold: true, italic: false, caps: false, align: "r", grad: undefined, colour: "1F4788" });
    p.box([60, 84, 1160, 2], { name: "Line", fill: "1F4788" });
    p.box([60, 104, 1160, 76], { name: "Post", anchor: "ctr", words: leadWords(s, { size: 28, bold: true, colour: "1F4788" }), effect: "fade", at: 250 });
    cards.forEach(([t, x], i) => {
      const y = 196 + i * h, votes = x.split("/").map((v) => v.trim()), at = 700 + i * 600, bar = Math.min(48, h - 62);
      p.box([60, y, 1160, 44], { name: `Candidate ${i + 1}`, anchor: "ctr", words: [{ text: t, size: 24, bold: true, colour: "2B6B2F", after: 0 }], effect: "wipe", at });
      if (x && votes.length === 1) { p.box([60, y + 48, 270, bar], { name: `Votes, candidate ${i + 1}`, fill: VOTES[0][1], anchor: "ctr", inset: [16, 0], words: [{ text: "Votes", size: 15, bold: true, caps: true, colour: VOTES[0][2], after: 0 }], effect: "fade", at: at + 200 }); p.box([330, y + 48, 240, bar], { name: `Number of votes, candidate ${i + 1}`, fill: "FFF6DC", edge: VOTES[0][1], anchor: "ctr", words: [{ text: x, size: 20, bold: true, colour: INK, align: "ctr", after: 0 }], effect: "fade", at: at + 350 }); return; }
      VOTES.forEach(([, fill, ink], v) => { const left = 60 + v * 390, name = ["In favour", "Against", "Abstention"][v]; p.box([left, y + 48, 270, bar], { name: `${name}, candidate ${i + 1}`, fill, anchor: "ctr", inset: [16, 0], words: [{ text: name, size: 15, bold: true, caps: true, colour: ink, after: 0 }], effect: "fade", at: at + 200 }); p.box([left + 270, y + 48, 110, bar], { name: `Votes ${name.toLowerCase()}, candidate ${i + 1}`, fill: "FFF6DC", edge: fill, anchor: "ctr", words: [{ text: votes[v] || " ", size: 20, bold: true, colour: INK, align: "ctr", after: 0 }], effect: "fade", at: at + 350 + v * 100 }); });
    });
  },
  person(p, s) {
    const small = s.cards?.[0]?.[0];
    p.emblem([440, 90, 400, 540], { clear: 93 });
    if (small) { p.box([500, 24, 720, 56], { name: "Part", anchor: "ctr", words: [{ text: small, size: 28, bold: true, colour: "1F4788", align: "r" }] }); p.box([60, 84, 1160, 2], { name: "Line", fill: "1F4788" }); }
    p.title([110, 220, 1060, 110], { size: 42, font: undefined, bold: true, italic: false, caps: false, align: "ctr", grad: undefined, colour: "1F4788" });
    p.box([110, 350, 1060, 110], { name: "Name", words: leadWords(s, { size: 30, bold: true, colour: "2B6B2F", align: "ctr" }), effect: "rise", at: 350 });
  },
  maze(p, s) {
    p.title([60, 24, 420, 90], { size: 28, font: undefined, bold: true, italic: false, caps: false, grad: undefined, colour: "1F4788" });
    if (s.lead) p.box([60, 130, 420, 480], { name: "Text", words: leadWords(s, { size: 17, colour: INK }), effect: "fade", at: 250 });
    p.own([520, 20, 720, 640], "motion-and-debate-maze.png", { name: "Motion and debate maze", effect: "fade" });
  },
};

/** An embedded font for PowerPoint (EOT without compression). Only fonts with an open licence. */
function embedded(ttf: Buffer, family: string, style: string): Buffer {
  const name = (t: string) => { const text = Buffer.from(t, "utf16le"), size = Buffer.alloc(2); size.writeUInt16LE(text.length); return Buffer.concat([size, text]); };
  const tables = ttf.readUInt16BE(4), table = (tag: string) => { for (let i = 0; i < tables; i++) if (ttf.toString("latin1", 12 + i * 16, 16 + i * 16) === tag) return ttf.readUInt32BE(20 + i * 16); throw new Error(`No ${tag} in ${family}`); };
  const os2 = table("OS/2"), head = Buffer.alloc(82);
  head.writeUInt32LE(ttf.length, 4); head.writeUInt32LE(0x00020002, 8);
  ttf.copy(head, 16, os2 + 32, os2 + 42); head[26] = 1; head[27] = style.includes("Italic") ? 1 : 0;
  head.writeUInt32LE(ttf.readUInt16BE(os2 + 4), 28); head.writeUInt16LE(0, 32); head.writeUInt16LE(0x504c, 34);
  for (let i = 0; i < 4; i++) head.writeUInt32LE(ttf.readUInt32BE(os2 + 42 + i * 4), 36 + i * 4);
  for (let i = 0; i < 2; i++) head.writeUInt32LE(ttf.readUInt16BE(os2) >= 1 ? ttf.readUInt32BE(os2 + 78 + i * 4) : 0, 52 + i * 4);
  head.writeUInt32LE(ttf.readUInt32BE(table("head") + 8), 60);
  const two = Buffer.alloc(2), file = Buffer.concat([head, name(family), two, name(style), two, name("Version 1.0"), two, name(`${family} ${style}`), two, two, Buffer.alloc(4), Buffer.alloc(4), two, two, Buffer.alloc(4), Buffer.alloc(4), ttf]);
  file.writeUInt32LE(file.length, 0);
  return file;
}
const FONTS: Array<[family: string, kind: "regular" | "bold" | "italic" | "boldItalic", style: string, file: string]> = [
  ["Montserrat", "regular", "Regular", "letter-fonts/Montserrat-Regular.ttf"], ["Montserrat", "bold", "Bold", "letter-fonts/Montserrat-Bold.ttf"], ["Montserrat", "italic", "Italic", "letter-fonts/Montserrat-Italic.ttf"], ["Montserrat", "boldItalic", "Bold Italic", "letter-fonts/Montserrat-BoldItalic.ttf"],
  ["Montserrat Black", "bold", "Bold", "letter-fonts/Montserrat-Black.ttf"], ["Montserrat Black", "boldItalic", "Bold Italic", "letter-fonts/Montserrat-BlackItalic.ttf"], ["Bebas Neue", "regular", "Regular", "certificate-fonts/BebasNeue-Regular.ttf"],
];
let fonts: Buffer[] | null = null;

function drawn(slides: Slide[], media: Media, foot: string): Page[] {
  return slides.map((s, i) => {
    const layout = s.layout ?? "cards", look = s.look ?? (["agenda", "motion", "results", "person", "maze"].includes(layout) ? "plenary" : layout === "cover" ? "navy" : "white"), p = new Page(s, i + 1, look, media);
    DRAWN[layout](p, s, slides);
    if (layout !== "cover") p.foot(foot);
    return p;
  });
}
/** Finds out which words of the slide a box shows, so that they can be changed on the slide itself. */
function sources(s: Slide, items: SceneItem[]): void {
  const plain = (t: string) => t.replace(/^[-•] /, "").trim(), lines = (t?: string) => (t ?? "").split("\n").map(plain).filter(Boolean), cards = s.cards ?? [], used = new Set<string>();
  const lead = new Set([...lines(s.lead), ...(s.lead ?? "").split(/\n\n+/).map(plain)]);
  let title = false, under = false;
  for (const i of items) {
    if (i.kind !== "box" || !i.words.length || i.goTo) continue;
    const words = i.words.map((w) => plain(w.text)), find = (): SceneSource | undefined => {
      if (!title && words.length === 1 && words[0] === s.title.trim()) { title = true; return "title"; }
      if (!under && lead.has(words[0])) { under = true; return "lead"; }
      if (words[0].startsWith("**") && cards.some(([t]) => words[0].startsWith(`**${t}`))) return "cards";
      for (let card = 0; card < cards.length; card++) {
        const [t, x] = cards[card], one = Boolean(t.trim()) && !used.has(`${card}t`) && words.includes(t.trim()), two = Boolean(lines(x).length) && !used.has(`${card}x`) && words.some((w) => w === lines(x)[0] || w === x.trim());
        if (!one && !two) continue;
        if (one) used.add(`${card}t`);
        if (two) used.add(`${card}x`);
        return { card, part: one && two ? "both" : one ? "title" : "text" };
      }
    };
    const from = find();
    if (from) i.from = from;
  }
}
/** The slides for the screen of the portal, with the pictures that they name. */
export function slidesShow(slides: Slide[], { pictures = new Map(), foot = "", brand }: DeckOptions = {}): { scenes: Scene[]; files: Map<string, Buffer> } {
  const media = new Media(pictures, brand), scenes = drawn(slides, media, foot).map((p) => { sources(p.s, p.items); return { title: p.s.title, back: p.back(), dark: !p.c.light, notes: p.s.notes, items: p.items }; });
  return { scenes, files: media.files };
}

export function slidesFile(title: string, slides: Slide[], { pictures = new Map(), foot = "", brand }: DeckOptions = {}): Promise<Buffer> {
  const media = new Media(pictures, brand);
  const pages = drawn(slides, media, foot);
  const files = pages.map((p) => p.xml());
  fonts ??= FONTS.map(([family, , style, file]) => embedded(asset(file), family, style));
  const fontScheme = `<a:fontScheme name="MSA"><a:majorFont><a:latin typeface="Montserrat Black"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Montserrat"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>`;
  const line = `<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`, fill = `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`, effect = `<a:effectStyle><a:effectLst/></a:effectStyle>`;
  const theme = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="MSA-Pakistan"><a:themeElements><a:clrScheme name="MSA">${([["dk1", INK], ["lt1", "FFFFFF"], ["dk2", NAVY], ["lt2", "EFF6F4"], ["accent1", GREEN], ["accent2", "17488C"], ["accent3", "3FE0B4"], ["accent4", "E2592F"], ["accent5", "8C1D26"], ["accent6", "8A3A94"], ["hlink", "2FBF9B"], ["folHlink", "2FBF9B"]] as const).map(([n, c]) => `<a:${n}><a:srgbClr val="${c}"/></a:${n}>`).join("")}</a:clrScheme>${fontScheme}<a:fmtScheme name="MSA"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${effect.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const map = `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`, white = `<p:bg><p:bgPr>${solid("FFFFFF")}<a:effectLst/></p:bgPr></p:bg>`;
  const heading = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${frame([60, 46, 1160, 70])}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB" sz="3000" b="1" i="1">${solid(NAVY)}</a:rPr><a:t>Title</a:t></a:r></a:p></p:txBody></p:sp>`;
  const note = (s: Slide) => `${HEAD}<p:notes ${DRAW}><p:cSld><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${s.notes.split("\n").map((l) => `<a:p><a:r><a:rPr lang="en-GB"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
  const holder = (id: number, type: string, idx: string, [x, y, w, h]: number[]) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${type}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${type === "body" ? "<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang=\"en-GB\"/><a:t>Notes</a:t></a:r></a:p></p:txBody>" : ""}</p:sp>`;
  const main = "presentationml.", first = slides.length + 10, families = Array.from(new Set(FONTS.map(([f]) => f)));
  return pack([
    { name: "[Content_Types].xml", data: coreType(types([["ppt/presentation.xml", main + "presentation.main"], ["ppt/slideMasters/slideMaster1.xml", main + "slideMaster"], ["ppt/slideLayouts/slideLayout1.xml", main + "slideLayout"], ["ppt/notesMasters/notesMaster1.xml", main + "notesMaster"], ["ppt/theme/theme1.xml", "theme"], ["ppt/theme/theme2.xml", "theme"], ...slides.flatMap((_, i): Array<[string, string]> => [[`ppt/slides/slide${i + 1}.xml`, main + "slide"], [`ppt/notesSlides/notesSlide${i + 1}.xml`, main + "notesSlide"]])])).replace(`<Default Extension="png"`, `<Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="fntdata" ContentType="application/x-fontdata"/><Default Extension="png"`) },
    { name: "_rels/.rels", data: rels([["rId1", "officeDocument", "ppt/presentation.xml"], ["rId2", CORE, "docProps/core.xml"]]) },
    { name: "docProps/core.xml", data: core(title) },
    { name: "ppt/presentation.xml", data: `${HEAD}<p:presentation ${DRAW} embedTrueTypeFonts="1" saveSubsetFonts="0"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${W * PX}" cy="${H * PX}"/><p:notesSz cx="6858000" cy="9144000"/><p:embeddedFontLst>${families.map((f) => `<p:embeddedFont><p:font typeface="${f}"/>${FONTS.map(([family, kind], i) => (family === f ? `<p:${kind} r:id="rId${first + i}"/>` : "")).join("")}</p:embeddedFont>`).join("")}</p:embeddedFontLst></p:presentation>` },
    { name: "ppt/_rels/presentation.xml.rels", data: rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "notesMaster", "notesMasters/notesMaster1.xml"], ["rId3", "theme", "theme/theme1.xml"], ...slides.map((_, i): [string, string, string] => [`rId${i + 10}`, "slide", `slides/slide${i + 1}.xml`]), ...FONTS.map((_, i): [string, string, string] => [`rId${first + i}`, "font", `fonts/font${i + 1}.fntdata`])]) },
    { name: "ppt/theme/theme1.xml", data: theme }, { name: "ppt/theme/theme2.xml", data: theme },
    { name: "ppt/slideMasters/slideMaster1.xml", data: `${HEAD}<p:sldMaster ${DRAW}><p:cSld>${white}<p:spTree>${GROUP}${heading}</p:spTree></p:cSld>${map}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>` },
    { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]]) },
    { name: "ppt/slideLayouts/slideLayout1.xml", data: `${HEAD}<p:sldLayout ${DRAW} type="titleOnly"><p:cSld name="Title"><p:spTree>${GROUP}${heading}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]) },
    { name: "ppt/notesMasters/notesMaster1.xml", data: `${HEAD}<p:notesMaster ${DRAW}><p:cSld>${white}<p:spTree>${GROUP}${holder(2, "sldImg", "", [685800, 1143000, 5486400, 3086100])}${holder(3, "body", ` idx="1"`, [685800, 4400550, 5486400, 3600450])}</p:spTree></p:cSld>${map}</p:notesMaster>` },
    { name: "ppt/notesMasters/_rels/notesMaster1.xml.rels", data: rels([["rId1", "theme", "../theme/theme2.xml"]]) },
    ...Array.from(media.files, ([name, data]) => ({ name: `ppt/media/${name}`, data })),
    ...fonts.map((data, i) => ({ name: `ppt/fonts/font${i + 1}.fntdata`, data })),
    ...slides.flatMap((s, i) => [
      { name: `ppt/slides/slide${i + 1}.xml`, data: files[i] },
      { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "notesSlide", `../notesSlides/notesSlide${i + 1}.xml`], ...pages[i].rels]).replace(/(Type="[^"]*\/hyperlink" Target="[^"]*")/g, `$1 TargetMode="External"`) },
      { name: `ppt/notesSlides/notesSlide${i + 1}.xml`, data: note(s) },
      { name: `ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, data: rels([["rId1", "notesMaster", "../notesMasters/notesMaster1.xml"], ["rId2", "slide", `../slides/slide${i + 1}.xml`]]) },
    ]),
  ], true);
}
