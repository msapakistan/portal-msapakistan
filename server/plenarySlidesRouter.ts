/** The plenary presentation: made from what the portal knows of the assembly, changed and downloaded by the plenary team. */
import { createHash, randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { BOOKS, proposalName } from "@shared/bylaws";
import { termKey } from "@shared/councilPosts";
import { nextTerm } from "@shared/councilToolkit";
import { ITEM_PRESETS } from "@shared/elections";
import { OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { LEADS, MAX_TEAM, PLENARY_ROLES, seatInput, type PlenaryLevel } from "@shared/plenaryTeam";
import { MAJORITIES, OUTCOME_LABEL, type MajorityType } from "@shared/ccc/voteRules";
import { brandInput, deckSlides, deletedSlides, MAX_DECK, slideKey, type DeckSlide, type DeckWork } from "@shared/plenaryDeck";
import { pictureType } from "@shared/slideDesign";
import { inOffice } from "@shared/registry";
import { slideWords } from "@shared/toolkitWords";
import { protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { officialAccess } from "./config/modulePermissionService";
import * as ccc from "./config/cccEngine";
import { isPoint, PLENARY_POINTS, plenarySlides, type LooseVote, type PlenaryFacts } from "./data/plenarySlides";
import { nameOf, today } from "./registryRouter";
import { listChanges, whoProposed } from "./services/bylawsService";
import { currentTerm } from "./services/councilVacancyService";
import { contests, electedIn, electionsOf, lastRound, resultOf, type VoteItem } from "./services/electionService";
import * as accounts from "./services/memberAccountService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import { sendNotice } from "./services/memberNoticeService";
import { pictureSize } from "./services/deckFile";
import { adoptDraft, brandOf, inTurn, plenaryEntry, plenaryWork, saveBrand, savePlenaryWork, setSeat, slideBrand, teamOf } from "./services/plenarySlidesService";
import { listPictures } from "./services/slidePictureService";
import { deckOf, MIME, showOf } from "./services/toolkitService";

/** The order in which reports are given, with words that name the post in the record of past officials. */
const POSTS: Array<[OfficialPosition, RegExp]> = [
  ["president", /^(national )?president\b/i], ["vpi", /internal/i], ["vpe", /external/i], ["vpm", /members|secretary general/i], ["vpf", /financ/i], ["vpa", /activit/i], ["vpcb", /capacity/i], ["vpprc", /public relation|communication/i],
  ["nora", /SCORA|\bNORA\b/i], ["norp", /SCORP|\bNORP\b/i], ["nore", /SCORE|\bNORE\b/i], ["neo", /SCOPE|\bNEO\b/i], ["npo", /SCOPH|\bNPO\b/i], ["nome", /SCOME|\bNOME\b/i], ["nowa", /SCOWA|\bNOWA\b/i],
];
const ROLE_ORDER = Object.keys(PLENARY_ROLES);
const isDay = (d: string) => /^20\d\d-\d\d-\d\d/.test(d);

const POINT_OF_VOTE: Array<[RegExp, string]> = [[/chairperson/i, "chair"], [/returning/i, "returning"], [/credential|\bCCC\b/i, "ccc"], [/host/i, "host"]];
const candidateLine = (c: { name: string; council: string }) => `${c.name}${c.council ? ` (${c.council})` : ""}`.slice(0, 130);
const announced = (i: VoteItem) => { const round = lastRound(i); return round?.announced ? round : null; };
/** Votes appear on the slides only after the Election Commission announced them. */
function resultCards(i: VoteItem): { lead: string; cards: Array<[string, string]> } | undefined {
  const round = announced(i);
  if (!round || i.kind !== "people") return undefined;
  const r = resultOf(i, round), elected = electedIn(i), name = (id: number) => { const c = i.candidates.find((x) => x.id === id); return `${c ? candidateLine(c) : "Candidate"}${elected.includes(id) ? ": elected" : ""}`; }, single = r.rows.length === 1;
  return {
    lead: single ? i.title : `${i.title}: ${r.against} for none of them, ${r.abstained} abstained`,
    cards: [...elected.filter((id) => !r.rows.some((x) => x.id === id)).map((id): [string, string] => [name(id), "earlier ballot"]), ...r.rows.map((x): [string, string] => [name(x.id), single ? `${x.votes} / ${r.against} / ${r.abstained}` : String(x.votes)])],
  };
}

/** 0 stands for the next NGA, before its assembly is set up. */
function factsOf(id: number): PlenaryFacts {
  const s = id ? ccc.listSessions().find((x) => x.id === id) : null;
  if (id && !s) throw new TRPCError({ code: "NOT_FOUND", message: "This assembly was removed. Reload the page." });
  const sga = s?.kind === "sga", term = termKey(currentTerm()), year = s && isDay(s.scheduledFor) ? s.scheduledFor.slice(0, 4) : String(Number(term.slice(0, 4)) + 1);
  const working = accounts.nationalOfficialAccounts().map((a) => ({ name: a.name, position: accounts.findUserById(a.id)?.officialPosition })), record = listNationalOfficials().filter((o) => termKey(o.term) === term && !o.until);
  const holder = (p: OfficialPosition, r: RegExp) => working.find((a) => a.position === p)?.name || record.find((o) => o.group === (p === "president" || p.startsWith("vp") ? "Executive Board" : "Team of Officials") && r.test(o.position))?.name || "[Name]";
  const supco = working.filter((a) => a.position === "supco" && a.name).map((a) => a.name), open = listChanges().filter((c) => c.state === "proposed" && (!id || !s || !isDay(s.scheduledFor) || c.meetingOn === s.scheduledFor.slice(0, 10) || c.meeting === s.title));
  const items = (id ? electionsOf(id) : []).flatMap((e) => e.items.map((i) => ({ e, i }))), seen = new Map<string, number>();
  const people = items.filter(({ i }) => i.kind === "people" && i.position).map(({ e, i }) => {
    const n = (seen.get(i.position) ?? 0) + 1;
    seen.set(i.position, n);
    return { id: n > 1 ? `${i.position}-${n}` : i.position, post: i.title, candidates: i.candidates.filter((c) => contests(e, i, c)).map(candidateLine), results: resultCards(i) };
  });
  const loose: LooseVote[] = [
    ...(id ? ccc.listMotions(id) : []).filter((m) => !m.slide).reverse().map((m) => ({ key: `motion:${m.id}`, text: [m.title, m.text].filter(Boolean).join("\n\n").slice(0, 1500), point: null, item: m.agendaItem })),
    // Announced votes outside the elections of officials, such as the Chairperson or the host of the next NGA.
    ...items.filter(({ i }) => !(i.kind === "people" && i.position) && announced(i)).map(({ i }) => ({ key: `ballot:${i.id}`, text: [i.title, i.text].filter(Boolean).join("\n\n").slice(0, 1500), point: POINT_OF_VOTE.find(([w]) => w.test(i.title))?.[1] ?? "results", ...(i.kind === "people" && { people: { title: "Elections", ...resultCards(i)! } }) })),
  ];
  const assembly = s?.title || `National General Assembly ${year}`;
  return {
    assembly: assembly.replace(/^MSA-Pakistan\s+/i, ""), short: `${sga ? "SGA" : "NGA"} ${year}`, year, venue: s?.venue ?? "", term, nextTerm: nextTerm(term),
    agenda: id ? ccc.listAgenda(id) : [], loose,
    reports: POSTS.map(([p, r]) => ({ id: p, post: OFFICIAL_POSITION_LABELS[p], name: holder(p, r) })),
    supco: supco.length ? supco : record.filter((o) => o.group === "Supervising Council").map((o) => o.name),
    suspensions: open.filter((c) => c.kind === "suspend").map((c) => ({ id: `proposal-${c.id}`, by: whoProposed(c), text: `${proposalName(c)}: to suspend ${BOOKS[c.book]} ${c.no}${c.until ? `, until ${c.until}` : ""}.\n\n${c.reason}`.slice(0, 1500) })),
    changes: open.filter((c) => !["suspend", "wording"].includes(c.kind)).map((c) => ({ id: `proposal-${c.id}`, ref: proposalName(c), what: `${BOOKS[c.book]} ${c.no}`, by: whoProposed(c) })),
    votes: people.length ? people : ITEM_PRESETS.filter((p) => p.item.kind === "people" && p.item.position && p.item.section !== "Plenary team").map((p) => ({ id: p.item.position, post: p.item.title, candidates: [] })),
  };
}
/** Puts the standard plenary agenda into the assembly, around the items that are already there. */
export function withStandardAgenda(id: number): void {
  const facts = factsOf(id);
  ccc.useStandardAgenda(id, PLENARY_POINTS.map((p) => ({ code: p.code, title: p.what(facts).split("\n")[0].slice(0, 300), is: (i) => isPoint(p, facts, i) })));
}
const at = z.object({ assembly: z.number().int().min(0) });

/** The vote on the motion of a slide, by link or counted in the hall. */
function voteOf(motions: ccc.PlenaryMotion[], key: string) {
  const m = motions.find((x) => (x.slide ? x.slide === key : key === `motion:${x.id}`));
  if (!m) return null;
  const t = ccc.tallyMotion(m.id), open = m.status === "open";
  return { id: m.id, open, majority: m.majorityType, voted: open ? t.ballots.length : t.present, councils: open ? t.ballots.map((b) => b.lcName) : [], rights: t.totalRights, votes: [t.votesFor, t.votesAgainst, t.abstentions] as const, outcome: OUTCOME_LABEL[t.check.outcome], summary: t.check.summary };
}
type Vote = NonNullable<ReturnType<typeof voteOf>>;
/** Counts only show once the vote is closed, so that they don't sway the councils that still have to vote. */
function withVote(s: DeckSlide, v: Vote): DeckSlide {
  const put: Array<[RegExp, string, string]> = [[/^result$/i, "Result", v.open ? `Voting is open. ${v.voted} of ${v.rights} councils have voted.` : v.outcome], ...VOTE_BOXES.map(([w, name], i): [RegExp, string, string] => [w, name, v.open ? "" : String(v.votes[i])])];
  const cards = [...(s.cards ?? [])];
  for (const [w, name, text] of put) { const i = cards.findIndex(([t]) => w.test(t)); if (i < 0) cards.push([name, text]); else cards[i] = [cards[i][0], text]; }
  return { ...s, cards };
}
const VOTE_BOXES: Array<[RegExp, string]> = [[/favou?r/i, "In favour"], [/against/i, "Against"], [/abst/i, "Abstention"]];
type Part = { s: DeckSlide; vote: Vote | null };
/** An announced result stays right on a slide whose words the team changed. */
function withResult(s: DeckSlide, portal: DeckSlide | undefined): DeckSlide {
  if (!portal || s.layout !== "results" || !s.cards) return s;
  const bare = (t: string) => t.replace(/: elected$/, "");
  return { ...s, cards: s.cards.map(([t, x]): [string, string] => { const live = portal.cards?.find(([p]) => bare(p) === bare(t)); return live?.[1] ? [live[0], live[1]] : [t, x]; }) };
}
type Deck = { facts: PlenaryFacts; portal: DeckSlide[]; slides: Part[]; version: string };
const fresh = new Map<number, { until: number; deck: Promise<Deck> }>();
/** The presentation as it stands now: what the portal knows, the team's work on top, and the votes. */
function deckNow(id: number): Promise<Deck> {
  const known = fresh.get(id);
  if (known && known.until > Date.now()) return known.deck;
  const deck = (async () => {
    const facts = factsOf(id), portal = plenarySlides(facts), made = new Map(portal.map((s) => [s.key, s])), work = await plenaryWork(id), motions = id ? ccc.listMotions(id) : [], items = new Map(facts.agenda.map((i) => [i.point && facts.agenda.some((x) => x.point) ? i.point : `item-${i.id}`, i.title]));
    const slides = deckSlides(portal, work).map((s): Part => {
      const vote = s.layout === "motion" ? voteOf(motions, s.key) : null, title = work.edits[s.key] && s.key.endsWith(":point") ? items.get(s.key.slice(0, -6)) : undefined;
      const live = title && s.lead ? { ...s, lead: [title, ...s.lead.split("\n\n").slice(1)].join("\n\n") } : s;
      return { s: vote ? withVote(live, vote) : work.edits[s.key] ? withResult(live, made.get(s.key)) : live, vote };
    });
    const version = createHash("sha1").update(JSON.stringify([slides, brandOf(id), facts.assembly, listPictures().map((p) => p.id), work.revs, work.removed])).digest("hex").slice(0, 12);
    return { facts, portal, slides, version };
  })();
  fresh.set(id, { until: Date.now() + 1000, deck });
  return deck;
}
const changed = (id: number) => void fresh.delete(id);
const plain = ({ s: { key: _, ...s } }: Part) => s;
const filed = async (id: number) => { const d = await deckNow(id), f = d.facts; return { name: `Plenary slides, ${f.short}.pptx`, mime: MIME.pptx, data: (await deckOf(`Plenary slides, ${f.assembly}`, d.slides.map(plain), f.assembly, undefined, await slideBrand(id))).toString("base64") }; };
/** The pictures of the presentation last drawn, by name and content, so that screens fetch each only once. */
const drawnPictures = new Map<number, Map<string, string>>();
async function draw(id: number, d: Deck) {
  const { scenes, files } = await showOf(d.slides.map(plain), d.facts.assembly, await slideBrand(id)), names = new Map<string, string>(), pictures = new Map<string, string>();
  files.forEach((data, name) => { const as = `${createHash("sha1").update(data).digest("hex").slice(0, 10)}-${name}`; names.set(name, as); pictures.set(as, `data:image/${name.endsWith("png") ? "png" : "jpeg"};base64,${data.toString("base64")}`); });
  drawnPictures.set(id, pictures);
  return { pictures: Array.from(pictures.keys()), scenes: scenes.map((s) => ({ ...s, back: names.get(s.back)!, items: s.items.map((i) => (i.kind === "picture" ? { ...i, file: names.get(i.file)! } : i)) })) };
}

/** Who has the editor open, and at which slide. */
const here = new Map<string, { assembly: number; userId: number; name: string; slide: string; until: number }>();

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
  if (open && open.status !== "concluded") await inTurn(async () => { if (await adoptDraft(open.id)) changed(open.id); });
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
const majority = z.enum(MAJORITIES.map((m) => m.value) as [MajorityType, ...MajorityType[]]), count = z.number().int().min(0).max(1000);
const itemOf = (f: PlenaryFacts, key: string) => { const code = key.slice(0, -6), coded = f.agenda.some((i) => i.point); return f.agenda.find((i) => `item-${i.id}` === code || (coded && i.point === code)); };
const logged = new Map<string, number>();
/** Applies one change to the team's work. Typing saves often, so the audit log gets one line per person in ten minutes. */
const change = (me: User, id: number, what: string, work: (w: DeckWork, d: Deck) => DeckWork) => inTurn(async () => {
  changed(id);
  const old = await plenaryWork(id), next = work(old, await deckNow(id)), line = `${id}:${me.id}:${what}`;
  if (next !== old) await savePlenaryWork(id, next, nameOf(me), today());
  changed(id);
  if ((logged.get(line) ?? 0) < Date.now() - 600_000) { logged.set(line, Date.now()); void logAuditForUser(me, `plenary_slides.${what}`, { category: "governance", entityType: "plenary_slides", after: { assembly: id } }); }
});
async function motionWords(id: number, key: string) {
  const s = (await deckNow(id)).slides.find((x) => x.s.key === key)?.s;
  if (!s || s.layout !== "motion") throw fail("NOT_FOUND", "This motion is no longer on the slides.");
  return { sessionId: id, slide: key, title: s.title, text: (s.lead ?? "").replace(/\*\*/g, "") };
}
const voted = (me: User, id: number, what: string, work: () => Promise<void>, detail: Record<string, unknown> = {}) => inTurn(async () => {
  if (!id) throw fail("BAD_REQUEST", "Set up and start the assembly first. Votes belong to it.");
  changed(id);
  try { await work(); } catch (e) { throw e instanceof ccc.CccError ? fail(e.code, e.message) : e; }
  changed(id);
  void logAuditForUser(me, `plenary_vote.${what}`, { category: "governance", entityType: "motion", after: { assembly: id, ...detail } });
});
const label = (u: User | undefined) => u?.localCouncil ?? u?.institution ?? "";

export const plenarySlidesRouter = router({
  /** Whether the page belongs in this person's menu. */
  mine: signedIn.query(async ({ ctx }) => (await assemblies()).rows.some((a) => plenaryAccess(ctx.me, a.id).level !== "none")),
  list: signedIn.query(async ({ ctx }) => {
    const { chosen, rows } = await assemblies(), mine = rows.flatMap((r) => { const may = plenaryAccess(ctx.me, r.id); return may.level === "none" ? [] : [{ ...r, ...may, changed: plenaryEntry(r.id), led: teamOf(r.id).some((s) => LEADS.includes(s.role)) }]; });
    return { chosen: mine.some((r) => r.id === chosen) ? chosen : mine[0]?.id ?? 0, assemblies: mine };
  }),
  /** Asked every few seconds while the slides are on a screen. `slide` is the one that someone works on. */
  pulse: on("view").input(z.object({ slide: slideKey.optional() })).query(async ({ ctx, input }) => {
    const time = Date.now(), mine = `${input.assembly}:${ctx.me.id}`;
    here.forEach((h, k) => { if (h.until < time) here.delete(k); });
    if (input.slide) here.set(mine, { assembly: input.assembly, userId: ctx.me.id, name: nameOf(ctx.me), slide: input.slide, until: time + 15_000 });
    return { version: (await deckNow(input.assembly)).version, others: Array.from(here.values()).filter((h) => h.assembly === input.assembly && h.userId !== ctx.me.id).map(({ name, slide }) => ({ name, slide })) };
  }),
  show: on("view").query(async ({ ctx, input }) => {
    const id = input.assembly, d = await deckNow(id), { scenes, pictures } = await draw(id, d), work = await plenaryWork(id), session = id ? ccc.getSession(id) : null, edit = ctx.may.level === "edit", brand = brandOf(id), call = session && session.status !== "concluded" ? ccc.rollCall(id) : null;
    return {
      version: d.version, assembly: d.facts.assembly, pictures, scenes,
      /** For those who may change them: the words behind each slide. */
      edit: edit ? {
        slides: d.slides.map(({ s, vote }) => ({ ...s, rev: work.revs[s.key] ?? 0, changed: Boolean(work.edits[s.key]) && !work.own.includes(s.key), own: work.own.includes(s.key), vote })),
        deleted: deletedSlides(d.portal, work).map(({ key, title, lead }) => ({ key, title, lead: lead?.split("\n")[0] ?? "" })),
        pictures: listPictures().map((p) => p.name), brand: brand && { main: brand.main, second: brand.second, logo: brand.logo, back: brand.back },
        voting: { status: session?.status ?? null, links: call?.total ?? 0, present: call?.present ?? 0, councils: call?.councils.map((c) => c.lcName) ?? [] },
      } : null,
    };
  }),
  picture: on("view").input(z.object({ name: z.string().max(120) })).query(async ({ input }) => {
    const find = () => drawnPictures.get(input.assembly)?.get(input.name);
    if (!find()) await draw(input.assembly, await deckNow(input.assembly));
    const found = find();
    if (!found) throw fail("NOT_FOUND", "This picture is no longer on the slides.");
    return found;
  }),
  file: on("view").query(({ input }) => filed(input.assembly)),

  // ---- Changing the slides. Every change is saved at once, one after the other.
  /** Saves the words of a slide; null takes the portal's words again. */
  edit: on("edit").input(z.object({ key: slideKey, rev: z.number().int().min(0), slide: slideWords.nullable() })).mutation(({ ctx, input }) => change(ctx.me, input.assembly, "slide_edited", (w, d) => {
    const now = d.slides.find((x) => x.s.key === input.key);
    if (!now) throw fail("CONFLICT", "Someone deleted this slide.");
    if ((w.revs[input.key] ?? 0) !== input.rev) throw fail("CONFLICT", "Someone else just changed this slide. You now see their version.");
    const { [input.key]: _, ...others } = w.edits, title = input.slide?.lead?.split("\n\n")[0].trim(), item = input.key.endsWith(":point") ? itemOf(d.facts, input.key) : undefined;
    if (!input.slide && w.own.includes(input.key)) throw fail("BAD_REQUEST", "This slide is the team's own.");
    // The words of an agenda point are those of the assembly's agenda.
    if (item && title && title !== now.s.lead?.split("\n\n")[0].trim()) ccc.renameAgendaItem(item.id, title);
    return { ...w, edits: input.slide ? { ...others, [input.key]: input.slide } : others, revs: { ...w.revs, [input.key]: input.rev + 1 } };
  })),
  add: on("edit").input(z.object({ after: slideKey.nullable(), slide: slideWords })).mutation(async ({ ctx, input }) => {
    const key = `own:${randomUUID().slice(0, 13)}`;
    await change(ctx.me, input.assembly, "slide_added", (w, d) => {
      if (d.slides.length >= MAX_DECK || w.own.length >= 2 * MAX_DECK) throw fail("BAD_REQUEST", `The presentation can have ${MAX_DECK} slides at most.`);
      return { ...w, own: [...w.own, key], edits: { ...w.edits, [key]: input.slide }, moves: [...w.moves, [key, input.after]] };
    });
    return { key };
  }),
  remove: on("edit").input(z.object({ keys: z.array(slideKey).min(1).max(MAX_DECK) })).mutation(({ ctx, input }) => change(ctx.me, input.assembly, "slides_deleted", (w, d) => {
    const gone = new Set(input.keys);
    if (d.slides.every(({ s }) => gone.has(s.key))) throw fail("BAD_REQUEST", "Keep at least one slide.");
    return { ...w, removed: Array.from(new Set([...w.removed, ...input.keys])) };
  })),
  restore: on("edit").input(z.object({ keys: z.array(slideKey).min(1).max(MAX_DECK) })).mutation(({ ctx, input }) => change(ctx.me, input.assembly, "slides_restored", (w) => ({ ...w, removed: w.removed.filter((k) => !input.keys.includes(k)) }))),
  move: on("edit").input(z.object({ keys: z.array(slideKey).min(1).max(MAX_DECK), after: slideKey.nullable() })).mutation(({ ctx, input }) => change(ctx.me, input.assembly, "slides_moved", (w) => {
    if (input.after && input.keys.includes(input.after)) return w;
    const moves = [...w.moves, ...input.keys.map((k, i): [string, string | null] => [k, i ? input.keys[i - 1] : input.after])];
    return { ...w, moves: moves.length > 3000 ? Array.from(new Map([...moves].reverse().map((m): [string, typeof m] => [m[0], m]).reverse()).values()) : moves };
  })),
  reset: on("edit").mutation(({ ctx, input }) => inTurn(async () => { await savePlenaryWork(input.assembly, null, nameOf(ctx.me), today()); changed(input.assembly); void logAuditForUser(ctx.me, "plenary_slides.reset", { category: "governance", entityType: "plenary_slides", after: { assembly: input.assembly } }); })),
  /** A new point goes into the agenda of the assembly, and its slide comes in by itself. */
  agendaPoint: on("edit").input(z.object({ after: slideKey.nullable(), title: z.string().trim().min(3).max(300) })).mutation(({ ctx, input }) => inTurn(async () => {
    const id = input.assembly;
    if (!id) throw fail("BAD_REQUEST", "Set up the assembly first. Its agenda belongs to it.");
    const slides = (await deckNow(id)).slides.map((x) => x.s);
    withStandardAgenda(id);
    const now = factsOf(id), end = input.after === null ? 0 : slides.findIndex((s) => s.key === input.after) + 1, before = slides.slice(0, end).reverse().find((s) => s.key.endsWith(":point") && itemOf(now, s.key)), closing = ccc.listAgenda(id).at(-2)?.id ?? null;
    const item = ccc.addAgendaItem({ sessionId: id, title: input.title });
    // Behind the last point there is only the end of the presentation, so a new one goes before the closing.
    const anchor = before ? itemOf(now, before.key)!.id : ccc.listAgenda(id)[0].id;
    ccc.placeAgendaItem(item.id, anchor === ccc.listAgenda(id).at(-2)?.id ? closing : anchor);
    changed(id);
    void logAuditForUser(ctx.me, "plenary_slides.agenda_point", { category: "governance", entityType: "nga_agenda_item", after: { assembly: id, title: input.title } });
    return { key: `item-${item.id}:point` };
  })),

  // ---- The votes on motions: one record for the slides, CCC Review, the Plenary Console and the minutes.
  voteOpen: on("edit").input(z.object({ key: slideKey, majority })).mutation(({ ctx, input }) => voted(ctx.me, input.assembly, "opened", async () => {
    if (!ccc.votingRights(input.assembly)) throw fail("BAD_REQUEST", "No council has a voting link yet. Make them in CCC Review, or count the votes in the hall.");
    ccc.openMotion({ ...(await motionWords(input.assembly, input.key)), majorityType: input.majority });
  })),
  /** Enters the vote that a council calls out in the hall. */
  voteEnter: on("edit").input(z.object({ id: z.number().int(), council: z.string().max(200), vote: z.enum(["for", "against", "abstain"]) })).mutation(({ ctx, input }) => voted(ctx.me, input.assembly, "entered", async () => {
    if (!ccc.listMotions(input.assembly).some((m) => m.id === input.id)) throw fail("NOT_FOUND", "This vote belongs to another assembly.");
    ccc.enterBallot(input.id, input.council, input.vote);
  }, { motion: input.id, council: input.council })),
  voteClose: on("edit").input(z.object({ id: z.number().int() })).mutation(({ ctx, input }) => voted(ctx.me, input.assembly, "closed", async () => {
    if (!ccc.listMotions(input.assembly).some((m) => m.id === input.id)) throw fail("NOT_FOUND", "This vote belongs to another assembly.");
    ccc.closeMotion(input.id, ctx.me.id);
  })),
  voteCount: on("edit").input(z.object({ key: slideKey, majority, votesFor: count, votesAgainst: count, abstentions: count, present: count, totalRights: count })).mutation(({ ctx, input: { assembly, key, majority: majorityType, ...counted } }) => voted(ctx.me, assembly, "counted", async () => {
    ccc.recordCount({ ...(await motionWords(assembly, key)), majorityType, counted }, ctx.me.id);
  })),
  /** All motions of the assembly with their votes, for the Plenary Console. */
  motions: on("view").query(({ input }) => (input.assembly ? ccc.listMotions(input.assembly) : []).map((m) => { const t = ccc.tallyMotion(m.id), open = m.status === "open"; return { id: m.id, title: m.title, text: m.text, open, at: m.closedAt ?? m.openedAt, majority: m.majorityType, byHand: Boolean(m.counted), voted: t.present, rights: t.totalRights, votes: open ? null : [t.votesFor, t.votesAgainst, t.abstentions], outcome: open ? null : OUTCOME_LABEL[t.check.outcome], summary: open ? "" : t.check.summary }; })),

  // ---- The logo and colours of the assembly
  brand: on("edit").input(z.object({ brand: brandInput.nullable() })).mutation(({ ctx, input: { assembly, brand } }) => inTurn(async () => {
    for (const data of [brand?.logo, brand?.back]) {
      if (!data) continue;
      const type = pictureType(data);
      try { if (!type) throw new Error(); const [w, h] = pictureSize({ data: Buffer.from(data, "base64"), type }); if (!w || !h) throw new Error(); } catch { throw fail("BAD_REQUEST", "Choose a PNG or JPG picture."); }
    }
    await saveBrand(assembly, brand);
    changed(assembly);
    void logAuditForUser(ctx.me, "plenary_slides.branding", { category: "governance", entityType: "plenary_slides", after: { assembly, main: brand?.main, second: brand?.second } });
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
