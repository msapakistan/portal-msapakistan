/** Work to do for a council's President or Coordinator, and the work book of each kind of council. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { canStartEdit, isCouncilBoard } from "@shared/councilAccess";
import { councilWork, conditionsOf, isWorkType, mayTick, tickInput, WORK_TYPES, type WorkFacts, type WorkType } from "@shared/councilWork";
import { MAX_COUNCIL_PICTURES, MAX_PICTURE_KB, MAX_PICTURES, pictureName, pictureType } from "@shared/slideDesign";
import { ownWordsInput, previewOwnWordsInput, previewWordsInput, saveOwnWordsInput, readWordsInput, saveWordsInput, type ToolWords } from "@shared/toolkitWords";
import { MAX_EXTRAS, mayManageToolkit, nextTerm, startsLike, toolkitOf, toolOf, TOOL_IDS, type ToolId, toolTerm, uploadInput, uploadType } from "@shared/councilToolkit";
import { COUNCIL_POST_IDS, termKey } from "@shared/councilPosts";
import { COUNCIL_DOCUMENTS, COUNCIL_STATUS, councilDocumentInput, isNationalOfficial, MAX_PAPERS } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { inOffice } from "@shared/registry";
import { officialProcedure, router } from "./_core/trpc";
import { activityRows } from "./activityReportRouter";
import { logAuditForUser } from "./config/auditService";
import { nameOf, today } from "./registryRouter";
import { councilReports, ngaDay } from "./reportRouter";
import { currentTerm, vacancies } from "./services/councilVacancyService";
import { tick, ticksOf } from "./services/councilWorkService";
import { addCouncilDocument, councilDocuments, councilFor, councilName, councilProfile, councilTest, listCouncils, removeCouncilDocument, updateCouncilDocument } from "./services/localCouncilService";
import { deleteEvidence, paperFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";
import * as accounts from "./services/memberAccountService";
import { delegationOf } from "./services/ngaDelegationService";
import { findPicture, listPictures, readPicture, removePicture, savePicture } from "./services/slidePictureService";
import { portalWords, toolkitFile, toolkitZip, wordsFile } from "./services/toolkitService";
import { addUpload, copyTerm, filesFor, findUpload, hiddenOf, ownWords, removeUpload, savedWords, saveOwnWords, setHidden, termsUsed, uploadsOf } from "./services/toolkitUploadService";
import type { BookRequest } from "./services/workBookService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
type Council = ReturnType<typeof listCouncils>[number];
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND", message: string) => new TRPCError({ code, message });
const HELD = ["completed", "reporting", "evaluation"];

/** Observer Institutes and suspended or closed councils have no work here. */
function typeOf(council: Council): WorkType | null {
  const { status } = councilProfile(council.institute);
  return isWorkType(status) ? status : null;
}
const headOfCouncil = (council: Council): User | undefined => {
  const ours = councilTest(council.institute);
  return accounts.councilOfficialAccounts().filter((a) => ours(a.localCouncil)).map((a) => accounts.findUserById(a.id)!).find(canStartEdit);
};

function factsOf(council: Council, type: WorkType, activities: number | null): WorkFacts {
  const profile = councilProfile(council.institute), ours = councilTest(council.institute), term = termKey(currentTerm()), head = headOfCouncil(council);
  const since = (event: string) => profile.history.find((h) => h.event === event)?.on ?? null;
  return {
    type, term, today: today(), nga: ngaDay(), reports: councilReports(council.institute), activities,
    members: accounts.membersWithCouncil().filter((m) => ours(m.localCouncil)).length,
    filled: COUNCIL_POST_IDS.length - vacancies(council, term).length,
    noc: councilDocuments(council.institute).some((d) => d.type === "noc") || profile.history.some((h) => h.event === "noc"),
    delegates: delegationOf(council.institute)?.userIds.length ?? 0,
    statusSince: since(type === "coordinator" ? "established" : type), councilSince: since("established"),
    officeSince: head?.termStart ? pakistanDay(new Date(head.termStart)) : null,
    nocOn: councilDocuments(council.institute).find((d) => d.type === "noc" && d.on)?.on ?? since("noc"),
    done: ticksOf(council.institute),
  };
}
/** Activities held this term; null when the database can't say. */
const heldBy = (council: Council) => { const name = councilName(council), term = termKey(currentTerm()); return activityRows().then((rows) => rows.filter((a) => a.term === term && a.councils.includes(name) && HELD.includes(a.status)).length, () => null); };

