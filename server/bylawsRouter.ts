/** The Constitution and Bylaws: everyone reads them, officials of the NGA record motions and their result. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { addWorkingDays, BOOKS, carried, EARLIER_EDITIONS, EDITION, isLate, maySuspend, proposalInput, suspensionsOn, under, voteInput, wordingInput, type Book, type Change, type Clause } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import { inOffice } from "@shared/registry";
import { officialModuleProcedure, officialProcedure, publicProcedure, router, userCanUseModule } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { nameOf, positionOf, today } from "./registryRouter";
import { addChange, bylawsOn, latestBylaws, listChanges, bylawsPdf, updateChange, whoProposed } from "./services/bylawsService";
import { councilFor, councilName, councilProfile, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";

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

const row = (c: Change) => ({ ...c, log: undefined, by: whoProposed(c), late: c.meetingOn && c.log[0] ? isLate(c, c.log[0].at.slice(0, 10)) : false, sendBy: c.kind === "wording" && !c.sentOn && c.startsOn ? addWorkingDays(c.startsOn, 5) : null });

export const bylawsRouter = router({
  /** The text of a day. Proposals that are still open are for officials only. */
  book: publicProcedure.input(z.object({ on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() })).query(({ ctx, input }) => {
    const now = today(), on = input.on && input.on < now ? input.on : now;
    const u = ctx.user ? accounts.findUserById(ctx.user.id) : null, official = Boolean(u && inOffice(u)) || u?.role === "superadmin";
    const work = Boolean(ctx.user && official && userCanUseModule(ctx.user, "nga"));
    return {
      edition: EDITION, editions: EARLIER_EDITIONS, today: now, on,
      clauses: bylawsOn(on), suspended: suspensionsOn(listChanges(), on).map((c) => ({ id: c.id, clause: c.clause, until: c.until!, no: c.no, book: c.book })),
      changes: listChanges().filter((c) => official || c.state === "passed").map((c) => ({ ...row(c), log: official ? c.log : [] })).reverse(),
      may: { work, correct: corrects(u) },
      councils: work ? listCouncils().map((c) => ({ name: councilName(c), status: councilProfile(c.institute).status })) : [],
    };
  }),
  pdf: publicProcedure.input(z.object({ on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() })).query(async ({ input }) => `data:application/pdf;base64,${(await bylawsPdf(input.on && input.on < today() ? input.on : today())).toString("base64")}`),

  propose: assembly.input(proposalInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), list = latestBylaws(), about = clauseOf(list, input.clause);
    const councils = input.from === "councils" ? input.councils.map((n) => { const c = councilFor(n); if (!c) throw fail("BAD_REQUEST", `${n} is not on the list of councils.`); return c; }) : [];
    if (input.kind !== "suspend") for (const c of councils) { const s = councilProfile(c.institute).status; if (s && s !== "permanent") throw fail("BAD_REQUEST", `${councilName(c)} is not a Permanent Local Council, so it can't propose a change (17.2.1).`); }
    if (input.kind === "suspend" && !maySuspend(about)) throw fail("BAD_REQUEST", "The rules on suspension can't be suspended (17.3.3 d).");
    if (input.kind === "amend" && input.text === about.text && input.no === about.no) throw fail("BAD_REQUEST", "Nothing was changed in the text.");
    const keeps = input.kind === "remove" || input.kind === "suspend";
    if (!keeps) freeNumber(list, about.book, input.no, input.kind === "amend" ? about.id : undefined);
    const also = input.kind === "remove" ? inside(list, about) : input.kind === "add" ? input.paragraphs.map((text, i) => ({ no: `${input.no}.${i + 1}`, text })) : [];
    if (input.kind === "add") for (const p of also) freeNumber(list, about.book, p.no);
    const c = addChange({
      ...(also.length ? { also } : {}), kind: input.kind, clause: about.id, book: about.book, no: keeps ? about.no : input.no, text: keeps ? "" : input.text, before: input.kind === "add" ? null : { no: about.no, text: about.text },
      reason: input.reason, from: input.from, councils: councils.map(councilName), meeting: input.meeting, meetingOn: input.meetingOn,
      state: "proposed", votes: null, decidedOn: null, startsOn: null, until: null, sentOn: null, adopted: null, adoptedOn: null, log: [{ at: new Date().toISOString(), by, what: "Proposal recorded" }],
    });
    log(u, "proposed", c);
    return { id: c.id, late: isLate(c, today()) };
  }),

  /** Records the vote. With two thirds in favour the text changes by itself from the first day. */
  vote: assembly.input(voteInput).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id), c = find(input.id);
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
  withdraw: assembly.input(z.object({ id })).mutation(({ ctx, input }) => {
    const { u, by } = who(ctx.user!.id);
    if (find(input.id).state !== "proposed") throw fail("CONFLICT", "Only an open proposal can be withdrawn.");
    log(u, "withdrawn", updateChange(input.id, { state: "withdrawn" }, by, "Withdrawn"));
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
