/** Elections: voters apply, councils choose them, the election commission opens the ballots, and results are announced. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { canStartEdit } from "@shared/councilAccess";
import { isNationalOfficial } from "@shared/councilProfile";
import { ABSTAIN, ballotOf, candidatureInput, cccReportInput, ELECTION_TEMPLATES, electionInput, MAX_CANDIDATE_FILES, MAX_PROXIES, NONE, REPORT_KIND, startingReport, TEMPLATE_IDS, voteItemInput } from "@shared/elections";
import { pakistanDay } from "@shared/letterTerms";
import { NATIONAL_GROUPS, type NationalGroup } from "@shared/nationalOfficials";
import { hasFullAccess, OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { protectedProcedure, router } from "./_core/trpc";
import * as ccc from "./config/cccEngine";
import { logAuditForUser } from "./config/auditService";
import { officialAccess } from "./config/modulePermissionService";
import { renderCccReport, type ReportTable } from "./services/cccReportPdf";
import * as store from "./services/electionService";
import { councilFor, councilName, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";
import { addNationalOfficials, hasNationalOfficial } from "./services/nationalOfficialService";
import { openAssembly, possibleDelegates } from "./services/ngaDelegationService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
type Election = store.Election;
type Item = store.VoteItem;

const stop = (message: string, code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" = "BAD_REQUEST") => new TRPCError({ code, message });
const id = z.number().int().positive();
const at = z.object({ electionId: id });
const atItem = at.extend({ itemId: id });
const atCandidate = atItem.extend({ candidateId: id });
const today = () => pakistanDay(new Date());
const now = () => new Date().toISOString();
const nameOf = (u: { name?: string | null } | undefined) => u?.name?.trim() || "Unnamed member";
const log = (u: User, action: string, e: Election, more: object = {}) =>
  void logAuditForUser(u, `election.${action}`, { category: "governance", entityType: "election", entityId: e.id, after: { title: e.title, ...more } });
const tell = (title: string, body: string, userIds: number[]) => { if (userIds.length) sendNotice({ name: "Election Commission" }, { title, body, userIds, email: false }); };

/** The election commission: national officials with Edit access to Elections, as long as they don't stand themselves. */
const isOffice = (u: User) => hasFullAccess(u) || (isNationalOfficial(u) && officialAccess(u, "elections").level === "edit");
const councilOf = (u: User) => councilFor(u.localCouncil ?? u.institution);
const headed = (u: User) => (canStartEdit(u) ? councilFor(u.localCouncil) : null);

const member = protectedProcedure.use(({ ctx, next }) => next({ ctx: { ...ctx, me: accounts.findUserById(ctx.user!.id) ?? (ctx.user as User) } }));
const get = (electionId: number, me: User): Election => {
  const e = store.find(electionId);
  if (!e || (e.stage === "draft" && !isOffice(me))) throw stop("This election is not here any more. Reload the page.", "NOT_FOUND");
  return e;
};
const itemOf = (e: Election, itemId: number): Item => {
  const item = e.items.find((i) => i.id === itemId);
  if (!item) throw stop("This vote is not here any more. Reload the page.", "NOT_FOUND");
  return item;
};
const candidateOf = (item: Item, candidateId: number) => {
  const c = item.candidates.find((x) => x.id === candidateId);
  if (!c) throw stop("This candidate is not here any more. Reload the page.", "NOT_FOUND");
  return c;
};
/** Steps of the commission. A candidate can't take them, whatever their position. */
const office = member.input(at).use(async ({ ctx, next, getRawInput }) => {
  const e = get((await getRawInput() as { electionId: number }).electionId, ctx.me);
  if (!isOffice(ctx.me)) throw stop("Only the election commission can do this.", "FORBIDDEN");
  if (store.standsIn(e, ctx.me.id)) throw stop("You stand in this election, so someone else has to run it (bylaws, Annex 3.1).", "FORBIDDEN");
  return next({ ctx: { ...ctx, e } });
});
/** The CCC: its members named in the report, and the commission. A candidate never decides on candidatures. */
const isCcc = (e: Election, u: User) => (isOffice(u) || store.inCommittee(e, u.id)) && !store.standsIn(e, u.id);
const credentials = member.input(at).use(async ({ ctx, next, getRawInput }) => {
  const e = get((await getRawInput() as { electionId: number }).electionId, ctx.me);
  if (!isCcc(e, ctx.me)) throw stop("Only the Constitution Credential Committee can do this, and nobody who stands in this election.", "FORBIDDEN");
  return next({ ctx: { ...ctx, e } });
});
const notFinished = (e: Election) => { if (e.stage === "finished") throw stop("This election is finished."); };
const unopened = (e: Election) => { if (e.items.some(store.openRound)) throw stop("Close the open ballot first."); };

const person = (userId: number) => { const u = accounts.findUserById(userId); return { id: userId, name: nameOf(u), membershipId: u?.membershipId ?? null, position: u?.role === "official" && u.officialPosition ? OFFICIAL_POSITION_LABELS[u.officialPosition] : null }; };
const unitName = (unit: string) => { if (unit.startsWith("u")) return nameOf(accounts.findUserById(Number(unit.slice(1)))); const c = councilFor(unit.slice(1)); return c ? councilName(c) : unit.slice(1); };

