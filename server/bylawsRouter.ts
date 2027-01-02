/** The Constitution and Bylaws: everyone reads them, officials of the NGA record motions and their result. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { addWorkingDays, answerInput, BOOKS, carried, daysBefore, EARLIER_EDITIONS, EDITION, isLate, maySuspend, proposalInput, proposalName, suspensionsOn, under, voteInput, wordingInput, type Book, type Change, type Clause } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import { accountTypeOf } from "@shared/officialPositions";
import { inOffice } from "@shared/registry";
import { officialModuleProcedure, officialProcedure, publicProcedure, router, userCanUseModule } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { nameOf, positionOf, today } from "./registryRouter";
import { addChange, bylawsOn, latestBylaws, listChanges, bylawsPdf, updateChange, whoProposed } from "./services/bylawsService";
import { councilFor, councilName, councilProfile, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { sendNotice } from "./services/memberNoticeService";
import { openAssembly } from "./services/ngaDelegationService";
import { testPeriod } from "./services/registryService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const assembly = officialModuleProcedure("nga");
const id = z.number().int().positive();
/** Wording and numbering are corrected by the VPM (17.2.9); the super admin can step in. */
const corrects = (u: User | null | undefined) => Boolean(u && (u.role === "superadmin" || (inOffice(u) && u.officialPosition === "vpm")));
const who = (userId: number) => { const u = accounts.findUserById(userId); if (!u) throw fail("NOT_FOUND", "We could not find your account."); return { u, by: `${nameOf(u)}, ${positionOf(u)}` }; };
const log = (u: User, action: string, c: Change) => void logAuditForUser(u, `bylaws.${action}`, { category: "governance", entityType: "bylaws_change", entityId: c.id, after: { kind: c.kind, paragraph: `${BOOKS[c.book]} ${c.no}`, state: c.state, votes: c.votes } });
const find = (n: number): Change => { const c = listChanges().find((x) => x.id === n); if (!c) throw fail("NOT_FOUND", "This change is no longer there."); return c; };
const clauseOf = (list: Clause[], clause: string): Clause => { const c = list.find((x) => x.id === clause); if (!c) throw fail("NOT_FOUND", "This paragraph is no longer in the text. Reload the page."); return c; };
const freeNumber = (list: Clause[], book: Book, no: string, own?: string) => { if (list.some((x) => x.book === book && x.no === no && x.id !== own)) throw fail("CONFLICT", `${BOOKS[book]} ${no} already exists. Choose another number.`); };

/** What goes with an article or paragraph when it is removed. */
const inside = (list: Clause[], about: Clause) => list.filter((c) => under(c, about)).map(({ no, text }) => ({ no, text }));

/** Changes of one paragraph follow each other in time. */
const inTurn = (clause: string, startsOn: string) => { const last = listChanges().filter((c) => (c.clause === clause || (c.kind === "add" && clause.split("-")[0] === `n${c.id}`)) && c.state === "passed" && c.kind !== "suspend" && c.adopted !== false).map((c) => c.startsOn!).sort().pop(); if (last && startsOn < last) throw fail("BAD_REQUEST", `This paragraph already has a change that starts on ${showPartialDate(last)}. Choose that day or a later one.`); };