const signedIn = officialProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  const own = me && isCouncilBoard(me) ? councilFor(me.localCouncil) : null, national = Boolean(me && (me.role === "superadmin" || (isNationalOfficial(me) && inOffice(me))));
  if (!me || !(own || national)) throw fail("FORBIDDEN", "This page is for the boards of councils and for national officials.");
  return next({ ctx: { ...ctx, me, own, national } });
});
/** A board sees its own council; national officials choose one. */
function chosen(ctx: { own: Council | null; national: boolean }, short: string | null): Council | null {
  if (!short || ctx.own?.short === short) return ctx.own;
  const c = ctx.national ? listCouncils().find((x) => x.short === short) : undefined;
  if (!c) throw fail("NOT_FOUND", "This council is not open to you.");
  return c;
}
const manager = signedIn.use(({ ctx, next }) => {
  if (!mayManageToolkit(ctx.me)) throw fail("FORBIDDEN", "Only the Vice-President for Internal Affairs, the President and the super admin can change the toolkit.");
  return next({ ctx });
});
/** Words belong to a file of the same format that these kinds of council have. */
function fits(tool: ToolId, types: WorkType[], words: ToolWords) {
  if (toolOf(tool).format !== ("slides" in words ? "pptx" : "docx")) throw fail("BAD_REQUEST", "Only Word files and slides can be changed here.");
  if (!types.every((t) => toolkitOf(t).includes(tool))) throw fail("BAD_REQUEST", "This file is not part of the toolkit of this kind of council.");
}
const kindsInput = z.array(z.enum(WORK_TYPES)).min(1).max(WORK_TYPES.length);
const council = z.string().max(60).nullable();

/** Work due in two weeks or overdue, for the head of a council. Reports have their own line on the home page. */
export function workWaiting(userId: number): { count: number; late: number } {
  const me = accounts.findUserById(userId), c = me && canStartEdit(me) ? councilFor(me.localCouncil) : null, type = c && typeOf(c);
  const list = c && type ? councilWork(factsOf(c, type, null)).filter((t) => !t.id.startsWith("report:") && !t.optional && (t.state === "late" || t.state === "soon")) : [];
  return { count: list.length, late: list.filter((t) => t.state === "late").length };
}