const registerView = (e: Election, council: NonNullable<ReturnType<typeof councilFor>>) => {
  const rights = store.rightsOf(e, council), voters = store.votersOf(e, council), head = store.headOf(council);
  return {
    council: councilName(council), institute: council.institute, ...rights, head: head && person(head.id), voters: voters.userIds, plenaryUserId: voters.plenaryUserId, proxyTo: voters.proxyTo, chosen: voters.chosen,
    people: store.choices(e, council).map((u) => ({ ...person(u.id), applied: e.applications.some((a) => a.userId === u.id && a.council === council.institute), declined: e.applications.find((a) => a.userId === u.id)?.declined ?? null }))
      // Board members of the council come first (8.7.5).
      .sort((a, b) => Number(b.id === head?.id) - Number(a.id === head?.id) || Number(Boolean(b.position)) - Number(Boolean(a.position)) || a.name.localeCompare(b.name)),
  };
};

const itemView = (e: Election, item: Item, me: User, runs: boolean) => {
  const ccc = isCcc(e, me);
  return {
    ...item,
    seatsLeft: item.seats - store.electedIn(item).length,
    checked: store.needsReport(e, item),
    candidates: item.candidates.map((c) => ({ ...c, ...(ccc ? {} : store.publicState(e, item, c)), contests: store.contests(e, item, c) })).filter((c) => runs || ccc || c.state === "valid" || c.userId === me.id).map((c) => ({
      ...c, files: ccc || c.userId === me.id ? c.files : [], council: councilFor(c.council) ? councilName(councilFor(c.council)!) : c.council, mine: c.userId === me.id,
    })),
    rounds: item.rounds.filter((r) => runs || !r.closedAt || r.announced || r.voided).map((r) => {
      const seen = Boolean(r.closedAt && !r.voided && (r.announced || runs));
      return {
        n: r.n, openedAt: r.openedAt, closedAt: r.closedAt, candidates: r.candidates, voided: r.voided, announced: r.announced, electors: Object.keys(r.units).length, voted: r.voted.length, seats: Math.max(store.seatsIn(item, r), 1),
        result: seen ? store.resultOf(item, r) : null,
        votes: seen && r.open ? Object.entries(r.open).map(([unit, choice]) => ({ unit: unitName(unit), choice })).sort((a, b) => a.unit.localeCompare(b.unit)) : null,
        // Only who still has to vote, so that Returning Officers can remind them.
        missing: runs && !r.closedAt ? Object.keys(r.units).filter((u) => !r.voted.includes(u)).map(unitName).sort() : [],
        mine: r.closedAt ? [] : Object.entries(r.units).filter(([, who]) => who === me.id).map(([unit]) => ({ unit, name: unit.startsWith("u") ? "Your vote" : `Vote of ${unitName(unit)}`, voted: r.voted.includes(unit) })),
      };
    }),
  };
};

/** The NGA or SGA an election belongs to. */
const assemblyOf = (e: Election) => { const s = ccc.listSessions().find((x) => x.id === e.sessionId); return s ? { id: s.id, title: s.title, kind: s.kind ?? "nga" } : null; };
/** An announced result is a decision of the assembly, so it goes into its decisions and minutes. */
function recordDecision(e: Election, item: Item, r: store.Round, by: User) {
  if (!assemblyOf(e)) return;
  const c = store.resultOf(item, r), elected = c.rows.filter((x) => x.elected).map((x) => candidateOf(item, x.id).name), bylaw = ccc.getActiveBylaw();
  const motion = item.kind === "motion";
  ccc.saveVoteRecord({
    kind: motion ? "plenary" : "election", sessionId: e.sessionId!, title: item.title, position: motion ? "" : item.title, panel: [],
    candidates: c.rows.map((x) => ({ name: candidateOf(item, x.id).name, votes: x.votes })), totalVotingRights: Object.keys(r.units).length, present: c.cast,
    votesFor: c.inFavour, votesAgainst: c.against, abstentions: c.abstained, majorityType: item.majority,
    outcome: motion ? (c.passed ? "passed" : "failed") : elected.length ? "elected" : "no_absolute_majority",
    summary: motion ? `${c.inFavour} in favour, ${c.against} against, ${c.abstained} abstained.` : `${elected.length ? `Elected: ${elected.join(", ")}.` : "No one was elected."} ${c.rows.map((x) => `${candidateOf(item, x.id).name} ${x.votes}`).join(", ")}${c.rows.length ? ", " : ""}none of them ${c.against}, abstained ${c.abstained}.`,
    bylawTitle: bylaw ? ccc.bylawLabel(bylaw) : "", checks: [],
  }, by.id);
}

