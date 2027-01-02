/** The plenary presentation: made from what the portal knows of the assembly, changed and downloaded by the plenary team. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { BOOKS, proposalName } from "@shared/bylaws";
import { termKey } from "@shared/councilPosts";
import { nextTerm } from "@shared/councilToolkit";
import { ITEM_PRESETS } from "@shared/elections";
import { OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { LEADS, MAX_TEAM, PLENARY_ROLES, seatInput, type PlenaryLevel } from "@shared/plenaryTeam";
import { inOffice } from "@shared/registry";
import { slideList, slideWords } from "@shared/toolkitWords";
import { protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { officialAccess } from "./config/modulePermissionService";
import * as ccc from "./config/cccEngine";
import { plenarySlides, type PlenaryFacts } from "./data/plenarySlides";
import { nameOf, today } from "./registryRouter";
import { listChanges, whoProposed } from "./services/bylawsService";
import { currentTerm } from "./services/councilVacancyService";
import { contests, electionsOf } from "./services/electionService";
import * as accounts from "./services/memberAccountService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import { sendNotice } from "./services/memberNoticeService";
import { adoptDraft, inTurn, plenaryEntry, savedPlenary, savePlenary, setSeat, teamOf } from "./services/plenarySlidesService";
import { listPictures } from "./services/slidePictureService";
import { deckOf, MIME, showOf } from "./services/toolkitService";

/** The order in which reports are given, with words that name the post in the record of past officials. */
const POSTS: Array<[OfficialPosition, RegExp]> = [
  ["president", /^(national )?president\b/i], ["vpi", /internal/i], ["vpe", /external/i], ["vpm", /members|secretary general/i], ["vpf", /financ/i], ["vpa", /activit/i], ["vpcb", /capacity/i], ["vpprc", /public relation|communication/i],
  ["nora", /SCORA|\bNORA\b/i], ["norp", /SCORP|\bNORP\b/i], ["nore", /SCORE|\bNORE\b/i], ["neo", /SCOPE|\bNEO\b/i], ["npo", /SCOPH|\bNPO\b/i], ["nome", /SCOME|\bNOME\b/i], ["nowa", /SCOWA|\bNOWA\b/i],
];
const ROLE_ORDER = Object.keys(PLENARY_ROLES);
const isDay = (d: string) => /^20\d\d-\d\d-\d\d/.test(d);

/** 0 stands for the next NGA, before its assembly is set up. */
function factsOf(id: number): PlenaryFacts {
  const s = id ? ccc.listSessions().find((x) => x.id === id) : null;
  if (id && !s) throw new TRPCError({ code: "NOT_FOUND", message: "This assembly was removed. Reload the page." });
  const sga = s?.kind === "sga", term = termKey(currentTerm()), year = s && isDay(s.scheduledFor) ? s.scheduledFor.slice(0, 4) : String(Number(term.slice(0, 4)) + 1);
  const working = accounts.nationalOfficialAccounts().map((a) => ({ name: a.name, position: accounts.findUserById(a.id)?.officialPosition })), record = listNationalOfficials().filter((o) => termKey(o.term) === term && !o.until);
  const holder = (p: OfficialPosition, r: RegExp) => working.find((a) => a.position === p)?.name || record.find((o) => o.group === (p === "president" || p.startsWith("vp") ? "Executive Board" : "Team of Officials") && r.test(o.position))?.name || "[Name]";
  const supco = working.filter((a) => a.position === "supco" && a.name).map((a) => a.name), open = listChanges().filter((c) => c.state === "proposed" && (!id || !s || !isDay(s.scheduledFor) || c.meetingOn === s.scheduledFor.slice(0, 10) || c.meeting === s.title));
  const people = (id ? electionsOf(id) : []).flatMap((e) => e.items.filter((i) => i.kind === "people" && i.position).map((i) => ({ post: i.title, candidates: i.candidates.filter((c) => contests(e, i, c)).map((c) => `${c.name}${c.council ? ` (${c.council})` : ""}`) })));
  const assembly = s?.title || `National General Assembly ${year}`;
  return {
    assembly: assembly.replace(/^MSA-Pakistan\s+/i, ""), short: `${sga ? "SGA" : "NGA"} ${year}`, year, venue: s?.venue ?? "", term, nextTerm: nextTerm(term),
    reports: POSTS.map(([p, r]) => ({ post: OFFICIAL_POSITION_LABELS[p], name: holder(p, r) })),
    supco: supco.length ? supco : record.filter((o) => o.group === "Supervising Council").map((o) => o.name),
    suspensions: open.filter((c) => c.kind === "suspend").map((c) => ({ by: whoProposed(c), text: `${proposalName(c)}: to suspend ${BOOKS[c.book]} ${c.no}${c.until ? `, until ${c.until}` : ""}.\n\n${c.reason}`.slice(0, 1500) })),
    changes: open.filter((c) => !["suspend", "wording"].includes(c.kind)).map((c) => ({ ref: proposalName(c), what: `${BOOKS[c.book]} ${c.no}`, by: whoProposed(c) })),
    votes: people.length ? people : ITEM_PRESETS.filter((p) => p.item.kind === "people" && p.item.position && p.item.section !== "Plenary team").map((p) => ({ post: p.item.title, candidates: [] })),
  };
}
const at = z.object({ assembly: z.number().int().min(0) });
const fileOf = async (id: number, slides: z.infer<typeof slideList>) => { const f = factsOf(id); return { name: `Plenary slides, ${f.short}.pptx`, mime: MIME.pptx, data: (await deckOf(`Plenary slides, ${f.assembly}`, slides, f.assembly)).toString("base64") }; };
const portal = (id: number) => slideList.parse(plenarySlides(factsOf(id)));
const slidesOf = async (id: number) => (await savedPlenary(id)) ?? portal(id);

