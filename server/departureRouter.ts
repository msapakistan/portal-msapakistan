/** Resignations, removals and votes of no confidence: asking, deciding in the order of the bylaws, and what follows. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { councilPostOf } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { addDays, decisionInput, isOpen, NOTICE_DAYS, reasonsFor, removalInput, resignInput, sessionInput, STEPS, stepsOf, twoThirds, voncInput, WARNING_DAYS, type Choice, type Departure, type Seat, type Step, type Tally } from "@shared/departures";
import { accountTypeOf } from "@shared/officialPositions";
import { inOffice } from "@shared/registry";
import { pakistanDay } from "@shared/letterTerms";
import { acceptsApplications } from "@shared/opportunities";
import { protectedProcedure, router } from "./_core/trpc";
import { automaticEmails } from "./services/testPhase";
import { logAuditForUser } from "./config/auditService";
import { nameOf, positionOf, today } from "./registryRouter";
import { endHolder } from "./services/councilVacancyService";
import * as store from "./services/departureService";
import { sendOfficialMail } from "./services/emailService";
import { councilFor, councilName, councilProfile, councilTest } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";
import { addNationalOfficials, findNationalOfficial, updateNationalOfficial } from "./services/nationalOfficialService";
import { addOpportunity, listOpportunities } from "./services/opportunityService";
import { testPeriod } from "./services/registryService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive();
const files = z.array(evidenceFile).max(5, "Add at most five files").default([]);
const signedIn = protectedProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  if (!me) throw fail("NOT_FOUND", "We could not find your account.");
  settle();
  return next({ ctx: { ...ctx, me } });
});

const holds = (u: User, position: string) => inOffice(u) && u.officialPosition === position;
const stands = (u: User) => u.role === "superadmin" && testPeriod();
const isSubject = (c: Departure, u: User) => c.seat.userIds.includes(u.id);
/** The offices that follow every case. */
const office = (u: User) => ["vpi", "president", "supco"].some((p) => holds(u, p)) || u.role === "superadmin";
const headOf = (u: User) => holds(u, "lc-president") || holds(u, "ci-coordinator");
const mayVoteAsCouncil = (institute: string) => ["permanent", "temporary"].includes(councilProfile(institute).status ?? "");
const nationalHolds = (s: Seat) => { const p = s.scope === "national" ? councilPostOf(s.title) : null; return p === "vpi" || p === "president" ? p : null; };
const steps = (c: Departure) => stepsOf(c.kind, c.seat.scope, nationalHolds(c.seat));

/** Who votes: the EBTO on a removal, LC Presidents with voting rights on no confidence. One vote each, never the person concerned. */
function voters(c: Departure): Array<{ key: string; userId: number }> {
  const all = accounts.listOfficials().map((o) => accounts.findUserById(o.id)!).filter((u) => inOffice(u) && !isSubject(c, u));
  if (c.kind !== "vonc") return all.filter((u) => ["national-eb", "national-to"].includes(accountTypeOf(u.officialPosition)?.id ?? "")).map((u) => ({ key: `u${u.id}`, userId: u.id }));
  const found = new Map<string, number>();
  for (const u of all) if (u.officialPosition === "lc-president") { const council = councilFor(u.localCouncil); if (council && mayVoteAsCouncil(council.institute) && !found.has(council.institute)) found.set(council.institute, u.id); }
  return Array.from(found).map(([key, userId]) => ({ key, userId }));
}
const tally = (c: Departure): Tally => c.votes.reduce((t, v) => ({ ...t, [v.choice]: t[v.choice] + 1 }), { for: 0, against: 0, abstain: 0 });

