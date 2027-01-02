/** Builds the files of a toolkit, one by one or all together as a ZIP. */
import { TOOL_GROUPS, TOOL_IDS, toolkitTitle, toolOf, type ToolId } from "@shared/councilToolkit";
import { COUNCIL_POST_IDS, termKey, type CouncilPost } from "@shared/councilPosts";
import { COUNCIL_STATUS, showPartialDate } from "@shared/councilProfile";
import type { Slide } from "@shared/slideDesign";
import type { SceneShow } from "@shared/slideScene";
import { putPlaces, toolWords, type Place, type ToolWords } from "@shared/toolkitWords";
import QRCode from "qrcode";
import { ENV } from "../_core/env";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { deadlines, names, SHEETS, SLIDES, WORD, type ToolContext } from "../data/toolkit";
import { bylawsOn } from "./bylawsService";
import { holdersOf } from "./councilVacancyService";
import { councilName } from "./localCouncilService";
import { slidesFile, slidesShow } from "./deckFile";
import { calendarFile, excelFile, pack, wordFile } from "./officeFiles";
import { slidePictures } from "./slidePictureService";
import { filesFor, ownWords, savedWords, uploadedFile } from "./toolkitUploadService";
import { renderWorkBook, type BookRequest } from "./workBookService";

export const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ics: "text/calendar", zip: "application/zip" } as const;
/** A name that Windows accepts. */
const fileName = (t: string) => t.replace(/[\\/:*?"<>|]/g, "").trim();

/** The samples as they stand in the bylaws; if a motion takes them out, the toolkit keeps the text of the 2026-27 edition. */
function samples(on: string): (id: string) => string {
  const now = new Map(bylawsOn(on).map((c) => [c.id, c.text]));
  return (id) => (now.get(id) ?? BYLAWS_2026.find(([book, no]) => book + no === id)?.[2] ?? "").split("\n").filter((l) => !/^\(NOC\)$|^SAMPLE /.test(l.trim())).join("\n");
}

const contextOf = (r: BookRequest): ToolContext => ({ type: r.type, term: r.term, on: r.on, nga: r.nga, clause: samples(r.on), council: r.council && { name: councilName(r.council.entry), institute: r.council.entry.institute, head: r.council.head, noc: r.council.facts.nocOn ? showPartialDate(r.council.facts.nocOn) : null, holders: Object.fromEntries(holdersOf(r.council.entry, termKey(r.term))), status: COUNCIL_STATUS[r.type], established: r.council.facts.councilSince ? showPartialDate(r.council.facts.councilSince) : null, members: r.council.facts.members } });
/** What stands for {council}, {status} and the like. What the portal doesn't know stays in [brackets]. */
function placesOf(r: BookRequest): Record<Place, string> {
  const c = contextOf(r), n = names(c);
  return {
    ...(Object.fromEntries(COUNCIL_POST_IDS.map((p) => [p, c.council?.holders[p] || "[Name]"])) as Record<CouncilPost, string>),
    council: n.council, college: n.college, name: n.head, term: r.term, nga: r.nga ? showPartialDate(r.nga) : "[date]", noc: c.council?.noc ?? "[date]",
    status: c.council?.status ?? COUNCIL_STATUS[r.type], established: c.council?.established ?? "[date]", members: c.council?.members ? String(c.council.members) : "[number]",
  };
}
async function picturesFor(slides: Slide[], council?: string) {
  const pictures = new Map(await slidePictures(slides, council));
  if (slides.some((s) => s.picture === "qr")) pictures.set("qr", { type: "png", data: await QRCode.toBuffer(ENV.portalBaseUrl ? `${ENV.portalBaseUrl.replace(/\/+$/, "")}/join` : "https://msapakistan.org", { width: 720, margin: 1, color: { dark: "#14284A" } }) });
  return pictures;
}
export const deckOf = async (title: string, slides: Slide[], foot: string, council?: string): Promise<Buffer> => slidesFile(title, slides, { pictures: await picturesFor(slides, council), foot });
/** The same slides, for the screen of the portal. */
export const showOf = async (slides: Slide[], foot: string): Promise<SceneShow> => slidesShow(slides, { pictures: await picturesFor(slides), foot });
/** Changes every text in a file, and nothing else. */
export const everyText = <T>(v: T, change: (t: string) => string): T => (typeof v === "string" ? change(v) : Array.isArray(v) ? v.map((x) => everyText(x, change)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ["kind", "layout", "look", "picture"].includes(k) ? x : everyText(x, change)])) : v) as T;

