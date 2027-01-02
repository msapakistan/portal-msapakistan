/** The plenary presentation: made from what the portal knows of the assembly, changed and downloaded by the plenary team. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { BOOKS, proposalName } from "@shared/bylaws";
import { termKey } from "@shared/councilPosts";
import { nextTerm } from "@shared/councilToolkit";
import { ITEM_PRESETS } from "@shared/elections";
import { OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { slideList } from "@shared/toolkitWords";
import { officialModuleProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as ccc from "./config/cccEngine";
import { plenarySlides, type PlenaryFacts } from "./data/plenarySlides";
import { nameOf, today } from "./registryRouter";
import { listChanges, whoProposed } from "./services/bylawsService";
import { currentTerm } from "./services/councilVacancyService";
import { contests, electionsOf } from "./services/electionService";
import * as accounts from "./services/memberAccountService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import { plenaryEntry, savedPlenary, savePlenary } from "./services/plenarySlidesService";
import { listPictures } from "./services/slidePictureService";
import { deckOf, MIME } from "./services/toolkitService";

/** The order in which reports are given, with words that name the post in the record of past officials. */
const POSTS: Array<[OfficialPosition, RegExp]> = [
  ["president", /^(national )?president\b/i], ["vpi", /internal/i], ["vpe", /external/i], ["vpm", /members|secretary general/i], ["vpf", /financ/i], ["vpa", /activit/i], ["vpcb", /capacity/i], ["vpprc", /public relation|communication/i],
  ["nora", /SCORA|\bNORA\b/i], ["norp", /SCORP|\bNORP\b/i], ["nore", /SCORE|\bNORE\b/i], ["neo", /SCOPE|\bNEO\b/i], ["npo", /SCOPH|\bNPO\b/i], ["nome", /SCOME|\bNOME\b/i], ["nowa", /SCOWA|\bNOWA\b/i],
];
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
const read = officialModuleProcedure("plenary"), at = z.object({ assembly: z.number().int().min(0) });
const withSlides = at.extend({ slides: slideList });
const fileOf = async (id: number, slides: z.infer<typeof slideList>) => { const f = factsOf(id); return { name: `Plenary slides, ${f.short}.pptx`, mime: MIME.pptx, data: (await deckOf(`Plenary slides, ${f.assembly}`, slides, f.assembly)).toString("base64") }; };
const portal = (id: number) => slideList.parse(plenarySlides(factsOf(id)));

export const plenarySlidesRouter = router({
  list: read.query(() => {
    const all = ccc.listSessions().map((s) => ({ id: s.id, title: s.title, on: isDay(s.scheduledFor) ? s.scheduledFor.slice(0, 10) : null, over: s.status === "concluded" })), now = ccc.currentSession();
    const rows = all.length ? all : [{ id: 0, title: factsOf(0).assembly, on: null, over: false }];
    return { chosen: now?.id ?? rows[0].id, assemblies: rows.map((r) => ({ ...r, changed: plenaryEntry(r.id) })) };
  }),
  words: read.input(at).query(async ({ input }) => { const made = portal(input.assembly); return { slides: (await savedPlenary(input.assembly)) ?? made, portal: made, title: factsOf(input.assembly).assembly, pictures: listPictures().map((p) => p.name) }; }),
  file: read.input(at).query(async ({ input }) => fileOf(input.assembly, (await savedPlenary(input.assembly)) ?? portal(input.assembly))),
  preview: read.input(withSlides).mutation(({ input }) => fileOf(input.assembly, input.slides)),
  /** Null goes back to the slides that the portal makes. */
  save: read.input(at.extend({ slides: slideList.nullable() })).mutation(async ({ ctx, input }) => {
    const f = factsOf(input.assembly), me = accounts.findUserById(ctx.user!.id)!;
    await savePlenary(input.assembly, input.slides, nameOf(me), today());
    void logAuditForUser(me, input.slides ? "plenary_slides.edited" : "plenary_slides.reset", { category: "governance", entityType: "plenary_slides", after: { assembly: f.assembly } });
  }),
});