function mayDecide(c: Departure, u: User): boolean {
  if ((c.state !== "vpi" && c.state !== "president" && c.state !== "supco") || isSubject(c, u)) return false;
  // Whoever brought the complaint can't also judge it (11.11.6).
  if (c.state === "supco" && c.kind === "removal" && c.by.id === u.id) return false;
  return holds(u, c.state) || stands(u);
}
/** A written warning comes at least seven days before a removal from a council. */
const earliest = (c: Departure) => (c.kind === "removal" && c.seat.scope !== "national" ? addDays(pakistanDay(new Date(c.at)), WARNING_DAYS) : null);
const mayClose = (c: Departure, u: User) => c.state === "vote" && !isSubject(c, u) && (holds(u, "supco") || stands(u));
const mayBack = (c: Departure, u: User) => c.state === "backing" && holds(u, "lc-president") && !isSubject(c, u) && !c.backers.some((b) => b.institute === councilFor(u.localCouncil)?.institute);
/** The person hears of a complaint when it goes to the Supervising Council, and of a removal from a council at once. */
const told = (c: Departure) => c.kind === "resignation" || c.seat.scope !== "national" || c.state !== steps(c)[0];
function sees(c: Departure, u: User): boolean {
  if (isSubject(c, u)) return told(c);
  return office(u) || c.by.id === u.id || c.backers.some((b) => b.institute === councilFor(u.localCouncil)?.institute && headOf(u)) || mayBack(c, u) ||
    (c.seat.institute !== null && inOffice(u) && ["lc-president", "ci-coordinator", "lc-vpi"].includes(u.officialPosition ?? "") && councilFor(u.localCouncil)?.institute === c.seat.institute) ||
    (c.decisions.some((d) => d.step === "supco" && d.ok) && voters(c).some((v) => v.userId === u.id));
}
function open(n: number, u: User): Departure {
  const c = store.findDeparture(n);
  if (!c || !sees(c, u)) throw fail("NOT_FOUND", "This case is no longer there, or you can't open it.");
  return c;
}
const where = (s: Seat) => `${s.title}, ${s.council || "MSA-Pakistan"}`;
const log = (u: User, action: string, c: Departure, more: object = {}) =>
  void logAuditForUser(u, `departure.${action}`, { category: "admin", entityType: "departure", entityId: c.id, after: { kind: c.kind, name: c.seat.name, seat: where(c.seat), state: c.state, ...more } });
/** In the portal for members, and by email for official accounts. */
export function tell(me: User, userIds: number[], title: string, body: string): void {
  const people = userIds.map((i) => accounts.findUserById(i)).filter((u): u is User => Boolean(u)), members = people.filter((u) => (u.role ?? "user") === "user");
  if (members.length) sendNotice({ name: nameOf(me) }, { title, body, userIds: members.map((u) => u.id), email: automaticEmails() });
  else if (automaticEmails()) for (const u of people) if (u.email) void sendOfficialMail({ from: { name: nameOf(me), email: me.email ?? null }, to: u.email, subject: title, text: body, link: null, file: null, heading: title }).catch(() => undefined);
}