/** Candidatures the CCC decides on. */
const candidatures = (e: Election) => e.items.filter((i) => store.needsReport(e, i)).flatMap((i) => i.candidates.map((c) => ({ i, c })));
const undecided = (e: Election) => candidatures(e).filter(({ c }) => c.state === "submitted");
/** Change proposals, upgrades and other motions that need two thirds are in the report too. */
const checkedMotions = (e: Election) => e.items.filter((i) => i.kind === "motion" && i.majority === "two_thirds");
const reportOf = (e: Election) => e.report ?? startingReport(assemblyOf(e)?.title ?? e.title);
const pdfUrl = (pdf: Buffer) => `data:application/pdf;base64,${pdf.toString("base64")}`;
const showDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });
function reportContent(e: Election, kind: keyof typeof REPORT_KIND, released: string | null) {
  const r = reportOf(e), word = { valid: "VALID", invalid: "INVALID", submitted: "Not decided", withdrawn: "Withdrawn", "": "Not decided" } as const;
  const decided = [{ label: "Result", width: 1.1 }, { label: "Remarks", width: 3.6 }];
  const sections = (items: Item[], make: (section: string, own: Item[]) => ReportTable) => Array.from(new Set(items.map((i) => i.section))).map((s) => make(s, items.filter((i) => i.section === s)));
  return {
    kind: REPORT_KIND[kind], assembly: assemblyOf(e)?.title ?? e.title, place: e.place, on: showDate(e.on), released: released && showDate(released),
    committee: r.committee.map((m) => [m.name, m.role].filter(Boolean).join(", ")), foreword: r.foreword, observations: r.observations, interpretations: r.interpretations, conclusion: r.conclusion,
    candidatures: sections(e.items.filter((i) => store.needsReport(e, i)), (title, own) => ({ title, columns: [{ label: "Position", width: 2.2 }, { label: "Candidate", width: 2.2 }, ...decided], empty: "", rows: own.flatMap((i) => (i.candidates.length ? i.candidates.map((c) => [i.title, [c.name, councilFor(c.council) ? councilName(councilFor(c.council)!) : c.council].filter(Boolean).join("\n"), word[c.state], c.remarks]) : [[i.title, "No candidate", "", ""]])) })),
    motions: sections(checkedMotions(e), (title, own) => ({ title, columns: [{ label: "Application or proposal", width: 3.4 }, ...decided], empty: "", rows: own.map((i) => { const m = r.motions.find((x) => x.itemId === i.id); return [i.title, word[m?.state ?? ""], m?.remarks ?? ""]; }) })),
    rights: { title: "", columns: [{ label: "Code", width: 0.9 }, { label: "Local council", width: 3.6 }, { label: "Status", width: 1.9 }, { label: "Plenary", width: 1.2 }, { label: "Election votes", width: 1.3 }, { label: "Remarks", width: 2.2 }], empty: "No council is recorded.", rows: listCouncils().map((c) => ({ c, r: store.rightsOf(e, c) })).filter((x) => x.r.type || x.r.reason).map(({ c, r: x }) => [c.code, councilName(c), x.type ?? "", x.plenary ? "Yes" : "No", String(x.votes), x.reason]) },
  };
}