/** Records motions and votes; LC Presidents only propose for their own council. */
const office = (u: User) => (u.role === "superadmin" || inOffice(u)) && userCanUseModule(u as never, "nga");
const councilOf = (u: User | null | undefined) => (u && inOffice(u) && u.officialPosition === "lc-president" ? councilFor(u.localCouncil) : null);
const standsIn = (u: User) => u.role === "superadmin" && testPeriod();
const waitsFor = (c: Change) => (c.state === "asked" ? c.councils.filter((n) => !(c.accepted ?? []).includes(n)) : []);
/** The council a person can answer for. In the test period the super admin can step in, and the record says so. */
const answersFor = (c: Change, u: User) => { const own = councilOf(u), name = own && councilName(own); return waitsFor(c).filter((n) => n === name || standsIn(u)); };
const isOurs = (c: Change, u: User) => { const own = councilOf(u); return Boolean(own && c.councils.includes(councilName(own))); };
/** A council that stands behind the proposal; one that is only asked declines instead. */
const joined = (c: Change, u: User) => isOurs(c, u) && (c.accepted ?? c.councils).includes(councilName(councilOf(u)!));
const officials = () => accounts.listOfficials().map((o) => accounts.findUserById(o.id)!).filter(inOffice);
const tell = (from: User, to: User[], title: string, body: string) => { const userIds = Array.from(new Set(to.map((u) => u.id))).filter((n) => n !== from.id); if (userIds.length) sendNotice({ name: nameOf(from) }, { title, body, userIds, email: false }); };
const presidentsOf = (names: string[]) => officials().filter((u) => { const own = councilOf(u); return own && names.includes(councilName(own)); });
const about = (c: Change) => `${BOOKS[c.book]} ${c.no}`;
const ask = (from: User, c: Change) => tell(from, presidentsOf(waitsFor(c)), `${proposalName(c)}: your council is asked to join`, `${c.councils.find((n) => (c.accepted ?? []).includes(n)) ?? "The National Office"} asks your council to propose a change to ${about(c)} together, for ${c.meeting}. Open Constitution and Bylaws, then Changes, to accept or decline.`);
/** Before the Executive Board, the Supervising Council and whoever runs the assembly (17.2.2, 17.2.5). */
const submit = (from: User, c: Change) => tell(from, officials().filter((u) => ["national-eb", "supco"].includes(accountTypeOf(u.officialPosition)?.id ?? "") || office(u)), `${proposalName(c)} submitted for ${c.meeting}`.slice(0, 200), `${whoProposed(c)} proposed a change to ${about(c)}. Read it under Constitution and Bylaws, then Changes.`);
/** Two Permanent councils change the text (17.2.1); any two can ask for a suspension (17.3.1). */
const mayPropose = (kind: Change["kind"], council: NonNullable<ReturnType<typeof councilFor>>) => {
  const s = councilProfile(council.institute).status;
  if (s === "suspended" || s === "closed") throw fail("BAD_REQUEST", `${councilName(council)} is ${s}, so it can't propose anything.`);
  if (s === "observer") throw fail("BAD_REQUEST", `${councilName(council)} is an Observer Institute, so it can't propose anything (5.33).`);
  if (kind !== "suspend" && s !== "permanent") throw fail("BAD_REQUEST", `${councilName(council)} is not a Permanent Local Council, so it can't propose a change (17.2.1).`);
};

const row = (c: Change, u: User | null | undefined) => ({ ...c, log: undefined, by: whoProposed(c), name: proposalName(c), waitsFor: waitsFor(c), answersFor: u ? answersFor(c, u) : [],
  dueOn: c.meetingOn && c.kind !== "suspend" ? daysBefore(c.meetingOn, 21) : null, shareOn: c.meetingOn && c.kind !== "suspend" ? daysBefore(c.meetingOn, 14) : null,
  mayWithdraw: Boolean(u && ["asked", "proposed"].includes(c.state) && (office(u) || joined(c, u))),
  mayAskOther: Boolean(u && ["asked", "declined"].includes(c.state) && (c.accepted ?? []).length === 1 && (office(u) || (councilOf(u) && c.accepted![0] === councilName(councilOf(u)!)))),
  late: c.meetingOn && c.log[0] ? isLate(c, c.submittedOn ?? c.log[0].at.slice(0, 10)) : false, sendBy: c.kind === "wording" && !c.sentOn && c.startsOn ? addWorkingDays(c.startsOn, 5) : null });

/** Proposals that wait for the council of this LC President. */
export const proposalsWaiting = (userId: number): number => { const u = accounts.findUserById(userId); return u && councilOf(u) ? listChanges().filter((c) => answersFor(c, u).length).length : 0; };

