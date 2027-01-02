/** Funding requests of officials and councils: who decides follows the amount, and nobody decides on their own request. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { carried } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import { isCouncilBoard } from "@shared/councilAccess";
import { answerBy, fundingInput, LEVEL_IDS, levelFor, LEVELS, pkr, type Level } from "@shared/funding";
import { accountTypeOf } from "@shared/officialPositions";
import { inOffice } from "@shared/registry";
import { officialProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { tell } from "./departureRouter";
import { nameOf, positionOf, today } from "./registryRouter";
import { currentTerm } from "./services/councilVacancyService";
import { addFunding, declare, findFunding, listDeclarations, listFunding, updateFunding, type Funding } from "./services/fundingService";
import { councilFor, councilName } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";

import { testPeriod } from "./services/registryService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive(), files = z.array(evidenceFile).max(5, "Add at most five files").default([]);
const why = z.string().trim().min(10, "Write the reason; it is kept for the minutes").max(2000);
const signedIn = officialProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  if (!me || !(inOffice(me) || me.role === "superadmin")) throw fail("FORBIDDEN", "Funding requests are for officials in office.");
  return next({ ctx: { ...ctx, me } });
});

const holds = (u: User, position: string) => inOffice(u) && u.officialPosition === position;
const stands = (u: User) => u.role === "superadmin" && testPeriod();
const group = (u: User) => (inOffice(u) ? accountTypeOf(u.officialPosition)?.id : undefined);
/** The EBTO and the Supervising Council follow all money (guidelines 4.3). */
const followsAll = (u: User) => u.role === "superadmin" || ["national-eb", "national-to", "supco"].includes(group(u) ?? "");
const councilOf = (u: User) => (isCouncilBoard(u) ? councilFor(u.localCouncil)?.institute ?? null : null);
const sees = (r: Funding, u: User) => r.by.id === u.id || followsAll(u) || (r.by.council !== null && councilOf(u) === r.by.council);
const out = (r: Funding, u: User) => r.by.id === u.id || r.recused.includes(u.id);

/** Board members who may still take part. */
const board = (r: Funding) => accounts.listOfficials().map((o) => accounts.findUserById(o.id)!).filter((u) => group(u) === "national-eb" && !out(r, u));
/** The office that decides now: the lowest for this amount, or the next one up when that official is part of it. */
function levelNow(r: Pick<Funding, "amount" | "level" | "by" | "recused">): Level {
  const people = accounts.listOfficials().map((o) => accounts.findUserById(o.id)!);
  for (const l of LEVEL_IDS.slice(LEVEL_IDS.indexOf(r.level))) {
    if (l === "eb") return l;
    const own = people.filter((u) => holds(u, l));
    if (!own.length || own.some((u) => u.id !== r.by.id && !r.recused.includes(u.id))) return l;
  }
  return "eb";
}
const quorum = (r: Funding) => Math.max(1, Math.ceil(board(r).length / 2));
const may = (r: Funding, u: User) => {
  const level = levelNow(r), asked = r.state === "asked", free = !out(r, u);
  return {
    decide: asked && free && level !== "eb" && (holds(u, level) || stands(u)),
    vote: asked && free && level === "eb" && board(r).some((b) => b.id === u.id),
    close: asked && free && level === "eb" && (holds(u, "vpf") || holds(u, "president") || holds(u, "supco") || stands(u)),
    emergency: asked && free && holds(u, "supco"),
    recuse: asked && free && ["national-eb", "supco"].includes(group(u) ?? ""),
    release: r.state === "approved" ? (["president", "vpf"] as const).filter((p) => !r.release[p] && (holds(u, p) || stands(u))) : [],
    pay: r.state === "approved" && Boolean(r.release.president && r.release.vpf) && (holds(u, "vpf") || stands(u)),
    receipts: r.state === "paid" && r.by.id === u.id,
    withdraw: asked && r.by.id === u.id,
  };
};
const open = (n: number, u: User) => { const r = findFunding(n); if (!r || !sees(r, u)) throw fail("NOT_FOUND", "This request is no longer there, or you can't open it."); return r; };
const log = (u: User, action: string, r: Funding) => void logAuditForUser(u, `funding.${action}`, { category: "finance", entityType: "funding_request", entityId: r.id, after: { title: r.title, amount: r.amount, state: r.state } });
const sign = (u: User, position?: "president" | "vpf") => `${nameOf(u)}, ${positionOf(u)}${position && !holds(u, position) ? `, for the ${LEVELS[position]} in the test period` : ""}`;
const tallyOf = (r: Funding) => r.votes.filter((v) => !r.recused.includes(v.userId)).reduce((t, v) => ({ ...t, [v.choice]: t[v.choice] + 1 }), { for: 0, against: 0, abstain: 0 });
function settle(r: Funding, me: User, ok: boolean, level: Level | "supco", reason: string, tally: string | null): void {
  const by = sign(me, level === "vpf" || level === "president" ? level : undefined);
  const now = updateFunding(r.id, { state: ok ? "approved" : "refused", decision: { ok, level, by, why: reason, on: today(), tally } }, by, `${ok ? "Approved" : "Not approved"}${tally ? `, ${tally}` : ""}`);
  log(me, ok ? "approved" : "refused", now);
  tell(me, [r.by.id], ok ? "Your funding request was approved" : "Your funding request was not approved", `${r.title}, ${pkr(r.amount)}. ${reason}`);
}
/** What waits for this person, for the home page. */
export function fundingWaiting(userId: number): number {
  const u = accounts.findUserById(userId);
  return u ? listFunding().filter((r) => { const m = may(r, u); return m.decide || (m.vote && !r.votes.some((v) => v.userId === u.id)) || m.release.length > 0 || m.pay || m.receipts; }).length : 0;
}
const readsDeclarations = (u: User) => u.role === "superadmin" || ["vpf", "president", "supco"].some((p) => holds(u, p));