// ---- Letters and papers of the college
const paperId = z.number().int().positive(), paperInput = z.object({ council, id: paperId });
/** The President or Coordinator looks after the council's own uploads; the super admin after all. */
const keepsPapers = (ctx: { me: User; own: Council | null }, c: Council) => ctx.me.role === "superadmin" || (ctx.own?.institute === c.institute && canStartEdit(ctx.me));
function paperOf(ctx: Parameters<typeof keepsPapers>[0] & Parameters<typeof chosen>[0], input: { council: string | null; id: number | null }, change: boolean) {
  const c = chosen(ctx, input.council), paper = c && input.id !== null ? councilDocuments(c.institute).find((d) => d.id === input.id) : undefined;
  if (!c) throw fail("BAD_REQUEST", "Choose a council.");
  if (change && !keepsPapers(ctx, c)) throw fail("FORBIDDEN", "Only the council's President or Coordinator adds and changes the college's papers.");
  if (input.id !== null && !paper) throw fail("NOT_FOUND", "This document has been removed. Reload the page.");
  if (change && paper && !paper.byCouncil && ctx.me.role !== "superadmin") throw fail("FORBIDDEN", "The National Office added this document. Ask them to change it.");
  return { c, paper };
}
const papersRouter = router({
  /** The papers of every council, newest first. */
  all: signedIn.query(({ ctx }) => {
    if (!ctx.national) throw fail("FORBIDDEN", "This list is for national officials.");
    return listCouncils().flatMap((c) => councilDocuments(c.institute).map((d) => ({ ...d, short: c.short, council: councilName(c) }))).sort((a, b) => (b.on ?? b.addedAt).localeCompare(a.on ?? a.addedAt));
  }),
  file: signedIn.input(paperInput).query(async ({ ctx, input }) => {
    const { paper } = paperOf(ctx, input, false), data = paper!.file ? await readEvidence(paper!.file.key) : null;
    if (!data) throw fail("NOT_FOUND", "This file is no longer available.");
    return data;
  }),
  /** Adds a document, or changes one when `id` is given. Without a new file the old one stays. */
  save: signedIn.input(z.object({ council, id: paperId.nullable(), document: councilDocumentInput, file: paperFile.nullable() })).mutation(async ({ ctx, input }) => {
    const { c, paper } = paperOf(ctx, input, true), byCouncil = ctx.me.role !== "superadmin";
    if (!input.file && !input.document.link && !paper?.file) throw fail("BAD_REQUEST", "Attach the document or paste a link to it.");
    if (!paper && councilDocuments(c.institute).length >= MAX_PAPERS) throw fail("BAD_REQUEST", `A council can keep ${MAX_PAPERS} documents at most. Remove an old one first.`);
    const [file] = input.file ? await saveEvidence([input.file]) : [];
    if (paper) {
      updateCouncilDocument(c.institute, paper.id, input.document, file);
      if (file && paper.file) await deleteEvidence([paper.file]);
    } else addCouncilDocument(c.institute, input.document, file ?? null, nameOf(ctx.me), byCouncil);
    void logAuditForUser(ctx.me, paper ? "council.document_changed" : "council.document_added", { category: "admin", entityType: "local_council", before: { institute: c.institute, ...paper }, after: { institute: c.institute, ...input.document } });
    const vpis = byCouncil && !paper ? accounts.nationalOfficialAccounts().map((a) => accounts.findUserById(a.id)!).filter((u) => u.officialPosition === "vpi" && inOffice(u)).map((u) => u.id) : [];
    if (vpis.length) sendNotice({ name: nameOf(ctx.me) }, { title: `${councilName(c)} added a document: ${COUNCIL_DOCUMENTS[input.document.type]}`.slice(0, 200), body: "Read it on the council's page, or under Council Work.", userIds: vpis, email: false });
  }),
  remove: signedIn.input(paperInput).mutation(async ({ ctx, input }) => {
    const { c, paper } = paperOf(ctx, input, true);
    removeCouncilDocument(c.institute, paper!.id);
    if (paper!.file) await deleteEvidence([paper!.file]);
    void logAuditForUser(ctx.me, "council.document_removed", { category: "admin", entityType: "local_council", before: { institute: c.institute, type: paper!.type, on: paper!.on, version: paper!.version } });
  }),
});

/** What a council's files are made from. */
function requestOf(c: Council, activities: number | null): BookRequest {
  const type = typeOf(c);
  if (!type) throw fail("BAD_REQUEST", "There is no toolkit for a council with this status.");
  const facts = factsOf(c, type, activities);
  return { type, term: facts.term, on: facts.today, nga: facts.nga, council: { entry: c, head: headOfCouncil(c)?.name?.trim() ?? "", facts } };
}

// ---- A council's own version of its slides and Word files
/** The President or Coordinator of the council, and those who look after the whole toolkit. */
const changesWords = (ctx: { me: User; own: Council | null }, c: Council) => mayManageToolkit(ctx.me) || (ctx.own?.institute === c.institute && canStartEdit(ctx.me));
function ownFileOf(ctx: Parameters<typeof changesWords>[0] & Parameters<typeof chosen>[0], input: { council: string | null; tool: ToolId }) {
  const c = chosen(ctx, input.council);
  if (!c) throw fail("BAD_REQUEST", "Choose a council.");
  if (!changesWords(ctx, c)) throw fail("FORBIDDEN", "Only the council's President or Coordinator changes its files.");
  const r = requestOf(c, null);
  if (!filesFor(r.type, r.term).some((f) => f.id === input.tool)) throw fail("BAD_REQUEST", "This file is not part of your toolkit.");
  return { c, r };
}
const ownRouter = router({
  words: signedIn.input(ownWordsInput).query(async ({ ctx, input }) => {
    const { c, r } = ownFileOf(ctx, input), national = (await savedWords(r.type, r.term, input.tool)) ?? portalWords(input.tool, r);
    if (!national) throw fail("BAD_REQUEST", "Only Word files and slides can be changed here.");
    return { words: (await ownWords(c.institute, r.term, input.tool)) ?? national, portal: national, term: r.term, council: councilName(c), pictures: listPictures(c.institute).map((p) => p.name) };
  }),
  preview: signedIn.input(previewOwnWordsInput).mutation(async ({ ctx, input }) => {
    const { r } = ownFileOf(ctx, input);
    fits(input.tool, [r.type], input.words);
    const { name, mime, data } = await wordsFile(input.tool, r, input.words);
    return { name, mime, data: data.toString("base64") };
  }),
  save: signedIn.input(saveOwnWordsInput).mutation(async ({ ctx, input }) => {
    const { c, r } = ownFileOf(ctx, input);
    if (input.words) fits(input.tool, [r.type], input.words);
    await saveOwnWords(c.institute, r.term, input.tool, input.words, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, input.words ? "council_toolkit.council_edited" : "council_toolkit.council_reset", { category: "governance", entityType: "council_toolkit", after: { term: r.term, file: toolOf(input.tool).title, council: councilName(c) } });
  }),
});