/** Puts the end of the time in office into effect: the lists, the official account, the free position and the members' notice. */
function leave(c: Departure): void {
  const { seat } = c, until = c.lastDay ?? today();
  if (seat.institute && seat.post) {
    const council = councilFor(seat.institute);
    if (council) endHolder(council, seat.term, seat.post, seat.name, until);
  } else {
    const row = seat.officialId ? findNationalOfficial(seat.officialId) : undefined;
    if (row) { const { id: n, ...official } = row; updateNationalOfficial(n, { ...official, until }); }
    else if (!seat.officialId) addNationalOfficials([{ term: seat.term, group: store.groupOf(seat), name: seat.name, position: seat.title, council: "", note: "", until }]);
  }
  // Only the account of this seat is closed; the member account stays as it is.
  for (const n of seat.userIds) {
    const u = accounts.findUserById(n), local = accountTypeOf(u?.officialPosition)?.id?.startsWith("lc-") || u?.officialPosition === "ci-coordinator";
    if (u && (u.role === "official" || u.role === "admin") && local === (seat.scope !== "national")) accounts.updateOfficial(n, { active: false });
  }
  if (c.reopen && seat.institute) {
    const council = councilFor(seat.institute)!, on = today();
    const there = listOpportunities().some((o) => o.type === "council" && o.term === seat.term && acceptsApplications(o, on) && (!o.council || councilFor(o.council)?.institute === council.institute));
    if (!there) addOpportunity({ title: `${seat.title}, ${councilName(council)}`.slice(0, 200), type: "council", description: `The position of ${seat.title} is open for the rest of the term ${seat.term}. Apply with your motivation and your plan for the position.`, requirements: "An active member of this local council", council: councilName(council), places: 1, deadline: addDays(on, 14), link: null, cvNeeded: true, status: "open", term: seat.term }, "National Office");
  }
  const ours = seat.institute ? councilTest(seat.institute) : () => true;
  const readers = accounts.membersWithCouncil().filter((m) => m.status === "Active" && ours(m.localCouncil) && !seat.userIds.includes(m.id)).map((m) => m.id);
  const body = c.kind === "resignation" ? `${seat.name} has resigned as ${where(seat)}. Their last day was ${showPartialDate(until)}.` : `The position of ${where(seat)} is free since ${showPartialDate(until)}.`;
  if (readers.length) sendNotice({ name: "National Office" }, { title: `${seat.title}: change of official`.slice(0, 200), body: `${body}${c.reopen && seat.institute ? " Members of the council can apply under Opportunities." : ""}`, userIds: readers, email: false });
  store.updateDeparture(c.id, { state: "ended", lastDay: until, endedAt: new Date().toISOString() });
}
/** Resignations take effect after the last day. */
export function settle(): void {
  for (const c of store.listDepartures()) if (c.state === "approved" && c.lastDay && c.lastDay < today()) leave(c);
}
function approve(c: Departure, me: User): void {
  const last = c.kind === "resignation" ? c.lastDay! : today();
  const now = store.updateDeparture(c.id, { state: "approved", lastDay: last });
  tell(me, now.seat.userIds, c.kind === "resignation" ? "Your resignation was accepted" : "Your time in office has ended",
    `${c.kind === "resignation" ? `Your last day as ${where(c.seat)} is ${showPartialDate(last)}. Thank you for your service.` : `You no longer serve as ${where(c.seat)}.`} Please hand over your work and files, and return any MSA-Pakistan funds you have not used.`);
  if (c.kind !== "resignation" || last < today()) leave(now);
}

function seatFor(key: string): Seat {
  const s = store.seats().find((x) => x.key === key);
  if (!s) throw fail("NOT_FOUND", "This person is no longer on the list of officials. Reload the page.");
  if (store.listDepartures().some((c) => (isOpen(c.state) || c.state === "approved") && c.seat.key === key)) throw fail("CONFLICT", "A resignation or removal of this official is already under way.");
  return s;
}
/** Whose removal this person may ask for. */
function mayAsk(u: User, s: Seat): boolean {
  if (s.userIds.includes(u.id)) return false;
  if (["vpi", "president", "supco"].some((p) => holds(u, p)) || u.role === "superadmin") return true;
  if (!inOffice(u)) return false;
  if (s.scope === "national") return Boolean(u.officialPosition);
  if (councilFor(u.localCouncil)?.institute !== s.institute) return false;
  return u.officialPosition === "lc-vpi" || (s.scope === "council" && headOf(u));
}
const inEbto = (s: Seat) => s.scope === "national" && s.group !== "Other";
const begin = async (me: User, more: Pick<Departure, "kind" | "seat" | "text"> & Partial<Departure>, uploads: Array<{ name: string; data: string }>): Promise<Departure> => {
  const saved = uploads.length ? await saveEvidence(uploads) : [];
  // Again after the upload, so that two requests can't both go through.
  seatFor(more.seat.key);
  const c = store.addDeparture({ reasons: [], handover: "", by: { id: me.id, name: nameOf(me), position: positionOf(me) }, at: new Date().toISOString(), lastDay: null, reopen: true, backers: [], answer: null, decisions: [], votes: [], voteUntil: null, state: stepsOf(more.kind, more.seat.scope, nationalHolds(more.seat))[0], endedAt: null, session: null, ...more, files: saved });
  log(me, "started", c);
  return c;
};

