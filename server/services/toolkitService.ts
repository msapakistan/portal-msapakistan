/** Builds the files of a toolkit, one by one or all together as a ZIP. */
import { TOOL_GROUPS, TOOL_IDS, toolkitTitle, toolOf, type ToolId } from "@shared/councilToolkit";
import { termKey } from "@shared/councilPosts";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { deadlines, SHEETS, SLIDES, WORD, type ToolContext } from "../data/toolkit";
import { bylawsOn } from "./bylawsService";
import { holdersOf } from "./councilVacancyService";
import { councilName } from "./localCouncilService";
import { calendarFile, excelFile, pack, slidesFile, wordFile } from "./officeFiles";
import { filesFor, uploadedFile } from "./toolkitUploadService";
import { renderWorkBook, type BookRequest } from "./workBookService";

export const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ics: "text/calendar", zip: "application/zip" } as const;
/** A name that Windows accepts. */
const fileName = (t: string) => t.replace(/[\\/:*?"<>|]/g, "").trim();

/** The samples as they stand in the bylaws; if a motion takes them out, the toolkit keeps the text of the 2026-27 edition. */
function samples(on: string): (id: string) => string {
  const now = new Map(bylawsOn(on).map((c) => [c.id, c.text]));
  return (id) => (now.get(id) ?? BYLAWS_2026.find(([book, no]) => book + no === id)?.[2] ?? "").split("\n").filter((l) => !/^\(NOC\)$|^SAMPLE /.test(l.trim())).join("\n");
}

export async function toolFile(id: ToolId, r: BookRequest): Promise<{ name: string; data: Buffer; mime: string }> {
  const t = toolOf(id), name = `${fileName(t.title)}.${t.format}`, mime = MIME[t.format];
  if (id === "book") return { name, mime, data: await renderWorkBook(r) };
  const c: ToolContext = { type: r.type, term: r.term, on: r.on, nga: r.nga, clause: samples(r.on), council: r.council && { name: councilName(r.council.entry), institute: r.council.entry.institute, head: r.council.head, holders: Object.fromEntries(holdersOf(r.council.entry, termKey(r.term))) } };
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
