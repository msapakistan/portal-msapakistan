/** Builds the files of a toolkit, one by one or all together as a ZIP. */
import { TOOL_GROUPS, toolkitOf, toolkitTitle, toolOf, type ToolId } from "@shared/councilToolkit";
import { termKey } from "@shared/councilPosts";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { deadlines, SHEETS, SLIDES, WORD, type ToolContext } from "../data/toolkit";
import { bylawsOn } from "./bylawsService";
import { holdersOf } from "./councilVacancyService";
import { councilName } from "./localCouncilService";
import { calendarFile, excelFile, pack, slidesFile, wordFile } from "./officeFiles";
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

/** Everything in numbered folders. */
export async function toolkitZip(r: BookRequest): Promise<{ name: string; data: Buffer; mime: string }> {
  const parts: Array<{ name: string; data: Buffer }> = [], groups = Object.keys(TOOL_GROUPS);
  for (const id of toolkitOf(r.type)) { const f = await toolFile(id, r), g = toolOf(id).group; parts.push({ name: g === "book" ? f.name : `${groups.indexOf(g)} ${TOOL_GROUPS[g]}/${f.name}`, data: f.data }); }
  return { name: `${toolkitTitle(r.type)}${r.council ? `, ${fileName(councilName(r.council.entry))}` : ""}.zip`, mime: MIME.zip, data: await pack(parts) };
}