// ---- Who may do what. This page does not hang on a module: the team has to reach it on the day, members and officials alike.
type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "CONFLICT" | "NOT_FOUND", message: string) => new TRPCError({ code, message });
const over = (id: number) => Boolean(id) && ccc.listSessions().find((s) => s.id === id)?.status === "concluded";
/** The National President, the Secretary General and the super admin enter who was elected Chair and Vice Chair. */
const namesLeads = (me: User) => me.role === "superadmin" || (inOffice(me) && ["president", "vpm"].includes(me.officialPosition ?? ""));
/** Until there is a Chair or Vice Chair, officials with access to Plenary prepare the slides. Afterwards they only watch, unless the Chair gives them more. */
export function plenaryAccess(me: User, id: number): { level: PlenaryLevel; leads: boolean; names: boolean } {
  const team = teamOf(id), seat = team.find((s) => s.userId === me.id), names = namesLeads(me), lead = Boolean(seat && LEADS.includes(seat.role));
  if (me.role === "superadmin") return { level: "edit", leads: true, names };
  if (over(id)) return { level: seat ? (seat.level === "none" ? "none" : "view") : names || officialAccess(me, "plenary").level !== "none" ? "view" : "none", leads: false, names: false };
  if (lead) return { level: "edit", leads: true, names };
  if (seat) return { level: seat.level, leads: false, names };
  const official = officialAccess(me, "plenary").level, led = team.some((s) => LEADS.includes(s.role));
  return { level: names || official !== "none" ? (!led && (names || official === "edit") ? "edit" : "view") : "none", leads: false, names };
}
/** The assemblies, newest first; 0 stands in for the next NGA until it is set up. */
async function assemblies() {
  const open = ccc.currentSession();
  if (open && open.status !== "concluded") await inTurn(() => adoptDraft(open.id));
  const all = ccc.listSessions().map((s) => ({ id: s.id, title: s.title, on: isDay(s.scheduledFor) ? s.scheduledFor.slice(0, 10) : null, over: s.status === "concluded" }));
  return { chosen: open?.id ?? all[0]?.id ?? 0, rows: all.length ? all : [{ id: 0, title: factsOf(0).assembly, on: null, over: false }] };
}
const signedIn = protectedProcedure.use(({ ctx, next }) => { const me = accounts.findUserById(ctx.user!.id); if (!me) throw fail("FORBIDDEN", "Sign in again."); return next({ ctx: { ...ctx, me } }); });
const on = (needed: "view" | "edit") => signedIn.input(at).use(({ ctx, input, next }) => {
  factsOf(input.assembly);
  const may = plenaryAccess(ctx.me, input.assembly);
  if (may.level === "none") throw fail("FORBIDDEN", "These slides are for the plenary team. Ask the Chair or Vice Chair for access.");
  if (needed === "edit" && may.level !== "edit") throw fail("FORBIDDEN", "You can open these slides but not change them. Ask the Chair or Vice Chair.");
  return next({ ctx: { ...ctx, may } });
});
const label = (u: User | undefined) => u?.localCouncil ?? u?.institution ?? "";