// ---- Pictures for slides
/** Without a council the pictures are for everyone, and the managers of the toolkit keep them. */
function pictureDesk(ctx: Parameters<typeof changesWords>[0] & Parameters<typeof chosen>[0], short: string | null): Council | null {
  const c = short ? chosen(ctx, short) : null;
  if (c ? !changesWords(ctx, c) : !mayManageToolkit(ctx.me)) throw fail("FORBIDDEN", "You can't change these pictures.");
  return c;
}
const pictureId = z.string().regex(/^[a-z0-9-]{1,60}$/);
const picturesRouter = router({
  list: signedIn.input(z.object({ council })).query(({ ctx, input }) => {
    const c = pictureDesk(ctx, input.council);
    return listPictures(c?.institute).filter((p) => (p.council ?? null) === (c?.institute ?? null)).map(({ name, by, on }) => ({ name, by, on }));
  }),
  show: signedIn.input(z.object({ council, name: pictureId })).query(async ({ ctx, input }) => {
    const c = pictureDesk(ctx, input.council), entry = findPicture(input.name);
    const found = entry && (!entry.council || entry.council === c?.institute) ? await readPicture(input.name) : null;
    if (!found) throw fail("NOT_FOUND", "This picture was removed.");
    return { src: `data:image/${found.type === "jpg" ? "jpeg" : "png"};base64,${found.data}` };
  }),
  add: signedIn.input(z.object({ council, name: z.string().trim().min(1).max(120), data: z.string().max(Math.ceil(MAX_PICTURE_KB * 1024 * 1.4), `A picture can have ${MAX_PICTURE_KB} KB at most.`).regex(/^[A-Za-z0-9+/]+=*$/) })).mutation(async ({ ctx, input }) => {
    const c = pictureDesk(ctx, input.council), type = pictureType(input.data), name = pictureName(c ? `${c.short}-${input.name}` : input.name), old = findPicture(name), mine = listPictures(c?.institute).filter((p) => (p.council ?? null) === (c?.institute ?? null));
    if (!type) throw fail("BAD_REQUEST", "Use a PNG or JPEG picture.");
    if (!name || name === "qr" || name === "map-pakistan") throw fail("BAD_REQUEST", "Give the picture another name.");
    if (old && (old.council ?? null) !== (c?.institute ?? null)) throw fail("BAD_REQUEST", "This name is taken. Give the picture another name.");
    if (!old && mine.length >= (c ? MAX_COUNCIL_PICTURES : MAX_PICTURES)) throw fail("BAD_REQUEST", `You can keep ${c ? MAX_COUNCIL_PICTURES : MAX_PICTURES} pictures at most. Delete one first.`);
    await savePicture({ name, type, data: input.data }, nameOf(ctx.me), today(), c?.institute);
    void logAuditForUser(ctx.me, old ? "slide_picture.replaced" : "slide_picture.added", { category: "governance", entityType: "slide_picture", after: { name, council: c && councilName(c) } });
    return { name };
  }),
  remove: signedIn.input(z.object({ council, name: pictureId })).mutation(async ({ ctx, input }) => {
    const c = pictureDesk(ctx, input.council), entry = findPicture(input.name);
    if (!entry || (entry.council ?? null) !== (c?.institute ?? null)) throw fail("NOT_FOUND", "This picture was already removed.");
    await removePicture(input.name);
    void logAuditForUser(ctx.me, "slide_picture.removed", { category: "governance", entityType: "slide_picture", before: { name: input.name, council: c && councilName(c) } });
  }),
});