export const electionRouter = router({
  list: member.query(({ ctx: { me } }) => {
    const runs = isOffice(me);
    const s = openAssembly();
    return {
      runs,
      assembly: s && { id: s.id, title: s.title, kind: s.kind ?? ("nga" as const), venue: s.venue, scheduledFor: s.scheduledFor.slice(0, 10), status: s.status },
      elections: store.listAll().filter((e) => runs || e.stage !== "draft").map((e) => ({
        id: e.id, assembly: assemblyOf(e), title: e.title, term: e.term, on: e.on, place: e.place, stage: e.stage, votes: e.items.length,
        toVote: e.items.flatMap((i) => store.openRound(i) ?? []).reduce((n, r) => n + Object.entries(r.units).filter(([u, who]) => who === me.id && !r.voted.includes(u)).length, 0),
        openBallots: e.items.filter(store.openRound).length,
      })),
    };
  }),

  get: member.input(at).query(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), stands = store.standsIn(e, me.id), runs = isOffice(me) && !stands;
    const council = councilOf(me), rights = council && store.rightsOf(e, council), own = headed(me);
    const mine = e.applications.find((a) => a.userId === me.id), voter = Boolean(council && store.votersOf(e, council).userIds.includes(me.id));
    const registering = e.stage === "open" && today() <= e.votersUntil;
    return {
      id: e.id, assembly: assemblyOf(e), title: e.title, term: e.term, place: e.place, on: e.on, about: e.about, stage: e.stage, candidaturesUntil: e.candidaturesUntil, votersUntil: e.votersUntil, recorded: e.recorded,
      runs, ccc: isCcc(e, me), finalReport: store.finalReport(e)?.at ?? null, blocked: isOffice(me) && stands, standing: e.stage === "open" && today() <= e.candidaturesUntil, registering,
      items: e.items.map((i) => itemView(e, i, me, runs)),
      me: {
        council: council ? councilName(council) : null, votes: rights?.votes ?? 0, voter, applied: mine ? { at: mine.at, declined: mine.declined } : null,
        // Councils with one vote don't call for voters: their President, Coordinator or proxy votes.
        mayApply: registering && !mine && !voter && !own && (rights?.votes ?? 0) > 1 && possibleDelegates(council!).some((u) => u.id === me.id),
      },
      register: own ? { ...registerView(e, own), closed: !registering, others: listCouncils().filter((c) => c.institute !== own.institute && store.rightsOf(e, c).type === "Permanent LC" && store.rightsOf(e, c).plenary).map(councilName) } : null,
    };
  }),

  /** Every council with its votes and voters: public for officials (Annex 3.2.1). */
  voters: member.input(at).query(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me);
    return listCouncils().map((c) => {
      const r = store.rightsOf(e, c), v = store.votersOf(e, c), all = isOffice(me) || Boolean(me.role !== "user" && me.role);
      return {
        council: councilName(c), institute: c.institute, type: r.type, votes: r.votes, plenary: r.plenary, reason: isOffice(me) ? r.reason : "", chosen: v.chosen, count: v.userIds.length,
        names: all ? v.userIds.map((u) => nameOf(accounts.findUserById(u))) : [], plenaryVoter: all && v.plenaryUserId ? nameOf(accounts.findUserById(v.plenaryUserId)) : null,
        waiting: e.applications.filter((a) => a.council === c.institute && !a.declined && !v.userIds.includes(a.userId)).length,
      };
    });
  }),

  // ── Members ──
  applyToVote: member.input(at).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), council = councilOf(me);
    if (e.stage !== "open" || today() > e.votersUntil) throw stop("Applications to vote are closed.");
    if (!council || !possibleDelegates(council).some((u) => u.id === me.id)) throw stop("Only active members of a local council can vote.", "FORBIDDEN");
    if (store.rightsOf(e, council).votes <= 1) throw stop("Your council has one vote. Its President or Coordinator casts it, or chooses who does.");
    if (e.applications.some((a) => a.userId === me.id)) throw stop("You have applied already.");
    e.applications.push({ userId: me.id, council: council.institute, at: now(), declined: null });
    store.save();
  }),
  withdrawApplication: member.input(at).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me);
    if (e.stage !== "open") throw stop("The voters are final.");
    if (e.applications.some((a) => a.userId === me.id && councilFor(a.council) && store.votersOf(e, councilFor(a.council)!).userIds.includes(me.id))) throw stop("You are a voter already. Ask your council's President to replace you.");
    e.applications = e.applications.filter((a) => a.userId !== me.id);
    store.save();
  }),
  stand: member.input(atItem.extend({ form: candidatureInput, files: z.array(evidenceFile).min(1, "Attach your CV and proof of enrolment").max(MAX_CANDIDATE_FILES) })).mutation(async ({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), item = itemOf(e, input.itemId), council = councilOf(me);
    const check = () => {
      if (!item.candidatures || e.stage !== "open" || today() > e.candidaturesUntil) throw stop("Candidatures for this position are closed.");
      if (item.candidates.some((c) => c.userId === me.id && c.state !== "withdrawn")) throw stop("You have sent a candidature for this position already.");
    };
    check();
    // §13 and Annex 5.5.2: candidates belong to a local council, and are students or recent graduates.
    if (!council || (me.role === "user" && !["Active", "Alumni"].includes(me.membershipStatus ?? ""))) throw stop("Only members of a local council can stand.", "FORBIDDEN");
    const files = await saveEvidence(input.files);
    try { check(); } catch (error) { await deleteEvidence(files); throw error; }
    item.candidates.push({ id: store.nextId(), userId: me.id, name: nameOf(me), council: council.institute, state: "submitted", remarks: "", at: now(), ...input.form, files });
    store.save();
    log(me, "candidature_sent", e, { position: item.title });
  }),
  withdrawCandidature: member.input(atCandidate).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), item = itemOf(e, input.itemId), c = candidateOf(item, input.candidateId);
    if (c.userId !== me.id) throw stop("This is not your candidature.", "FORBIDDEN");
    if (item.rounds.length) throw stop("Voting on this position has started. Speak to the Chairperson.");
    c.state = "withdrawn";
    store.save();
    log(me, "candidature_withdrawn", e, { position: item.title });
  }),
  file: member.input(atCandidate.extend({ key: z.string().max(80) })).query(async ({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), c = candidateOf(itemOf(e, input.itemId), input.candidateId);
    if (!isCcc(e, me) && c.userId !== me.id) throw stop("Only the CCC can open these files.", "FORBIDDEN");
    const data = c.files.some((f) => f.key === input.key) ? await readEvidence(input.key) : null;
    if (!data) throw stop("This file is not available any more.", "NOT_FOUND");
    return data;
  }),
  vote: member.input(atItem.extend({ round: id, unit: z.string().max(300), choice: z.union([z.enum(["for", "against", NONE, ABSTAIN]), z.array(id).min(1).max(20)]) })).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), item = itemOf(e, input.itemId), r = item.rounds.find((x) => x.n === input.round);
    if (!r || r.closedAt) throw stop("This ballot is closed.");
    if (r.units[input.unit] !== me.id) throw stop("You don't have this vote.", "FORBIDDEN");
    if (r.voted.includes(input.unit)) throw stop("This vote has been cast already.", "CONFLICT");
    const { choice } = input, seats = store.seatsIn(item, r);
    if (Array.isArray(choice)) {
      if (item.kind !== "people" || choice.some((c) => !r.candidates.includes(c)) || new Set(choice).size > seats) throw stop(`Choose at most ${seats} of the candidates.`);
    } else if (choice !== ABSTAIN && (choice === NONE) !== (item.kind === "people")) throw stop("Choose one of the answers on the ballot.");
    store.cast(r, input.unit, Array.isArray(choice) ? ballotOf(choice) : choice);
  }),

  // ── Council President or Coordinator ──
  saveVoters: member.input(at.extend({ council: z.string().max(300).nullable(), userIds: z.array(id).max(100), plenaryUserId: id.nullable(), proxyTo: z.string().max(300).nullable() })).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), helps = input.council !== null, council = helps ? councilFor(input.council) : headed(me);
    if (helps && (!isOffice(me) || store.standsIn(e, me.id))) throw stop("Only the election commission can choose voters for a council.", "FORBIDDEN");
    if (!council) throw stop("Only the council's President or Coordinator chooses its voters.", "FORBIDDEN");
    notFinished(e);
    unopened(e);
    if (!helps && (e.stage !== "open" || today() > e.votersUntil)) throw stop("The voters are final. Ask the election commission for a change.");
    const rights = store.rightsOf(e, council), userIds = Array.from(new Set(input.userIds));
    if (userIds.length > rights.votes) throw stop(`${councilName(council)} has ${rights.votes} election vote${rights.votes === 1 ? "" : "s"}.`);
    const able = new Set((helps ? possibleDelegates(council) : store.choices(e, council)).map((u) => u.id));
    if (userIds.some((u) => !able.has(u))) throw stop("Choose voters from the members who applied.");
    if (input.plenaryUserId && (!rights.plenary || !userIds.includes(input.plenaryUserId))) throw stop("The plenary vote is cast by one of your voters.");
    const proxy = input.proxyTo ? councilFor(input.proxyTo) : null;
    if (input.proxyTo) {
      // §8.7.14: between Permanent LCs with voting rights, two votes at most for one council.
      if (!proxy || proxy.institute === council.institute || [council, proxy].some((c) => store.rightsOf(e, c).type !== "Permanent LC" || !store.rightsOf(e, c).plenary)) throw stop("A proxy is given by a Permanent LC to another Permanent LC, both with voting rights (8.7.14).");
      if (listCouncils().filter((c) => c.institute !== council.institute && councilFor(store.votersOf(e, c).proxyTo)?.institute === proxy.institute).length >= MAX_PROXIES) throw stop(`${councilName(proxy)} votes for another council already.`);
    }
    const before = store.votersOf(e, council).userIds;
    e.registers[council.institute] = { userIds, plenaryUserId: input.plenaryUserId, proxyTo: proxy ? proxy.institute : null, at: now(), by: nameOf(me) };
    for (const a of e.applications) if (userIds.includes(a.userId)) a.declined = null;
    store.save();
    log(me, "voters_saved", e, { council: council.institute, userIds, plenaryUserId: input.plenaryUserId, proxyTo: proxy?.institute ?? null });
    tell(`${e.title}: you are a voter`, `${councilName(council)} chose you as one of its voters. When a ballot opens, you find it under Elections.`, userIds.filter((u) => !before.includes(u) && u !== me.id));
  }),
  declineVoter: member.input(at.extend({ userId: id, reason: z.string().trim().min(3, "Write a short reason").max(500) })).mutation(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), own = headed(me), a = e.applications.find((x) => x.userId === input.userId);
    if (!own || a?.council !== own.institute) throw stop("Only the council's President or Coordinator answers applications.", "FORBIDDEN");
    if (store.votersOf(e, own).userIds.includes(input.userId)) throw stop("This member is one of your voters. Take them off the list first.");
    a.declined = input.reason;
    store.save();
    log(me, "voter_declined", e, { userId: input.userId });
    tell(`${e.title}: your application to vote`, `${councilName(own)} did not choose you as a voter.\n\n${input.reason}`, [input.userId]);
  }),

  // ── Election commission ──
  create: member.input(z.object({ template: z.enum(TEMPLATE_IDS), details: electionInput })).mutation(({ ctx: { me }, input }) => {
    if (!isOffice(me)) throw stop("Only the election commission can do this.", "FORBIDDEN");
    const assembly = input.template === "online" ? null : openAssembly();
    if (!assembly && input.template !== "online") throw stop("Elections are part of an NGA or SGA. Schedule the assembly first.");
    const e: Election = { ...input.details, sessionId: assembly?.id ?? null, id: store.nextId(), stage: "draft", items: ELECTION_TEMPLATES[input.template].items.map(store.itemFrom), createdAt: now(), finishedAt: null, registers: {}, rights: {}, applications: [], recorded: false };
    store.add(e);
    if (assembly && !ccc.listAgenda(assembly.id).some((a) => a.kind === "election")) ccc.addAgendaItem({ sessionId: assembly.id, title: e.title, kind: "election" });
    log(me, "created", e, { template: input.template });
    return { id: e.id };
  }),
  update: office.input(z.object({ details: electionInput })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    Object.assign(e, input.details);
    store.save();
    log(me, "changed", e, input.details);
  }),
  setStage: office.input(z.object({ stage: z.enum(["draft", "open", "voting", "finished"]) })).mutation(({ ctx: { me, e }, input }) => {
    unopened(e);
    if (input.stage === e.stage) return;
    if (e.stage === "finished" && !hasFullAccess(me)) throw stop("Only the National President can open a finished election again.", "FORBIDDEN");
    if (input.stage === "draft" && (e.applications.length || e.items.some((i) => i.rounds.length || i.candidates.some((c) => c.userId)))) throw stop("People have taken part already, so this election can't be hidden again.");
    if (input.stage === "finished" && e.items.some((i) => store.lastRound(i) && !store.lastRound(i)!.announced)) throw stop("Announce every result first.");
    const first = e.stage === "draft" && input.stage === "open";
    e.stage = input.stage;
    e.finishedAt = input.stage === "finished" ? now() : null;
    store.save();
    log(me, `stage_${input.stage}`, e);
    if (!first) return;
    const open = listCouncils().filter((c) => store.rightsOf(e, c).votes > 1);
    const people = e.items.some((i) => i.candidatures);
    tell(`${e.title}: apply to vote`, `Members can apply to be one of their council's voters until ${e.votersUntil}.${people ? ` Candidatures are open until ${e.candidaturesUntil}.` : ""} Open Elections to apply.`, open.flatMap((c) => possibleDelegates(c).map((u) => u.id)));
  }),
  remove: office.mutation(({ ctx: { me, e } }) => {
    const keep = store.keepUntil(e);
    if (keep && keep > new Date()) throw stop(`Results are kept for six months (bylaws 13.9.4), until ${pakistanDay(keep)}.`);
    void deleteEvidence([...e.items.flatMap((i) => i.candidates.flatMap((c) => c.files)), ...(e.releases ?? []).map((r) => r.file)]);
    store.drop(e.id);
    log(me, "removed", e);
  }),
  saveItem: office.input(z.object({ itemId: id.nullable(), item: voteItemInput })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    const old = input.itemId ? itemOf(e, input.itemId) : null;
    if (old?.rounds.some((r) => !r.voided)) throw stop("Voting on this has started, so it can't be changed.");
    if (old && old.kind !== input.item.kind && old.candidates.length) throw stop("This vote has candidates already.");
    if (old) Object.assign(old, input.item);
    else {
      // New votes go to the end of their section.
      const last = e.items.map((i) => i.section).lastIndexOf(input.item.section);
      e.items.splice(last < 0 ? e.items.length : last + 1, 0, store.itemFrom(input.item));
    }
    store.save();
    log(me, old ? "vote_changed" : "vote_added", e, { vote: input.item.title });
  }),
  moveItem: office.input(z.object({ itemId: id, by: z.union([z.literal(-1), z.literal(1)]) })).mutation(({ ctx: { e }, input }) => {
    const i = e.items.indexOf(itemOf(e, input.itemId)), j = i + input.by;
    if (j < 0 || j >= e.items.length) return;
    [e.items[i], e.items[j]] = [e.items[j], e.items[i]];
    store.save();
  }),
  removeItem: office.input(z.object({ itemId: id })).mutation(({ ctx: { me, e }, input }) => {
    const item = itemOf(e, input.itemId);
    if (item.rounds.length) throw stop("This has been voted on, so it stays on record.");
    if (item.candidates.some((c) => c.userId && c.files.length)) throw stop("Members have sent candidatures for this. Answer them first, or leave the vote out.");
    e.items = e.items.filter((i) => i !== item);
    store.save();
    log(me, "vote_removed", e, { vote: item.title });
  }),
  // ── Constitution Credential Committee ──
  report: member.input(at).query(({ ctx: { me }, input }) => {
    const e = get(input.electionId, me), ccc = isCcc(e, me), waiting = undecided(e);
    return {
      edits: ccc && e.stage !== "finished", draft: ccc ? reportOf(e) : null,
      motions: ccc ? checkedMotions(e).map((i) => ({ id: i.id, section: i.section, title: i.title })) : [],
      waiting: ccc ? waiting.length : 0,
      // Changed after the release: the report has to be released again to count.
      changed: Boolean(ccc && store.finalReport(e) && candidatures(e).some(({ c }) => c.state !== "withdrawn" && (store.finalReport(e)!.decisions[c.id]?.state !== c.state || store.finalReport(e)!.decisions[c.id]?.remarks !== c.remarks))),
      releases: (e.releases ?? []).map((r, n) => ({ n, kind: r.kind, at: r.at, by: r.by })).reverse(),
    };
  }),
  reportFile: member.input(at.extend({ n: z.number().int().min(0) })).query(async ({ ctx: { me }, input }) => {
    const r = get(input.electionId, me).releases?.[input.n], data = r && (await readEvidence(r.file.key));
    if (!data) throw stop("This report is not available any more.", "NOT_FOUND");
    return data;
  }),
  previewReport: credentials.input(z.object({ kind: z.enum(["preliminary", "final"]) })).query(async ({ ctx: { e }, input }) => pdfUrl(await renderCccReport(reportContent(e, input.kind, null)))),
  saveReport: credentials.input(z.object({ report: cccReportInput })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    // Naming who decides on candidatures is for the commission, not for the committee itself.
    const people = (r: { committee: Array<{ userId: number | null }> }) => r.committee.map((m) => m.userId).sort().join();
    if (!isOffice(me) && people(input.report) !== people(reportOf(e))) throw stop("The election commission names the members of the committee.", "FORBIDDEN");
    if (input.report.committee.some((m) => m.userId && store.standsIn(e, m.userId))) throw stop("A candidate can't be a member of the committee.");
    const known = new Set(e.report?.committee.map((m) => m.userId));
    e.report = input.report;
    store.save();
    tell(`${e.title}: you are in the CCC`, `You are a member of the Constitution Credential Committee. Open the election to check the candidatures and write the report.`, input.report.committee.flatMap((m) => (m.userId && !known.has(m.userId) ? [m.userId] : [])));
    log(me, "ccc_report_saved", e);
  }),
  releaseReport: credentials.input(z.object({ kind: z.enum(["preliminary", "final"]) })).mutation(async ({ ctx: { me, e }, input }) => {
    notFinished(e);
    unopened(e);
    if (e.stage === "draft") throw stop("Open the applications first.");
    if (input.kind === "preliminary" && store.finalReport(e)) throw stop("The final report is out already.");
    const check = () => {
      if (input.kind !== "final") return;
      if (today() <= e.candidaturesUntil) throw stop(`Candidatures are open until ${e.candidaturesUntil}. Release the final report after that.`);
      const left = undecided(e);
      if (left.length) throw stop(`Decide on every candidature first. Still waiting: ${left.slice(0, 5).map(({ c }) => c.name).join(", ")}${left.length > 5 ? " and others" : ""}.`);
    };
    check();
    const decisions = Object.fromEntries(candidatures(e).map(({ c }) => [c.id, { state: c.state, remarks: c.remarks }]));
    const at = now(), pdf = await renderCccReport(reportContent(e, input.kind, at));
    const [file] = await saveEvidence([{ name: `CCC ${REPORT_KIND[input.kind].toLowerCase()}.pdf`, data: pdfUrl(pdf) }]);
    e.report = reportOf(e);
    e.releases = [...(e.releases ?? []), { kind: input.kind, at, by: nameOf(me), decisions, file }];
    store.save();
    log(me, `ccc_report_${input.kind}`, e);
    for (const { i, c } of candidatures(e)) {
      if (!c.userId || (c.state !== "valid" && c.state !== "invalid")) continue;
      const said = decisions[c.id];
      tell(`${e.title}: ${REPORT_KIND[input.kind]} of the CCC`, `Your candidature for ${i.title} is ${said.state}${input.kind === "final" ? (said.state === "valid" ? ". You will contest the election." : ".") : " in the preliminary report. The final report decides."}${said.remarks ? `\n\n${said.remarks}` : ""}`, [c.userId]);
    }
  }),
  addCandidate: credentials.input(z.object({ itemId: id, userId: id.nullable(), name: z.string().trim().max(255), council: z.string().trim().max(255) })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    const item = itemOf(e, input.itemId), u = input.userId ? accounts.findUserById(input.userId) : undefined;
    if (item.kind !== "people") throw stop("A motion has no candidates.");
    const name = u ? nameOf(u) : input.name;
    if (name.length < 2) throw stop("Enter the candidate's name.");
    if (item.candidates.some((c) => c.state !== "withdrawn" && (u ? c.userId === u.id : c.name.toLowerCase() === name.toLowerCase()))) throw stop("This candidate is on the list already.");
    item.candidates.push({ id: store.nextId(), userId: u?.id ?? null, name, council: (u && councilOf(u)?.institute) || input.council, state: store.needsReport(e, item) ? "submitted" : "valid", remarks: "", at: now(), motivation: "", plan: "", files: [] });
    store.save();
    log(me, "candidate_added", e, { candidate: name, position: item.title });
  }),
  reviewCandidate: credentials.input(z.object({ itemId: id, candidateId: id, state: z.enum(["valid", "invalid", "submitted", "withdrawn"]), remarks: z.string().trim().max(2_000) })).mutation(({ ctx: { me, e }, input }) => {
    const item = itemOf(e, input.itemId), c = candidateOf(item, input.candidateId);
    if (store.openRound(item)?.candidates.includes(c.id)) throw stop("Close the ballot first.");
    if (c.state === "withdrawn" && c.userId && input.state !== "withdrawn" && store.needsReport(e, item)) throw stop("This person withdrew. They can send a new candidature while the call is open.");
    if (input.state === "invalid" && !input.remarks) throw stop("Write the reason, with the clause of the bylaws.");
    Object.assign(c, { state: input.state, remarks: input.remarks });
    store.save();
    log(me, `candidate_${input.state}`, e, { candidate: c.name, position: item.title, remarks: input.remarks });
    // With a CCC report, the candidate hears it when the report is released.
    if (!store.needsReport(e, item) && c.userId && (input.state === "valid" || input.state === "invalid")) tell(`${e.title}: your candidature`, `Your candidature for ${item.title} is ${input.state}.${input.remarks ? `\n\n${input.remarks}` : ""}`, [c.userId]);
  }),
  setRights: office.input(z.object({ council: z.string().max(300), rights: z.object({ votes: z.number().int().min(0).max(100), plenary: z.boolean(), reason: z.string().trim().min(3, "Write why, for the CCC report").max(500) }).nullable() })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    unopened(e);
    const council = councilFor(input.council);
    if (!council) throw stop("This council is not in the list.", "NOT_FOUND");
    if (input.rights) e.rights[council.institute] = input.rights;
    else delete e.rights[council.institute];
    store.save();
    log(me, "rights_changed", e, { council: council.institute, rights: input.rights });
  }),
  openRound: office.input(z.object({ itemId: id, candidateIds: z.array(id).max(50) })).mutation(({ ctx: { me, e }, input }) => {
    if (e.stage !== "voting") throw stop("Start the voting stage first. It makes the voters final.");
    const item = itemOf(e, input.itemId);
    if (store.openRound(item)) throw stop("This ballot is open already.");
    const last = store.lastRound(item), left = item.seats - store.electedIn(item).length;
    if (item.kind === "motion" && last) throw stop("This has been decided. Declare the vote void to repeat it.");
    if (left < 1) throw stop("All seats are filled.");
    if (store.needsReport(e, item) && !store.finalReport(e)) throw stop("Release the final CCC report first. Only the candidates it finds valid contest the election.");
    const elected = store.electedIn(item), candidates = item.candidates.filter((c) => store.contests(e, item, c) && input.candidateIds.includes(c.id) && !elected.includes(c.id)).map((c) => c.id);
    if (item.kind === "people" && !candidates.length) throw stop("Choose the candidates of this round.");
    const units = store.unitsFor(e, item);
    if (!Object.keys(units).length) throw stop("Nobody can vote on this yet. Check the councils' categories and voters.");
    item.rounds.push({ n: item.rounds.length + 1, openedAt: now(), closedAt: null, candidates, units, voted: [], tally: {}, open: item.open ? {} : null, voided: null, announced: false });
    store.save();
    log(me, "ballot_opened", e, { vote: item.title, round: item.rounds.length, voters: Object.keys(units).length });
  }),
  closeRound: office.input(z.object({ itemId: id })).mutation(({ ctx: { me, e }, input }) => {
    const item = itemOf(e, input.itemId), r = store.openRound(item);
    if (!r) throw stop("This ballot is closed already.");
    r.closedAt = now();
    store.save();
    log(me, "ballot_closed", e, { vote: item.title, round: r.n, cast: r.voted.length, of: Object.keys(r.units).length });
  }),
  /** §8.7.13: a re-vote when fraud or a mistake is suspected. The void round stays on record. */
  voidRound: office.input(z.object({ itemId: id, reason: z.string().trim().min(5, "Write why the vote is repeated").max(1_000) })).mutation(({ ctx: { me, e }, input }) => {
    notFinished(e);
    const item = itemOf(e, input.itemId), r = store.openRound(item) ?? store.lastRound(item);
    if (!r) throw stop("There is no vote to repeat.");
    r.closedAt ??= now();
    r.voided = input.reason;
    store.save();
    log(me, "ballot_void", e, { vote: item.title, round: r.n, reason: input.reason });
  }),
  announce: office.input(z.object({ itemId: id })).mutation(({ ctx: { me, e }, input }) => {
    const item = itemOf(e, input.itemId), r = store.lastRound(item);
    if (!r || store.openRound(item)) throw stop("Close the ballot first.");
    const first = !r.announced;
    for (const x of item.rounds) if (x.closedAt) x.announced = true;
    store.save();
    if (first) recordDecision(e, item, r, me);
    log(me, "result_announced", e, { vote: item.title, round: r.n, result: store.resultOf(item, r) });
  }),
  /** Puts the elected on the list of national officials of the new term. Their accounts are made separately. */
  recordElected: office.mutation(({ ctx: { me, e } }) => {
    if (e.stage !== "finished") throw stop("Finish the election first.");
    const rows = e.items.filter((i) => i.position && (NATIONAL_GROUPS as readonly string[]).includes(i.section)).flatMap((i) => store.electedIn(i).map((cid) => {
      const c = candidateOf(i, cid), council = councilFor(c.council);
      return { term: e.term, group: i.section as NationalGroup, name: c.name, position: i.position === "supco" ? "Supervising Council" : i.title.length <= 150 ? i.title : OFFICIAL_POSITION_LABELS[i.position as OfficialPosition], council: council ? councilName(council) : c.council, note: "" };
    })).filter((r) => !hasNationalOfficial(r));
    addNationalOfficials(rows);
    e.recorded = true;
    store.save();
    log(me, "elected_recorded", e, { added: rows.length });
    return { added: rows.length };
  }),
});