const view = (c: Departure, me: User) => {
  const subject = isSubject(c, me), own = c.by.id === me.id, staff = office(me) && !subject, list = c.state === "vote" ? voters(c) : [], mine = list.find((v) => v.userId === me.id);
  const hidden = subject && c.kind !== "resignation" && c.seat.scope === "national";
  const from = earliest(c), voted = c.votes.length;
  return {
    id: c.id, kind: c.kind, scope: c.seat.scope, name: c.seat.name, seat: where(c.seat), term: c.seat.term, state: c.state, reasons: c.reasons, text: c.text, handover: c.handover, at: c.at,
    by: hidden ? null : `${c.by.name}, ${c.by.position}`, subject, lastDay: c.lastDay, reopen: c.reopen, files: hidden ? [] : c.files.map((f) => f.name),
    answer: c.answer && { text: c.answer.text, at: c.answer.at, files: c.answer.files.map((f) => f.name) },
    backers: hidden ? [] : c.backers.map((b) => b.council), decisions: c.decisions.map((d) => ({ ...d, label: STEPS[d.step] })),
    earliest: c.state === "vpi" && from && from > today() ? from : null, voteUntil: c.state === "vote" ? c.voteUntil : null, turnout: list.length ? { voted, of: list.length } : null,
    voted: mine ? c.votes.find((v) => v.key === mine.key)?.choice ?? null : null, next: steps(c)[steps(c).indexOf(c.state as Step) + 1] ?? null,
    session: c.session, needsSession: c.kind === "removal" && c.seat.scope === "national" && c.state === "ended" && !c.session ? addDays(pakistanDay(new Date(c.endedAt!)), 7) : null,
    may: {
      decide: mayDecide(c, me), standIn: mayDecide(c, me) && !holds(me, c.state), back: mayBack(c, me), explain: subject && c.kind !== "resignation" && isOpen(c.state) && !c.answer, vote: Boolean(mine),
      close: mayClose(c, me) && (voted >= list.length || (c.voteUntil ?? "") < today()), withdraw: own && isOpen(c.state) && !c.decisions.length,
      session: staff && c.kind === "removal" && c.seat.scope === "national" && c.state === "ended" && !c.session,
    },
  };
};
const waitsFor = (c: Departure, me: User): boolean => {
  const may = view(c, me).may;
  return (may.decide && !may.standIn && !(earliest(c) && earliest(c)! > today())) || may.explain || may.close || may.back || (may.vote && !view(c, me).voted) || (may.session && holds(me, "supco"));
};
/** For "Needs your attention" on the home page. */
export const departuresWaiting = (me: User): number => store.listDepartures().filter((c) => (isOpen(c.state) || (c.state === "ended" && c.seat.scope === "national" && !c.session)) && sees(c, me) && waitsFor(c, me)).length;