export const councilWorkRouter = router({
  papers: papersRouter,
  own: ownRouter,
  pictures: picturesRouter,
  home: signedIn.input(z.object({ council })).query(async ({ ctx, input }) => {
    const c = chosen(ctx, input.council), type = c && typeOf(c), status = c && councilProfile(c.institute).status;
    const facts = c && type ? factsOf(c, type, await heldBy(c)) : null;
    return {
      national: ctx.national, councils: ctx.national ? listCouncils().map((x) => ({ short: x.short, name: councilName(x), status: councilProfile(x.institute).status })) : [],
      council: c && { short: c.short, name: councilName(c), institute: c.institute, type, status: status ? COUNCIL_STATUS[status] : null },
      papers: c ? councilDocuments(c.institute) : [], mayUpload: Boolean(c && keepsPapers(ctx, c)),
      mayTick: Boolean(c && ctx.own === c && canStartEdit(ctx.me)), today: today(), nga: facts?.nga ?? null, term: facts?.term ?? termKey(currentTerm()),
      work: facts ? councilWork(facts) : [], conditions: facts && conditionsOf(facts),
      files: c && type ? filesFor(type, termKey(currentTerm()), c.institute) : [], mayChangeWords: Boolean(c && type && changesWords(ctx, c)), manages: mayManageToolkit(ctx.me),
      sizes: ctx.national ? Object.fromEntries(WORK_TYPES.map((t) => [t, filesFor(t, termKey(currentTerm())).length])) as Record<WorkType, number> : null,
    };
  }),
  tick: signedIn.input(tickInput).mutation(({ ctx, input }) => {
    const c = ctx.own, type = c && typeOf(c);
    if (!c || !type || !canStartEdit(ctx.me)) throw fail("FORBIDDEN", "Only the council's President or Coordinator marks work as done.");
    if (!mayTick(type, termKey(currentTerm()), input.id)) throw fail("BAD_REQUEST", "This is not work that your council marks as done.");
    tick(c.institute, input.id, input.done ? { on: today(), by: nameOf(ctx.me) } : null);
    void logAuditForUser(ctx.me, input.done ? "council_work.done" : "council_work.reopened", { category: "governance", entityType: "council_work", after: { council: councilName(c), work: input.id } });
  }),
  /** One file of the toolkit, or all of them as a ZIP: with the council's own names and dates, or the general ones of a kind for national officials. */
  file: signedIn.input(z.object({ council, type: z.enum(WORK_TYPES).nullable(), tool: z.string().max(60) })).mutation(async ({ ctx, input }) => {
    let request: BookRequest, title: string;
    if (input.type) {
      if (!ctx.national) throw fail("FORBIDDEN", "You can open the toolkit of your own council.");
      request = { type: input.type, term: termKey(currentTerm()), on: today(), nga: ngaDay(), council: null }; title = COUNCIL_STATUS[input.type];
    } else {
      const c = chosen(ctx, input.council);
      if (!c) throw fail("BAD_REQUEST", "There is no toolkit for a council with this status.");
      request = requestOf(c, input.tool === "all" || input.tool === "book" ? await heldBy(c) : null); title = councilName(c);
    }
    const file = input.tool === "all" ? await toolkitZip(request) : await toolkitFile(input.tool, request);
    if (!file) throw fail("BAD_REQUEST", "This file is not part of the toolkit of this kind of council.");
    const { name, mime, data } = file, dot = name.lastIndexOf(".");
    return { name: input.tool === "all" ? name.replace(/(, .*)?\.zip$/, `, ${title}.zip`) : `${name.slice(0, dot)}, ${title}${name.slice(dot)}`, mime, data: data.toString("base64") };
  }),
  /** The files of a term, for those who look after them. */
  manage: manager.input(z.object({ term: toolTerm.nullable() })).query(({ input }) => {
    const now = termKey(currentTerm()), terms = Array.from(new Set([nextTerm(now), now, ...termsUsed()])).sort().reverse(), term = input.term && terms.includes(input.term) ? input.term : now;
    const earlier = terms.filter((t) => t < term && uploadsOf(t).length + hiddenOf(t).length > 0)[0] ?? null;
    return { now, terms, term, uploads: uploadsOf(term), hidden: hiddenOf(term), earlier };
  }),
  /** The words of a Word file or slides as councils get them now, to change on the page. */
  words: manager.input(readWordsInput).query(async ({ input: { term, tool, type } }) => {
    const portal = (t: WorkType) => portalWords(tool, { type: t, term, on: today() }), now = async (t: WorkType) => (await savedWords(t, term, tool)) ?? portal(t);
    if (!toolkitOf(type).includes(tool)) throw fail("BAD_REQUEST", "This file is not part of the toolkit of this kind of council.");
    const words = await now(type);
    if (!words) throw fail("BAD_REQUEST", "Only Word files and slides can be changed here.");
    const all = WORK_TYPES.filter((t) => toolkitOf(t).includes(tool)), same: WorkType[] = [];
    for (const t of all) if (JSON.stringify(await now(t)) === JSON.stringify(words)) same.push(t);
    return { words, portal: portal(type)!, same, pictures: listPictures().map((p) => p.name), replaces: uploadsOf(term).find((u) => u.tool === tool && !u.words && u.types.includes(type))?.name ?? null };
  }),
  previewWords: manager.input(previewWordsInput).mutation(async ({ input: { term, tool, type, words } }) => {
    fits(tool, [type], words);
    const { name, mime, data } = await wordsFile(tool, { type, term, on: today(), nga: ngaDay(), council: null }, words);
    return { name, mime, data: data.toString("base64") };
  }),
  saveWords: manager.input(saveWordsInput).mutation(async ({ ctx, input: { term, tool, types, words } }) => {
    fits(tool, types, words);
    const t = toolOf(tool);
    await addUpload({ term, types, tool, title: t.title, text: t.text, group: t.group, name: t.title, data: JSON.stringify(words) }, "slides" in words ? "pptx" : "docx", nameOf(ctx.me), today(), true);
    void logAuditForUser(ctx.me, "council_toolkit.edited", { category: "governance", entityType: "council_toolkit", after: { term, file: t.title, councils: types } });
  }),
  upload: manager.input(uploadInput).mutation(async ({ ctx, input }) => {
    const format = uploadType(input.name);
    if (!format) throw fail("BAD_REQUEST", "Use a PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PNG or JPEG file.");
    if (!startsLike(format, Buffer.from(input.data.slice(0, 12), "base64").toString("latin1"))) throw fail("BAD_REQUEST", "The content of this file doesn't fit its name. Open it, save it again and retry.");
    if (!input.tool && uploadsOf(input.term).filter((u) => !u.tool).length >= MAX_EXTRAS) throw fail("BAD_REQUEST", `A term can have ${MAX_EXTRAS} added files at most.`);
    const u = await addUpload(input, format, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, "council_toolkit.uploaded", { category: "governance", entityType: "council_toolkit", after: { term: u.term, file: u.title, name: u.name, councils: u.types } });
  }),
  /** Takes an uploaded file away from these kinds of council; the portal's own file comes back. */
  remove: manager.input(z.object({ id: z.string().uuid(), types: kindsInput })).mutation(async ({ ctx, input }) => {
    const u = findUpload(input.id);
    if (!u) throw fail("NOT_FOUND", "This file was already removed.");
    await removeUpload(input.id, input.types);
    void logAuditForUser(ctx.me, "council_toolkit.removed", { category: "governance", entityType: "council_toolkit", before: { term: u.term, file: u.title, name: u.name, councils: input.types } });
  }),
  hide: manager.input(z.object({ term: toolTerm, types: kindsInput, tool: z.enum(TOOL_IDS), hide: z.boolean() })).mutation(({ ctx, input }) => {
    setHidden(input.term, input.types, input.tool, input.hide);
    void logAuditForUser(ctx.me, input.hide ? "council_toolkit.hidden" : "council_toolkit.shown", { category: "governance", entityType: "council_toolkit", after: input });
  }),
  copy: manager.input(z.object({ from: toolTerm, to: toolTerm })).mutation(async ({ ctx, input }) => {
    if (input.from >= input.to) throw fail("BAD_REQUEST", "Copy from an earlier term.");
    const copied = await copyTerm(input.from, input.to, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, "council_toolkit.copied", { category: "governance", entityType: "council_toolkit", after: { ...input, copied } });
    return { copied };
  }),
});
