/** Builds the files of a toolkit, one by one or all together as a ZIP. */
import { TOOL_GROUPS, TOOL_IDS, toolkitTitle, toolOf, type ToolId } from "@shared/councilToolkit";
import { termKey } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { toolWords, type Place, type ToolWords } from "@shared/toolkitWords";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { deadlines, names, SHEETS, SLIDES, WORD, type ToolContext } from "../data/toolkit";
import { bylawsOn } from "./bylawsService";
import { holdersOf } from "./councilVacancyService";
import { councilName } from "./localCouncilService";
import { calendarFile, excelFile, pack, slidesFile, wordFile } from "./officeFiles";
import { filesFor, savedWords, uploadedFile } from "./toolkitUploadService";
import { renderWorkBook, type BookRequest } from "./workBookService";

export const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ics: "text/calendar", zip: "application/zip" } as const;
/** A name that Windows accepts. */
const fileName = (t: string) => t.replace(/[\\/:*?"<>|]/g, "").trim();

/** The samples as they stand in the bylaws; if a motion takes them out, the toolkit keeps the text of the 2026-27 edition. */
function samples(on: string): (id: string) => string {
  const now = new Map(bylawsOn(on).map((c) => [c.id, c.text]));
  return (id) => (now.get(id) ?? BYLAWS_2026.find(([book, no]) => book + no === id)?.[2] ?? "").split("\n").filter((l) => !/^\(NOC\)$|^SAMPLE /.test(l.trim())).join("\n");
}

const contextOf = (r: BookRequest): ToolContext => ({ type: r.type, term: r.term, on: r.on, nga: r.nga, clause: samples(r.on), council: r.council && { name: councilName(r.council.entry), institute: r.council.entry.institute, head: r.council.head, noc: r.council.facts.nocOn ? showPartialDate(r.council.facts.nocOn) : null, holders: Object.fromEntries(holdersOf(r.council.entry, termKey(r.term))) } });
/** Changes every text in a file, and nothing else. */
const everyText = <T>(v: T, change: (t: string) => string): T => (typeof v === "string" ? change(v) : Array.isArray(v) ? v.map((x) => everyText(x, change)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "kind" ? x : everyText(x, change)])) : v) as T;

/** The portal's own words, with {council} and the like where each council's details go. */
export function portalWords(id: ToolId, r: Omit<BookRequest, "council" | "nga">): ToolWords | null {
  const far = "2099-12-31", c: ToolContext = { ...contextOf({ ...r, nga: far, council: null }), council: { name: "{council}", institute: "{college}", head: "{name}", noc: "{noc}", holders: {} } };
  const made = id in WORD ? { word: WORD[id]!(c) } : id in SLIDES ? { slides: SLIDES[id]!(c) } : null;
  return made && toolWords.parse(everyText(made, (t) => t.replaceAll(showPartialDate(far), "{nga}").replaceAll(r.term, "{term}")));
}
export async function wordsFile(id: ToolId, r: BookRequest, words: ToolWords): Promise<{ name: string; data: Buffer; mime: string }> {
  const t = toolOf(id), n = names(contextOf(r)), slides = "slides" in words;
  const put: Record<Place, string> = { council: n.council, college: n.college, name: n.head, term: r.term, nga: r.nga ? showPartialDate(r.nga) : "[date]", noc: contextOf(r).council?.noc ?? "[date]" };
  const full = everyText(words, (x) => x.replace(/\{(council|college|name|term|nga|noc)\}/g, (_, k: Place) => put[k]));
  return { name: `${fileName(t.title)}.${slides ? "pptx" : "docx"}`, mime: MIME[slides ? "pptx" : "docx"], data: await ("slides" in full ? slidesFile(t.title, full.slides) : wordFile(full.word)) };
}

export async function toolFile(id: ToolId, r: BookRequest): Promise<{ name: string; data: Buffer; mime: string }> {
  const t = toolOf(id), name = `${fileName(t.title)}.${t.format}`, mime = MIME[t.format];
  if (id === "book") return { name, mime, data: await renderWorkBook(r) };
  const c = contextOf(r);
  const data = id in WORD ? await wordFile(WORD[id]!(c)) : id in SHEETS ? await excelFile(t.title, SHEETS[id]!(c)) : id in SLIDES ? await slidesFile(t.title, SLIDES[id]!(c))
    : calendarFile(`${c.council?.name ?? "MSA-Pakistan council"}: deadlines`, r.on, deadlines(c).filter((d) => d.day >= r.on).map((d) => ({ id: `${r.type}-${d.id}`, day: d.day, title: d.title, text: `${d.how} ${d.rule}` })));
  return { name, mime, data };
}

/** What a council gets under this entry: the National Office's file for the term if there is one, else the one that the portal makes. Null when the entry is not in its toolkit. */
export async function toolkitFile(id: string, r: BookRequest): Promise<{ name: string; data: Buffer; mime: string } | null> {
  const entry = filesFor(r.type, r.term).find((f) => f.id === id);
  if (!entry) return null;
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
  for (const e of filesFor(r.type, r.term)) {
    const f = (await toolkitFile(e.id, r))!, folder = e.group === "book" ? "" : `${groups.indexOf(e.group)} ${TOOL_GROUPS[e.group]}/`, dot = f.name.lastIndexOf(".");
    let name = folder + f.name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${folder}${f.name.slice(0, dot)} (${n})${f.name.slice(dot)}`;
    taken.add(name.toLowerCase());
    parts.push({ name, data: f.data });
  }
  return { name: `${toolkitTitle(r.type)}${r.council ? `, ${fileName(councilName(r.council.entry))}` : ""}.zip`, mime: MIME.zip, data: await pack(parts) };
}