export const fundingRouter = router({
  home: signedIn.query(({ ctx: { me } }) => ({
    today: today(), term: currentTerm(), me: me.id, mayAsk: inOffice(me),
    council: councilOf(me) ? councilName(councilFor(councilOf(me))!) : null,
    requests: listFunding().filter((r) => sees(r, me)).map((r) => {
      const council = r.by.council ? councilFor(r.by.council) : null, t = tallyOf(r);
      return { ...r, files: r.files.map((f) => f.name), receipts: r.receipts.map((f) => f.name), votes: undefined, recused: r.recused.length, myVote: r.votes.find((v) => v.userId === me.id)?.choice ?? null, tally: t, voted: t.for + t.against + t.abstain, quorum: quorum(r), of: board(r).length, level: r.state === "asked" ? levelNow(r) : r.level, council: council ? councilName(council) : "", answerBy: answerBy(r.askedOn), may: may(r, me) };
    }),
    declaration: inOffice(me) ? listDeclarations().find((d) => d.userId === me.id && d.term === currentTerm()) ?? null : null,
    declarations: readsDeclarations(me) ? listDeclarations().filter((d) => d.term === currentTerm()) : null,
  })),
  ask: signedIn.input(fundingInput.extend({ files })).mutation(async ({ ctx: { me }, input: { files: uploads, ...input } }) => {
    if (!inOffice(me)) throw fail("FORBIDDEN", "Only officials in office can ask for funding.");
    const late = input.neededOn < today();
    if (late && input.exception.length < 20) throw fail("BAD_REQUEST", "Money that was already spent is normally not considered (guidelines 4.9). Explain why this is an exception, in at least 20 characters.");
    const saved = uploads.length ? await saveEvidence(uploads) : [], by = sign(me);
    const r = addFunding({ ...input, exception: late ? input.exception : "", state: "asked", level: levelFor(input.amount, late), askedOn: today(), by: { id: me.id, name: nameOf(me), position: positionOf(me), council: councilOf(me) }, files: saved, receipts: [], recused: [], votes: [], decision: null, release: { president: null, vpf: null }, payment: null, spent: null, log: [{ at: new Date().toISOString(), by, what: "Request sent" }] });
    log(me, "asked", r);
    return { id: r.id };
  }),
  withdraw: signedIn.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).withdraw) throw fail("BAD_REQUEST", "This request can't be withdrawn any more.");
    log(me, "withdrawn", updateFunding(r.id, { state: "withdrawn" }, sign(me), "Withdrawn"));
  }),
  decide: signedIn.input(z.object({ id, ok: z.boolean(), why })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me), level = levelNow(r);
    if (!may(r, me).decide) throw fail("FORBIDDEN", "This request is not waiting for your decision.");
    settle(r, me, input.ok, level, input.why, null);
  }),
  vote: signedIn.input(z.object({ id, choice: z.enum(["for", "against", "abstain"]) })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).vote) throw fail("FORBIDDEN", "You can't vote on this request.");
    updateFunding(r.id, { votes: [...r.votes.filter((v) => v.userId !== me.id), { userId: me.id, name: nameOf(me), choice: input.choice }] }, sign(me), "Voted");
  }),
  /** Ends the board's vote; the reason goes into the minutes (4.7). */
  close: signedIn.input(z.object({ id, why })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me), t = tallyOf(r), n = t.for + t.against + t.abstain;
    if (!may(r, me).close) throw fail("FORBIDDEN", "You can't end this vote.");
    if (n < quorum(r)) throw fail("BAD_REQUEST", `${n} of ${board(r).length} board members have voted. At least ${quorum(r)} are needed.`);
    const ok = t.for > 0 && carried(t);
    settle(r, me, ok, "eb", input.why, `${t.for} in favour, ${t.against} against, ${t.abstain} abstained`);
    return { ok };
  }),
  /** The Supervising Council in an emergency (15.4.6). */
  emergency: signedIn.input(z.object({ id, why })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).emergency) throw fail("FORBIDDEN", "Only the Supervising Council approves in an emergency.");
    settle(r, me, true, "supco", input.why, null);
  }),
  recuse: signedIn.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).recuse) throw fail("BAD_REQUEST", "This is not open for you.");
    log(me, "recused", updateFunding(r.id, { recused: [...r.recused, me.id], votes: r.votes.filter((v) => v.userId !== me.id) }, sign(me), "Declared an interest and takes no part"));
  }),
  release: signedIn.input(z.object({ id, as: z.enum(["president", "vpf"]) })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).release.includes(input.as)) throw fail("FORBIDDEN", "This is not waiting for you.");
    log(me, "released", updateFunding(r.id, { release: { ...r.release, [input.as]: sign(me, input.as) } }, sign(me, input.as), "Agreed to the withdrawal"));
  }),
  pay: signedIn.input(z.object({ id, on: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/, "Choose the day"), note: z.string().trim().min(3, "Write how it was paid, for example the transaction number").max(300) })).mutation(({ ctx: { me }, input }) => {
    const r = open(input.id, me);
    if (!may(r, me).pay) throw fail("FORBIDDEN", "The President and the VPF both agree to the withdrawal first.");
    if (input.on > today() || input.on < r.decision!.on) throw fail("BAD_REQUEST", "The payment is between the day of the decision and today.");
    log(me, "paid", updateFunding(r.id, { state: "paid", payment: { on: input.on, note: input.note } }, sign(me, "vpf"), `Paid on ${showPartialDate(input.on)}`));
    tell(me, [r.by.id], "Your funding was paid", `${r.title}, ${pkr(r.amount)}. Add the receipts in the portal once the money is spent.`);
  }),
  receipts: signedIn.input(z.object({ id, spent: z.number().int("Write whole rupees").min(0).max(100_000_000), files: z.array(evidenceFile).min(1, "Add the receipts").max(5, "Add at most five files") })).mutation(async ({ ctx: { me }, input }) => {
    if (!may(open(input.id, me), me).receipts) throw fail("FORBIDDEN", "Receipts come from the person who asked, after the payment.");
    const saved = await saveEvidence(input.files), r = open(input.id, me);
    log(me, "receipts", updateFunding(r.id, { state: "done", spent: input.spent, receipts: [...r.receipts, ...saved] }, sign(me), `Receipts added for ${pkr(input.spent)}`));
  }),
  file: signedIn.input(z.object({ id, receipt: z.boolean(), index: z.number().int().min(0) })).mutation(async ({ ctx: { me }, input }) => {
    const r = open(input.id, me), f = (input.receipt ? r.receipts : r.files)[input.index], data = f && (await readEvidence(f.key));
    if (!data) throw fail("NOT_FOUND", "This file is no longer there.");
    return data;
  }),
  declare: signedIn.input(z.object({ text: z.string().trim().max(3000) })).mutation(({ ctx: { me }, input }) => {
    if (!inOffice(me)) throw fail("FORBIDDEN", "Declarations are for officials in office.");
    declare({ userId: me.id, name: nameOf(me), position: positionOf(me), term: currentTerm(), text: input.text, on: today() });
  }),
});