export const departureRouter = router({
  home: signedIn.query(({ ctx: { me } }) => {
    const all = store.seats(), busy = new Set(store.listDepartures().filter((c) => isOpen(c.state) || c.state === "approved").map((c) => c.seat.key));
    return {
      today: today(), firstDay: addDays(today(), NOTICE_DAYS),
      mine: all.filter((s) => s.userIds.includes(me.id)).map((s) => ({ key: s.key, seat: where(s), term: s.term, busy: busy.has(s.key) })),
      people: all.filter((s) => !busy.has(s.key) && mayAsk(me, s)).map((s) => ({ key: s.key, name: s.name, seat: where(s), scope: s.scope, reasons: reasonsFor(s.scope) })),
      vonc: holds(me, "lc-president") ? all.filter((s) => inEbto(s) && !busy.has(s.key) && !s.userIds.includes(me.id)).map((s) => ({ key: s.key, name: s.name, seat: where(s) })) : [],
      cases: store.listDepartures().filter((c) => sees(c, me)).map((c) => view(c, me)),
    };
  }),
  concernsMe: signedIn.query(({ ctx: { me } }) => store.listDepartures().some((c) => sees(c, me)) || store.seats().some((s) => s.userIds.includes(me.id))),
  resign: signedIn.input(resignInput.extend({ files })).mutation(async ({ ctx: { me }, input }) => {
    const seat = seatFor(input.key);
    if (!seat.userIds.includes(me.id)) throw fail("FORBIDDEN", "You can only resign from your own position.");
    if (input.lastDay < addDays(today(), NOTICE_DAYS)) throw fail("BAD_REQUEST", "The bylaws ask for at least two weeks' notice. Choose a later last day.");
    await begin(me, { kind: "resignation", seat, text: input.text, handover: input.handover, lastDay: input.lastDay }, input.files);
  }),
  ask: signedIn.input(removalInput.extend({ files })).mutation(async ({ ctx: { me }, input }) => {
    const seat = seatFor(input.key);
    if (!mayAsk(me, seat)) throw fail("FORBIDDEN", "You can't ask for the removal of this official.");
    if (input.reasons.some((r) => !reasonsFor(seat.scope).includes(r))) throw fail("BAD_REQUEST", "This reason does not apply to this position.");
    const c = await begin(me, { kind: "removal", seat, reasons: input.reasons, text: input.text, reopen: input.reopen }, input.files);
    if (told(c)) tell(me, seat.userIds, "Written warning about your position", `Your removal as ${where(seat)} was requested. Open Resignations and removals in the portal to read the reasons and give your explanation. No decision is made before ${showPartialDate(earliest(c))}.`);
  }),
  /** Three LC Presidents together (11.13.1). */
  noConfidence: signedIn.input(voncInput).mutation(async ({ ctx: { me }, input }) => {
    const council = councilFor(me.localCouncil), seat = seatFor(input.key);
    if (!holds(me, "lc-president") || !council) throw fail("FORBIDDEN", "Only LC Presidents can start a vote of no confidence.");
    if (!inEbto(seat) || seat.userIds.includes(me.id)) throw fail("BAD_REQUEST", "A vote of no confidence is about a member of the EBTO or the Supervising Council.");
    await begin(me, { kind: "vonc", seat, text: input.text, backers: [{ institute: council.institute, council: councilName(council), name: nameOf(me) }] }, []);
  }),
  back: signedIn.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const c = open(input.id, me), council = councilFor(me.localCouncil);
    if (!mayBack(c, me) || !council) throw fail("BAD_REQUEST", "Your council can't support this motion any more.");
    const backers = [...c.backers, { institute: council.institute, council: councilName(council), name: nameOf(me) }], now = store.updateDeparture(c.id, { backers, ...(backers.length >= 3 && { state: "supco" }) });
    log(me, "backed", now);
  }),
  explain: signedIn.input(z.object({ id, text: z.string().trim().min(10, "Write your explanation").max(5000), files })).mutation(async ({ ctx: { me }, input }) => {
    if (!view(open(input.id, me), me).may.explain) throw fail("BAD_REQUEST", "This can't be answered any more.");
    const saved = input.files.length ? await saveEvidence(input.files) : [];
    log(me, "explained", store.updateDeparture(input.id, { answer: { text: input.text, files: saved, at: new Date().toISOString() } }));
  }),
  decide: signedIn.input(decisionInput).mutation(({ ctx: { me }, input }) => {
    const c = open(input.id, me), step = c.state as Step, next = steps(c)[steps(c).indexOf(step) + 1];
    if (!mayDecide(c, me)) throw fail("FORBIDDEN", "This case is not waiting for your decision.");
    if (input.ok && step === "vpi" && earliest(c) && earliest(c)! > today()) throw fail("BAD_REQUEST", `The person has seven days to explain. You can accept this from ${showPartialDate(earliest(c))}.`);
    if (input.ok && next === "vote") {
      if (c.kind === "removal" && input.note.length < 20) throw fail("BAD_REQUEST", "Write the report of the investigation. The EBTO reads it before voting.");
      if (!input.voteUntil || input.voteUntil < today()) throw fail("BAD_REQUEST", "Choose the last day of the vote.");
    }
    const decisions = [...c.decisions, { step, ok: input.ok, by: `${nameOf(me)}${holds(me, step) ? "" : ` for the ${step === "supco" ? "Supervising Council" : step === "vpi" ? "VPI" : "President"}, in the test period`}`, note: input.note, at: new Date().toISOString() }];
    const now = store.updateDeparture(c.id, { decisions, ...(!input.ok ? { state: "refused" } : next ? { state: next, ...(next === "vote" && { voteUntil: input.voteUntil }) } : {}) });
    log(me, input.ok ? "accepted" : "refused", now, { step, note: input.note, standIn: !holds(me, step) });
    if (!input.ok) { if (told(c)) tell(me, c.seat.userIds, c.kind === "resignation" ? "Your resignation was not accepted" : "The request about your position was not accepted", `${where(c.seat)}. ${input.note}`); tell(me, [c.by.id].filter((i) => !c.seat.userIds.includes(i)), "Your request was not accepted", `${c.seat.name}, ${where(c.seat)}. ${input.note}`); }
    else if (!next) approve(now, me);
    else if (!told(c) && told(now)) tell(me, c.seat.userIds, "A complaint about your office", `A complaint about you as ${where(c.seat)} was sent to the Supervising Council. Open Resignations and removals in the portal to read it and give your explanation.`);
  }),
  vote: signedIn.input(z.object({ id, choice: z.enum(["for", "against", "abstain"]) })).mutation(({ ctx: { me }, input }) => {
    const c = open(input.id, me), mine = c.state === "vote" ? voters(c).find((v) => v.userId === me.id) : undefined;
    if (!mine || (c.voteUntil ?? "") < today()) throw fail("BAD_REQUEST", "This vote is not open for you.");
    store.updateDeparture(c.id, { votes: [...c.votes.filter((v) => v.key !== mine.key), { key: mine.key, choice: input.choice as Choice }] });
    log(me, "voted", c);
  }),
  close: signedIn.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const c = open(input.id, me);
    if (!view(c, me).may.close) throw fail("BAD_REQUEST", "The vote can be closed when everybody has voted or its last day has passed.");
    const t = tally(c), ok = twoThirds(t);
    const now = store.updateDeparture(c.id, { decisions: [...c.decisions, { step: "vote", ok, by: nameOf(me), note: "", at: new Date().toISOString(), tally: t, of: voters(c).length }], ...(!ok && { state: "refused" }) });
    log(me, "vote_closed", now, { ...t });
    if (ok) approve(now, me); else tell(me, c.seat.userIds, "You stay in office", `The vote about ${where(c.seat)} did not reach two thirds.`);
    return { ok, ...t };
  }),
  withdraw: signedIn.input(z.object({ id })).mutation(({ ctx: { me }, input }) => {
    const c = open(input.id, me);
    if (!view(c, me).may.withdraw) throw fail("BAD_REQUEST", "This was decided already, so it can't be taken back.");
    log(me, "withdrawn", store.updateDeparture(c.id, { state: "withdrawn" }));
    if (c.kind !== "resignation" && told(c)) tell(me, c.seat.userIds, "The request about your position was taken back", `${where(c.seat)}.`);
  }),
  /** The Presidents' Session that hears the report within a week (11.11.8). */
  session: signedIn.input(sessionInput).mutation(({ ctx: { me }, input: { id: n, ...session } }) => {
    const c = open(n, me);
    if (!view(c, me).may.session) throw fail("BAD_REQUEST", "There is no session to record for this case.");
    if (session.on > today()) throw fail("BAD_REQUEST", "Record the session after it took place.");
    log(me, "session_recorded", store.updateDeparture(c.id, { session }), session);
  }),
  file: signedIn.input(z.object({ id, answer: z.boolean(), index: z.number().int().min(0).max(4) })).mutation(async ({ ctx: { me }, input }) => {
    const c = open(input.id, me), f = input.answer ? c.answer?.files[input.index] : view(c, me).files.length ? c.files[input.index] : undefined, data = f && (await readEvidence(f.key));
    if (!f || !data) throw fail("NOT_FOUND", "The file could not be found.");
    return { name: f.name, data };
  }),
});