/** Work waiting for this official, for the home page. */
export function electionsWaiting(me: User) {
  const path = "/admin/nga/elections", items: Array<{ key: string; label: string; count: number; detail: string; path: string; urgent?: boolean }> = [], own = headed(me);
  for (const e of store.listAll()) {
    if (e.stage === "voting") {
      const mine = e.items.flatMap((i) => store.openRound(i) ?? []).reduce((n, r) => n + Object.entries(r.units).filter(([u, who]) => who === me.id && !r.voted.includes(u)).length, 0);
      items.push({ key: `vote-${e.id}`, label: "Ballots to cast", count: mine, detail: e.title, path: `${path}/${e.id}`, urgent: true });
    }
    if (e.stage !== "open") continue;
    if (own && today() <= e.votersUntil && !store.votersOf(e, own).chosen && store.rightsOf(e, own).votes > 0) items.push({ key: `voters-${e.id}`, label: "Choose your council's voters", count: store.rightsOf(e, own).votes, detail: `${e.title}, until ${e.votersUntil}`, path: `${path}/${e.id}?tab=voters` });
    if (isOffice(me) && !store.standsIn(e, me.id)) items.push({ key: `candidates-${e.id}`, label: "Candidatures to check", count: e.items.reduce((n, i) => n + i.candidates.filter((c) => c.state === "submitted").length, 0), detail: e.title, path: `${path}/${e.id}?tab=candidates` });
  }
  return items;
}