export const bylawsRouter = router({
  /** The text of a day. Proposals that are still open are for officials only. */
  book: publicProcedure.input(z.object({ on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() })).query(({ ctx, input }) => {
    const now = today(), on = input.on && input.on < now ? input.on : now;
    const u = ctx.user ? accounts.findUserById(ctx.user.id) : null, official = Boolean(u && inOffice(u)) || u?.role === "superadmin";
    const work = Boolean(u && office(u)), own = councilOf(u), next = openAssembly();
    const sees = (c: Change) => c.state === "passed" || (official && (!["asked", "declined"].includes(c.state) || work || Boolean(u && isOurs(c, u))));
    return {
      edition: EDITION, editions: EARLIER_EDITIONS, today: now, on,
      clauses: bylawsOn(on), suspended: suspensionsOn(listChanges(), on).map((c) => ({ id: c.id, clause: c.clause, until: c.until!, no: c.no, book: c.book })),
      changes: listChanges().filter(sees).map((c) => ({ ...row(c, u), log: official ? c.log : [] })).reverse(),
      may: { work, correct: corrects(u), council: own && councilProfile(own.institute).status !== "observer" ? councilName(own) : null, permanent: own ? councilProfile(own.institute).status === "permanent" : false },
      meeting: next && (work || own) ? { title: next.title, on: /^\d{4}-\d{2}-\d{2}/.test(next.scheduledFor) ? next.scheduledFor.slice(0, 10) : "" } : null,
      councils: work || own ? listCouncils().filter((c) => councilProfile(c.institute).status !== "observer").map((c) => ({ name: councilName(c), status: councilProfile(c.institute).status })) : [],
    };
  }),
  pdf: publicProcedure.input(z.object({ on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() })).query(async ({ input }) => `data:application/pdf;base64,${(await bylawsPdf(input.on && input.on < today() ? input.on : today())).toString("base64")}`),

  /** Officials of the NGA record a motion; an LC President proposes with a second council, which has to accept first. */
  propose: officialProcedure.input(proposalInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), list = latestBylaws(), about = clauseOf(list, input.clause), own = councilOf(u), works = office(u);
    if (!works && !own) throw fail("FORBIDDEN", "Only LC Presidents and the officials of the assembly can propose a change.");
    if (!works && (input.from !== "councils" || !input.councils.some((n) => councilFor(n)?.institute === own!.institute))) throw fail("FORBIDDEN", "You can propose a change for your own council, together with another one.");
    const councils = input.from === "councils" ? input.councils.map((n) => { const c = councilFor(n); if (!c) throw fail("BAD_REQUEST", `${n} is not on the list of councils.`); return c; }) : [];
    if (councils.length && new Set(councils.map((c) => c.institute)).size !== 2) throw fail("BAD_REQUEST", "Choose two different councils");
    for (const c of councils) mayPropose(input.kind, c);
    if (input.kind === "suspend" && !maySuspend(about)) throw fail("BAD_REQUEST", "The rules on suspension can't be suspended (17.3.3 d).");
    if (input.kind === "amend" && input.text === about.text && input.no === about.no) throw fail("BAD_REQUEST", "Nothing was changed in the text.");
    const keeps = input.kind === "remove" || input.kind === "suspend";
    if (!keeps) freeNumber(list, about.book, input.no, input.kind === "amend" ? about.id : undefined);
    const also = input.kind === "remove" ? inside(list, about) : input.kind === "add" ? input.paragraphs.map((text, i) => ({ no: `${input.no}.${i + 1}`, text })) : [];
    if (input.kind === "add") for (const p of also) freeNumber(list, about.book, p.no);
    // A suspension that officials record was moved in the plenary by both councils, so nobody is asked again.
    const accepted = own ? councils.filter((c) => c.institute === own.institute).map(councilName) : works && input.kind === "suspend" ? councils.map(councilName) : [];
    const waits = councils.length > accepted.length;
    const c = addChange({
      ...(councils.length ? { accepted } : {}), submittedOn: waits ? null : today(),
      ...(also.length ? { also } : {}), kind: input.kind, clause: about.id, book: about.book, no: keeps ? about.no : input.no, text: keeps ? "" : input.text, before: input.kind === "add" ? null : { no: about.no, text: about.text },
      reason: input.reason, from: input.from, councils: councils.map(councilName), meeting: input.meeting, meetingOn: input.meetingOn,
      state: waits ? "asked" : "proposed", votes: null, decidedOn: null, startsOn: null, until: null, sentOn: null, adopted: null, adoptedOn: null, log: [{ at: new Date().toISOString(), by, what: waits ? `Proposal written, waiting for ${councils.map(councilName).filter((n) => !accepted.includes(n)).join(" and ")}` : "Proposal recorded" }],
    });
    log(u, "proposed", c);
    if (waits) ask(u, c); else submit(u, c);
    return { id: c.id, name: proposalName(c), late: isLate(c, today()), waitsFor: waitsFor(c), unreached: waitsFor(c).filter((n) => !presidentsOf([n]).length) };
  }),

  /** The other council accepts, and the proposal goes to the officials; or it declines with a reason. */
  answer: officialProcedure.input(answerInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id);
    if (c.state !== "asked") throw fail("CONFLICT", "This proposal is not waiting for an answer any more.");
    if (!answersFor(c, u).includes(input.council)) throw fail("FORBIDDEN", "Only the President of the council that was asked can answer.");
    const own = councilOf(u), for_ = own && councilName(own) === input.council ? "" : ` (answered by the super admin in its place, test period)`, note = input.note ? `: ${input.note}` : "";
    const accepted = input.yes ? [...(c.accepted ?? []), input.council] : c.accepted ?? [], all = input.yes && accepted.length === c.councils.length;
    const next = updateChange(c.id, input.yes ? { accepted, ...(all ? { state: "proposed" as const, submittedOn: today() } : {}) } : { state: "declined" }, by, `${input.council} ${input.yes ? "accepted" : "declined"}${for_}${note}`);
    log(u, input.yes ? "accepted" : "declined", next);
    tell(u, presidentsOf(c.councils.filter((n) => n !== input.council)), `${input.council} ${input.yes ? "accepted" : "declined"} ${proposalName(c)}`.slice(0, 200), `${about(c)}, for ${c.meeting}.${input.note ? ` ${input.note}` : ""}${all ? " The proposal is now before the Executive Board and the Supervising Council." : ""}${input.yes ? "" : " You can ask another council under Constitution and Bylaws, then Changes."}`);
    if (all) submit(u, next);
    return { submitted: all, late: all && isLate(c, today()) };
  }),
  /** The proposing council asks another one instead. */
  askOther: officialProcedure.input(z.object({ id, council: z.string().trim().min(1).max(255) })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id), council = councilFor(input.council);
    if (!row(c, u).mayAskOther) throw fail("FORBIDDEN", "Another council can't be asked for this proposal.");
    if (!council) throw fail("BAD_REQUEST", "Choose a council from the list.");
    const name = councilName(council);
    if (c.accepted!.includes(name) || (c.state === "asked" && c.councils.includes(name))) throw fail("BAD_REQUEST", "Choose another council.");
    mayPropose(c.kind, council);
    const next = updateChange(c.id, { state: "asked", councils: [c.accepted![0], name] }, by, `Asked ${name}`);
    log(u, "asked", next); ask(u, next);
    return { waitsFor: [name], unreached: presidentsOf([name]).length ? [] : [name] };
  }),

  /** Records the vote. With two thirds in favour the text changes by itself from the first day. */
  vote: assembly.input(voteInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id);
    if (c.state === "asked") throw fail("CONFLICT", `${waitsFor(c).join(" and ")} has not accepted this proposal yet.`);
    if (c.state !== "proposed") throw fail("CONFLICT", "This proposal was already decided.");
    if (input.decidedOn > today()) throw fail("BAD_REQUEST", "The day of the vote can't be in the future.");
    if (input.startsOn < input.decidedOn) throw fail("BAD_REQUEST", "A change can't start before it was decided.");
    const votes = { for: input.for, against: input.against, abstain: input.abstain }, ok = carried(votes);
    if (ok) {
      const list = latestBylaws(), about = clauseOf(list, c.clause);
      if (c.before && (about.text !== c.before.text || about.no !== c.before.no)) throw fail("CONFLICT", `${BOOKS[c.book]} ${about.no} was changed after this proposal was written. Withdraw it and propose it again on the present text.`);
      if (c.kind === "amend" || c.kind === "add") freeNumber(list, c.book, c.no, c.kind === "amend" ? about.id : undefined);
      if (c.kind === "add") for (const p of c.also ?? []) freeNumber(list, c.book, p.no);
      if (c.kind === "remove") {
        if (JSON.stringify(inside(list, about)) !== JSON.stringify(c.also ?? [])) throw fail("CONFLICT", `The paragraphs under ${about.no} were changed after this proposal was written. Withdraw it and propose it again on the present text.`);
        for (const x of list) if (under(x, about)) inTurn(x.id, input.startsOn);
      }
      if (c.kind === "amend" || c.kind === "remove") inTurn(c.clause, input.startsOn);
      if (c.kind === "suspend" && (!input.until || input.until < input.startsOn)) throw fail("BAD_REQUEST", "Choose the last day of the meeting; the suspension ends with it.");
    }
    const next = updateChange(c.id, { state: ok ? "passed" : "failed", votes, decidedOn: input.decidedOn, startsOn: ok ? input.startsOn : null, until: ok && c.kind === "suspend" ? input.until : null }, by, `${ok ? "Passed" : "Did not pass"}: ${votes.for} in favour, ${votes.against} against, ${votes.abstain} abstained`);
    log(u, ok ? "passed" : "failed", next);
    return { ok };
  }),
  /** The officials, or either of the two councils: a proposal needs both of them. */
  withdraw: officialProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id);
    const c = find(input.id);
    if (!["asked", "proposed"].includes(c.state)) throw fail("CONFLICT", "Only an open proposal can be withdrawn.");
    if (!office(u) && !joined(c, u)) throw fail("FORBIDDEN", "Only the councils that propose it and the officials of the assembly can withdraw it.");
    log(u, "withdrawn", updateChange(c.id, { state: "withdrawn" }, by, "Withdrawn"));
    if (c.councils.length) tell(u, presidentsOf(c.councils), `${proposalName(c)} was withdrawn`, `${about(c)}, for ${c.meeting}.`);
  }),
  /** The meeting takes a suspended paragraph up again before its end. */
  resume: assembly.input(z.object({ id })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id), now = today();
    if (c.kind !== "suspend" || c.state !== "passed" || c.until! < now) throw fail("CONFLICT", "This paragraph is not suspended.");
    const before = new Date(Date.parse(now) - 86_400_000).toISOString().slice(0, 10);
    log(u, "resumed", updateChange(c.id, { until: before }, by, `Resumed by the meeting on ${showPartialDate(now)}`));
  }),

  correct: officialProcedure.input(wordingInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id);
    if (!corrects(u)) throw fail("FORBIDDEN", "Only the Vice-President for Members corrects wording and numbering (17.2.9).");
    const list = latestBylaws(), about = clauseOf(list, input.clause), now = today();
    if (input.text === about.text && input.no === about.no) throw fail("BAD_REQUEST", "Nothing was changed in the text.");
    freeNumber(list, about.book, input.no, about.id);
    inTurn(about.id, now);
    const c = addChange({
      kind: "wording", clause: about.id, book: about.book, no: input.no, text: input.text, before: { no: about.no, text: about.text }, reason: input.reason, from: "vpm", councils: [], meeting: "", meetingOn: "",
      state: "passed", votes: null, decidedOn: now, startsOn: now, until: null, sentOn: null, adopted: null, adoptedOn: null, log: [{ at: new Date().toISOString(), by, what: "Wording corrected" }],
    });
    log(u, "corrected", c);
    return { sendBy: addWorkingDays(now, 5) };
  }),
  sent: officialProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id);
    if (!corrects(u)) throw fail("FORBIDDEN", "Only the Vice-President for Members can do this.");
    if (c.kind !== "wording" || c.sentOn) throw fail("CONFLICT", "This was already marked as sent.");
    log(u, "sent", updateChange(c.id, { sentOn: today() }, by, "Sent to SupCo, EBTO, Local Councils and Coordinator Institutes"));
  }),
  /** The NGA adopts the report of corrections, or not; then the earlier wording comes back. */
  adopt: assembly.input(z.object({ id, yes: z.boolean() })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id);
    if (c.kind !== "wording" || c.adopted !== null) throw fail("CONFLICT", "The NGA has already decided on this correction.");
    if (!input.yes) {
      const now = clauseOf(latestBylaws(), c.clause);
      if (now.text !== c.text || now.no !== c.no) throw fail("CONFLICT", "This paragraph was changed again since. Bring the earlier wording back with a new correction.");
    }
    log(u, input.yes ? "adopted" : "rejected", updateChange(c.id, { adopted: input.yes, adoptedOn: today() }, by, input.yes ? "Adopted by the NGA" : "Not adopted by the NGA; the earlier wording is back"));
  }),
});