export const plenarySlidesRouter = router({
  /** Whether the page belongs in this person's menu. */
  mine: signedIn.query(async ({ ctx }) => (await assemblies()).rows.some((a) => plenaryAccess(ctx.me, a.id).level !== "none")),
  list: signedIn.query(async ({ ctx }) => {
    const { chosen, rows } = await assemblies(), mine = rows.flatMap((r) => { const may = plenaryAccess(ctx.me, r.id); return may.level === "none" ? [] : [{ ...r, ...may, changed: plenaryEntry(r.id), led: teamOf(r.id).some((s) => LEADS.includes(s.role)) }]; });
    return { chosen: mine.some((r) => r.id === chosen) ? chosen : mine[0]?.id ?? 0, assemblies: mine };
  }),
  /** Asked every few seconds while the slides are on the screen. */
  version: on("view").query(({ input }) => plenaryEntry(input.assembly)?.version ?? 0),
  show: on("view").query(async ({ input }) => { const version = plenaryEntry(input.assembly)?.version ?? 0, slides = await slidesOf(input.assembly); return { version, ...(await showOf(slides, factsOf(input.assembly).assembly)) }; }),
  file: on("view").query(async ({ input }) => fileOf(input.assembly, await slidesOf(input.assembly))),
  words: on("edit").query(async ({ input }) => { const version = plenaryEntry(input.assembly)?.version ?? 0, slides = await slidesOf(input.assembly); return { version, slides, portal: portal(input.assembly), title: factsOf(input.assembly).assembly, pictures: listPictures().map((p) => p.name) }; }),
  preview: on("edit").input(z.object({ slides: slideList })).mutation(({ input }) => fileOf(input.assembly, input.slides)),
  /** Null goes back to the slides that the portal makes. `version` is the one that was changed. */
  save: on("edit").input(z.object({ slides: slideList.nullable(), version: z.number().int().min(0) })).mutation(({ ctx, input }) => inTurn(async () => {
    const f = factsOf(input.assembly), now = plenaryEntry(input.assembly);
    if ((now?.version ?? 0) !== input.version) throw fail("CONFLICT", `${now?.by ?? "Someone"} changed the slides while you were working. Download a preview of yours, then open the slides again.`);
    await savePlenary(input.assembly, input.slides, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, input.slides ? "plenary_slides.edited" : "plenary_slides.reset", { category: "governance", entityType: "plenary_slides", after: { assembly: f.assembly } });
  })),
  /** Changes one slide, such as the votes of a motion, while others may work on other slides. */
  saveSlide: on("edit").input(z.object({ index: z.number().int().min(0), before: slideWords, slide: slideWords })).mutation(({ ctx, input }) => inTurn(async () => {
    const slides = slideList.parse(await slidesOf(input.assembly)), same = JSON.stringify(slideWords.parse(input.before));
    if (!slides[input.index] || JSON.stringify(slides[input.index]) !== same) throw fail("CONFLICT", "Someone else changed this slide. Close this window and open the slide again.");
    slides[input.index] = input.slide;
    await savePlenary(input.assembly, slides, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, "plenary_slides.slide_edited", { category: "governance", entityType: "plenary_slides", after: { assembly: factsOf(input.assembly).assembly, slide: input.index + 1 } });
  })),
  team: on("view").query(({ input }) => teamOf(input.assembly).flatMap((s) => { const u = accounts.findUserById(s.userId); return u ? [{ ...s, name: nameOf(u), council: label(u) }] : []; }).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name))),
  /** People to add, by name, email or membership ID. */
  people: on("view").input(z.object({ text: z.string().trim().min(3).max(120) })).query(({ ctx, input }) => {
    if (!ctx.may.leads && !ctx.may.names) throw fail("FORBIDDEN", "Only the Chair and Vice Chair add people.");
    const taken = new Set(teamOf(input.assembly).map((s) => s.userId));
    return accounts.searchAccounts(input.text, 30).filter((u) => u.active !== false && u.role !== "superadmin" && !taken.has(u.id) && (u.role !== "user" || u.membershipStatus === "Active")).slice(0, 8).map((u) => ({ userId: u.id, name: nameOf(u), council: label(u) }));
  }),
  /** Gives someone a seat or changes it; a role of null takes it away. */
  seat: signedIn.input(z.union([seatInput, seatInput.extend({ role: z.null(), level: z.literal("none") })])).mutation(({ ctx, input }) => {
    factsOf(input.assembly);
    const may = plenaryAccess(ctx.me, input.assembly), old = teamOf(input.assembly).find((s) => s.userId === input.userId), u = accounts.findUserById(input.userId);
    const aboutLead = (input.role && LEADS.includes(input.role)) || (old && LEADS.includes(old.role));
    if (aboutLead ? !may.names : !may.leads) throw fail("FORBIDDEN", aboutLead ? "The National President, the Secretary General or the super admin enters the Chair and Vice Chair." : "Only the Chair and Vice Chair decide the access of the team.");
    if (!input.role) { if (old) setSeat(input.assembly, { userId: input.userId, role: null }); }
    else {
      if (!u || u.active === false) throw fail("NOT_FOUND", "This account was not found.");
      const lead = LEADS.includes(input.role);
      if (lead && teamOf(input.assembly).some((s) => s.role === input.role && s.userId !== input.userId)) throw fail("BAD_REQUEST", `There is already a ${PLENARY_ROLES[input.role]}. Remove that person first.`);
      if (!old && teamOf(input.assembly).length >= MAX_TEAM) throw fail("BAD_REQUEST", `A plenary team has ${MAX_TEAM} people at most.`);
      setSeat(input.assembly, { userId: input.userId, role: input.role, level: lead ? "edit" : input.level });
      if (!old) sendNotice({ name: nameOf(ctx.me) }, { title: `${factsOf(input.assembly).assembly}: you are on the plenary team`.slice(0, 200), body: `${PLENARY_ROLES[input.role]}. Open Plenary Presentation in your menu.`, userIds: [input.userId], email: false });
    }
    void logAuditForUser(ctx.me, "plenary_team.changed", { category: "governance", entityType: "plenary_team", before: old && { ...old }, after: { assembly: input.assembly, userId: input.userId, role: input.role, level: input.level } });
  }),
});