/** The portal's own words, with {council} and the like where each council's details go. */
export function portalWords(id: ToolId, r: Omit<BookRequest, "council" | "nga">): ToolWords | null {
  const far = "2099-12-31", c: ToolContext = { ...contextOf({ ...r, nga: far, council: null }), council: { name: "{council}", institute: "{college}", head: "{name}", noc: "{noc}", holders: {} } };
  const made = id in WORD ? { word: WORD[id]!(c) } : id in SLIDES ? { slides: SLIDES[id]!(c) } : null;
  return made && toolWords.parse(everyText(made, (t) => t.replaceAll(showPartialDate(far), "{nga}").replaceAll(r.term, "{term}")));
}
export async function wordsFile(id: ToolId, r: BookRequest, words: ToolWords): Promise<{ name: string; data: Buffer; mime: string }> {
  const t = toolOf(id), slides = "slides" in words, put = placesOf(r), full = everyText(words, (x) => putPlaces(x, put));
  return { name: `${fileName(t.title)}.${slides ? "pptx" : "docx"}`, mime: MIME[slides ? "pptx" : "docx"], data: await ("slides" in full ? deckOf(t.title, full.slides, `${put.council}   ${r.term}`, r.council?.entry.institute) : wordFile(full.word)) };
}

export async function toolFile(id: ToolId, r: BookRequest): Promise<{ name: string; data: Buffer; mime: string }> {
  const t = toolOf(id), name = `${fileName(t.title)}.${t.format}`, mime = MIME[t.format];
  if (id === "book") return { name, mime, data: await renderWorkBook(r) };
  if (id in SLIDES) return wordsFile(id, r, { slides: SLIDES[id]!(contextOf(r)) });
  const c = contextOf(r);
  const data = id in WORD ? await wordFile(WORD[id]!(c)) : id in SHEETS ? await excelFile(t.title, SHEETS[id]!(c))
    : calendarFile(`${c.council?.name ?? "MSA-Pakistan council"}: deadlines`, r.on, deadlines(c).filter((d) => d.day >= r.on).map((d) => ({ id: `${r.type}-${d.id}`, day: d.day, title: d.title, text: `${d.how} ${d.rule}` })));
  return { name, mime, data };
}

/** What a council gets under this entry: the National Office's file for the term if there is one, else the one that the portal makes. Null when the entry is not in its toolkit. */
export async function toolkitFile(id: string, r: BookRequest): Promise<{ name: string; data: Buffer; mime: string } | null> {
  const entry = filesFor(r.type, r.term, r.council?.entry.institute).find((f) => f.id === id);
  if (!entry) return null;
  const mine = r.council && entry.council && (await ownWords(r.council.entry.institute, r.term, id));
  if (mine) return wordsFile(id as ToolId, r, mine);
  const own = entry.own && (await uploadedFile(r.type, r.term, id));
  if (own) return { name: `${fileName(entry.title)}.${own.format}`, data: own.data, mime: own.mime };
  const words = entry.own && (await savedWords(r.type, r.term, id));
  if (words) return wordsFile(id as ToolId, r, words);
  return (TOOL_IDS as string[]).includes(id) ? toolFile(id as ToolId, r) : null;
}

/** Everything in numbered folders. */
export async function toolkitZip(r: BookRequest): Promise<{ name: string; data: Buffer; mime: string }> {
  const parts: Array<{ name: string; data: Buffer }> = [], groups = Object.keys(TOOL_GROUPS);
  const taken = new Set<string>();
  for (const e of filesFor(r.type, r.term, r.council?.entry.institute)) {
    const f = (await toolkitFile(e.id, r))!, folder = e.group === "book" ? "" : `${groups.indexOf(e.group)} ${TOOL_GROUPS[e.group]}/`, dot = f.name.lastIndexOf(".");
    let name = folder + f.name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${folder}${f.name.slice(0, dot)} (${n})${f.name.slice(dot)}`;
    taken.add(name.toLowerCase());
    parts.push({ name, data: f.data });
  }
  return { name: `${toolkitTitle(r.type)}${r.council ? `, ${fileName(councilName(r.council.entry))}` : ""}.zip`, mime: MIME.zip, data: await pack(parts) };
}
