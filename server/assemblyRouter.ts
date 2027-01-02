/** Registration for an NGA or SGA: the call to members, the observer form, the council's answer, and the desk of the Organizing Committee. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { boardsNeeded, callInput, committeeInput, isOpen, MAX_PACKAGE_FILES, memberInput, OBSERVER_KINDS, observerInput, OC_POSITION, packageFits, packageInput, packageProblem, packageTitle, REGISTRATION_STATE, type Registration, type Say } from "@shared/assemblyCall";
import { canStartEdit, isCouncilBoard } from "@shared/councilAccess";
import { showPartialDate } from "@shared/councilProfile";
import { UPLOAD_TYPES, uploadType } from "@shared/councilToolkit";
import { accountTypeOf, hasFullAccess } from "@shared/officialPositions";
import { inOffice } from "@shared/registry";
import { ENV } from "./_core/env";
import { protectedProcedure, rateLimitedProcedure, router, superAdminProcedure, userCanUseModule } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { listSessions } from "./config/cccEngine";
import { isModuleEnabled } from "./config/modulePermissionService";
import { nameOf, positionOf, today } from "./registryRouter";
import * as store from "./services/assemblyCallService";
import { councilFor, councilName, councilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { queueOfficialSetupEmail } from "./services/emailService";
import { sendNotice } from "./services/memberNoticeService";
import { delegationOf, openAssembly } from "./services/ngaDelegationService";
import { testPeriod } from "./services/registryService";
import { automaticEmails } from "./services/testPhase";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive();
const signedIn = protectedProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  if (!me) throw fail("NOT_FOUND", "We could not find your account.");
  return next({ ctx: { ...ctx, me } });
});

const open = () => isModuleEnabled("governance");
/** The assembly people can register for: scheduled or running, never a concluded one. */
const coming = () => (open() ? openAssembly() : null);
const isBoard = (u: User) => inOffice(u) && accountTypeOf(u.officialPosition)?.id === "national-eb";
/** The officials of the assembly and the Executive Board; the VPM supervises registrations (Annex 6.7.1). */
const isOffice = (u: User) => hasFullAccess(u) || isBoard(u) || (inOffice(u) && userCanUseModule(u as never, "nga"));
const standsIn = (u: User) => u.role === "superadmin" && testPeriod();
const mayOpen = (u: User, sessionId: number) => isOffice(u) || store.committeeSession(u.id) === sessionId;
const headOf = (institute: string) => accounts.listOfficials().map((o) => accounts.findUserById(o.id)!).find((u) => inOffice(u) && canStartEdit(u) && councilFor(u.localCouncil)?.institute === institute) ?? null;
const answersCouncil = (u: User, r: Registration) => r.who === "member" && (r.council !== null && headOf(r.council) ? canStartEdit(u) && inOffice(u) && councilFor(u.localCouncil)?.institute === r.council : isOffice(u)) || (r.who === "member" && standsIn(u));
/** What this person can still approve of an observer. */
const answersBoards = (u: User, r: Registration) => r.state !== "waiting" ? [] : boardsNeeded(r).filter((b) => !r[b] && (standsIn(u) || (b === "eb" ? isBoard(u) : store.committeeSession(u.id) === r.sessionId)));
const session = (n: number) => { const s = listSessions().find((x) => x.id === n); if (!s) throw fail("NOT_FOUND", "This assembly is no longer there."); return s; };
const running = (n: number) => { const s = session(n); if (s.status === "concluded") throw fail("CONFLICT", `${s.title} was concluded, so its records can't be changed.`); return s; };
const find = (n: number) => { const r = store.registration(n); if (!r) throw fail("NOT_FOUND", "This registration is no longer there."); return r; };
const say = (u: User): Say => ({ by: `${nameOf(u)}, ${positionOf(u)}`, at: new Date().toISOString(), ...(standsIn(u) ? { standIn: true as const } : {}) });
const log = (u: User, action: string, entityId: number, after: Record<string, unknown> = {}) => void logAuditForUser(u, `assembly.${action}`, { category: "governance", entityType: "nga_registration", entityId, after });
const facts = (s: ReturnType<typeof session>) => ({ id: s.id, kind: s.kind ?? "nga", title: s.title, venue: s.venue, on: s.scheduledFor.slice(0, 10), status: s.status });
const councilLabel = (institute: string | null) => { const c = institute && councilFor(institute); return c ? councilName(c) : ""; };
const mine = (u: User, sessionId: number) => store.registrationsOf(sessionId).filter((r) => r.userId === u.id).pop() ?? null;

/** A file of an Invitation Package as a data URL, for someone who may see the package of this assembly. */
async function openPackage(fileId: string, sees: (sessionId: number) => boolean) {
  const f = store.packageFile(fileId), data = f && sees(f.sessionId) ? await store.packageData(f.id) : null;
  if (!f || !data) throw fail("NOT_FOUND", "This file is no longer there.");
  return `data:${UPLOAD_TYPES[f.format]};base64,${data}`;
}
const packageId = z.object({ id: z.string().uuid() });

/** Everyone who comes for a council: the members it accepted and the voting delegates it named. */
function participants(institute: string, sessionId: number) {
  const voting = delegationOf(institute, sessionId), people = new Map<number, string>();
  for (const r of store.registrationsOf(sessionId)) if (r.council === institute && r.state === "accepted" && r.userId) people.set(r.userId, "Delegate");
  for (const n of voting?.userIds ?? []) people.set(n, n === voting!.plenaryUserId ? "Voting delegate, casts the plenary vote" : "Voting delegate");
  return Array.from(people).map(([userId, role]) => { const u = accounts.findUserById(userId); return { userId, name: u?.name ?? "", membershipId: u?.membershipId ?? "", role }; }).sort((a, b) => a.name.localeCompare(b.name));
}
const board = signedIn.use(({ ctx, next }) => {
  const council = isCouncilBoard(ctx.me) ? councilFor(ctx.me.localCouncil) : null;
  if (!council) throw fail("FORBIDDEN", "Only the board of a Local Council can open this.");
  return next({ ctx: { ...ctx, council } });
});
const desk = signedIn.input(z.object({ sessionId: id })).use(({ ctx, input, next }) => {
  if (!mayOpen(ctx.me, input.sessionId)) throw fail("FORBIDDEN", "Only the officials of this assembly can open its registrations.");
  return next();
});

export const assemblyRouter = router({
  /** Everything a person can do with registrations decides what the page shows. */
  home: signedIn.query(({ ctx: { me } }) => {
    const s = coming(), call = s && store.callOf(s.id), r = s && mine(me, s.id), oc = store.committeeSession(me.id), council = councilFor(me.localCouncil ?? me.institution);
    const decider = council && headOf(council.institute) ? `the President or Coordinator of ${councilName(council)}` : "the national office";
    return {
      today: today(), assembly: s && facts(s), call: call ?? null, package: s && call ? store.packageOf(s.id) : [], open: Boolean(s && isOpen(call ?? null, today())),
      may: { register: me.role !== "superadmin" && me.officialPosition !== OC_POSITION, desk: open() && (isOffice(me) || oc !== null), council: open() && isCouncilBoard(me) },
      me: { name: nameOf(me), phone: me.phone ?? "", council: council ? councilName(council) : "", votes: council !== null && councilProfile(council.institute).status !== "observer", active: me.role !== "user" || me.membershipStatus === "Active", decider },
      registration: r && { id: r.id, ref: r.ref, state: r.state, at: r.at, note: r.note, wantsVote: r.wantsVote, reason: r.reason },
    };
  }),
  register: signedIn.input(memberInput).mutation(({ ctx: { me }, input }) => {
    const s = coming(), call = s && store.callOf(s.id);
    if (!s || !isOpen(call ?? null, today())) throw fail("CONFLICT", "Registration is not open.");
    if (me.officialPosition === OC_POSITION) throw fail("BAD_REQUEST", "This account belongs to the Organizing Committee. Register with your own account.");
    if (me.role === "user" && me.membershipStatus !== "Active") throw fail("FORBIDDEN", "Only active members can register.");
    const old = mine(me, s.id);
    if (old && old.state !== "withdrawn") throw fail("CONFLICT", "You have already registered for this assembly.");
    const council = councilFor(me.localCouncil ?? me.institution), status = council && councilProfile(council.institute).status;
    const national = inOffice(me) && !isCouncilBoard(me) && !(me.officialPosition ?? "").startsWith("lc-");
    const own = council && !national && status !== "suspended" && status !== "closed" ? council.institute : null, self = own !== null && canStartEdit(me) && inOffice(me);
    const r = store.addRegistration({
      sessionId: s.id, who: "member", userId: me.id, council: own, kind: national ? "official" : "member", name: nameOf(me), email: me.email ?? "", phone: input.phone || me.phone || "", institution: me.institution ?? "", programme: me.discipline ?? "",
      wantsVote: input.wantsVote && own !== null && status !== "observer", reason: input.reason, needs: input.needs, state: self ? "accepted" : "waiting", oc: null, eb: null, note: "", paid: false, arrived: false,
    }, nameOf(me));
    const head = own && !self ? headOf(own) : null;
    if (head) sendNotice({ name: nameOf(me) }, { title: `${s.title}: ${nameOf(me)} wants to join your delegation`.slice(0, 200), body: "Accept or decline under Assembly Registration.", userIds: [head.id], email: false });
    log(me, "registered", r.id, { sessionId: s.id, council: own });
    return { state: r.state };
  }),
  withdraw: signedIn.mutation(({ ctx: { me } }) => {
    const s = coming(), r = s && mine(me, s.id);
    if (!r || (r.state !== "waiting" && r.state !== "accepted")) throw fail("CONFLICT", "There is no registration to withdraw.");
    if (r.council && delegationOf(r.council, s!.id)?.userIds.includes(me.id)) throw fail("CONFLICT", "You are a voting delegate. Ask your council's President to choose someone else first.");
    store.updateRegistration(r.id, { state: "withdrawn" }, nameOf(me), "Withdrawn");
    log(me, "withdrawn", r.id);
  }),

  council: router({
    get: board.query(({ ctx: { me, council } }) => {
      const s = coming();
      if (!s) return null;
      const form = store.formsOf(s.id).find((f) => f.council === council.institute);
      return {
        council: councilName(council), mayAnswer: canStartEdit(me), people: participants(council.institute, s.id), form: form ? { at: form.at, by: form.by, people: form.people } : null,
        applications: store.registrationsOf(s.id).filter((r) => r.council === council.institute && r.state !== "withdrawn").map((r) => ({ id: r.id, name: r.name, membershipId: accounts.findUserById(r.userId ?? 0)?.membershipId ?? "", programme: r.programme, phone: r.phone, reason: r.reason, needs: r.needs, wantsVote: r.wantsVote, state: r.state, note: r.note, at: r.at })),
      };
    }),
    /** The President or Head of Delegation submits all participants to the CCC before the second plenary (8.1.15). */
    sendForm: board.mutation(({ ctx: { me, council } }) => {
      const s = coming();
      if (!s) throw fail("CONFLICT", "No assembly is scheduled.");
      if (!canStartEdit(me)) throw fail("FORBIDDEN", "Only the council's President or Coordinator sends the Credential Form.");
      const people = participants(council.institute, s.id).map(({ userId: _, ...p }) => p);
      if (!people.length) throw fail("BAD_REQUEST", "Accept your participants first.");
      store.saveForm({ sessionId: s.id, council: council.institute, at: new Date().toISOString(), by: nameOf(me), people });
      log(me, "credential_form", s.id, { council: council.institute, people: people.length });
      return { people: people.length };
    }),
  }),

  /** A council answers its members; the national office answers those without one. */
  answer: signedIn.input(z.object({ id, yes: z.boolean(), note: z.string().trim().max(1_000).default("") })).mutation(({ ctx: { me }, input }) => {
    const r = find(input.id), s = running(r.sessionId);
    if (r.state === "withdrawn") throw fail("CONFLICT", "This registration was withdrawn.");
    if (r.who !== "member" || !answersCouncil(me, r)) throw fail("FORBIDDEN", "This registration is not yours to answer.");
    if (!input.yes && r.council && r.userId && delegationOf(r.council, s.id)?.userIds.includes(r.userId)) throw fail("CONFLICT", "This person is one of the voting delegates. Take them out of the voting delegates first.");
    const next = input.yes ? "accepted" as const : "declined" as const;
    if (r.state === next) return;
    store.updateRegistration(r.id, { state: next, note: input.note }, say(me).by, `${REGISTRATION_STATE[next]}${say(me).standIn ? " by the super admin in place of the council (test period)" : ""}`);
    if (r.userId) sendNotice({ name: councilLabel(r.council) || "National Office" }, { title: `${s.title}: your registration was ${next}`.slice(0, 200), body: input.note || (input.yes ? "You are on the list of participants." : "You can ask your council's President or the national office for the reason."), userIds: [r.userId], email: automaticEmails() });
    log(me, next, r.id);
  }),
  /** The Organizing Committee and the Executive Board answer an observer, each for itself (8.1.16, 8.1.20). */
  answerObserver: signedIn.input(z.object({ id, as: z.enum(["oc", "eb"]), yes: z.boolean(), note: z.string().trim().max(1_000).default("") })).mutation(({ ctx: { me }, input }) => {
    const r = find(input.id);
    running(r.sessionId);
    if (!answersBoards(me, r).includes(input.as)) throw fail("FORBIDDEN", input.as === "oc" ? "Only the Organizing Committee of this assembly can answer here." : "Only the Executive Board can answer here.");
    const s = say(me), body = input.as === "oc" ? "the Organizing Committee" : "the Executive Board", next = { ...r, [input.as]: s }, all = boardsNeeded(r).every((b) => next[b]);
    store.updateRegistration(r.id, input.yes ? { [input.as]: s, ...(all ? { state: "accepted" as const } : {}) } : { [input.as]: s, state: "declined", note: input.note }, s.by, `${input.yes ? "Approved" : "Declined"} for ${body}${s.standIn ? " by the super admin in its place (test period)" : ""}`);
    log(me, input.yes ? "observer_approved" : "observer_declined", r.id, { as: input.as });
    return { done: !input.yes || all };
  }),
  mark: signedIn.input(z.object({ id, paid: z.boolean().optional(), arrived: z.boolean().optional() })).mutation(({ ctx: { me }, input }) => {
    const r = find(input.id);
    if (!mayOpen(me, r.sessionId)) throw fail("FORBIDDEN", "Only the officials of this assembly can do this.");
    running(r.sessionId);
    if (r.state !== "accepted") throw fail("CONFLICT", "Only accepted participants are marked.");
    const { id: _, ...change } = input;
    store.updateRegistration(r.id, change, say(me).by, [change.paid !== undefined && (change.paid ? "Fee received" : "Fee not received"), change.arrived !== undefined && (change.arrived ? "Arrived" : "Not arrived")].filter(Boolean).join(", "));
    log(me, "marked", r.id, change);
  }),

  /** The assemblies whose registrations this person can open, newest first. */
  desks: signedIn.query(({ ctx: { me } }) => listSessions().filter((s) => mayOpen(me, s.id)).map(facts)),
  desk: desk.query(({ ctx: { me }, input }) => {
    const s = session(input.sessionId), live = s.status !== "concluded";
    return {
      assembly: facts(s), call: store.callOf(s.id), package: store.packageOf(s.id), mayCall: live && isOffice(me), mayAccounts: live && hasFullAccess(me), hasCommittee: store.committeeOf(s.id).some((c) => !c.archivedAt),
      registrations: store.registrationsOf(s.id).map((r) => ({ ...r, councilName: councilLabel(r.council), membershipId: r.userId ? accounts.findUserById(r.userId)?.membershipId ?? "" : "", answers: live ? answersBoards(me, r) : [], mayAnswer: live && r.state !== "withdrawn" && answersCouncil(me, r) })).reverse(),
      forms: store.formsOf(s.id).map((f) => ({ council: councilLabel(f.council) || f.council, at: f.at, by: f.by, people: f.people })),
      committee: isOffice(me) ? store.committeeOf(s.id).map(({ userId: _, ...c }) => c) : [],
    };
  }),
  saveCall: desk.input(callInput).mutation(({ ctx: { me }, input }) => {
    const s = running(input.sessionId);
    if (!isOffice(me)) throw fail("FORBIDDEN", "Only the Executive Board and the officials of the assembly open the call.");
    const { tell, ...call } = input;
    store.saveCall(call);
    log(me, "call_saved", s.id, { opensOn: call.opensOn, closesOn: call.closesOn, observers: call.observers });
    if (!tell) return { told: 0 };
    const userIds = accounts.listMembersForBulkEdit().filter((m) => m.membershipStatus === "Active").map((m) => m.id);
    if (userIds.length) sendNotice({ name: nameOf(me) }, { title: `${s.title}: registration`.slice(0, 200), body: `Members can register from ${showPartialDate(call.opensOn)} to ${showPartialDate(call.closesOn)} under NGA / SGA Registration. Your council's President or Coordinator confirms who joins the delegation.${store.packageOf(s.id).length ? ` The ${packageTitle(s.kind ?? "nga")} is on the same page.` : ""}`, userIds, email: false });
    return { told: userIds.length };
  }),

  /** The Invitation Package. Those who open the call add and remove its files; everyone who can register reads them. */
  package: router({
    add: desk.input(packageInput).mutation(async ({ ctx: { me }, input }) => {
      const s = running(input.sessionId), size = Buffer.byteLength(input.data, "base64"), problem = packageProblem(input.name, size);
      if (!isOffice(me)) throw fail("FORBIDDEN", "Only the Executive Board and the officials of the assembly add to the Invitation Package.");
      if (problem) throw fail("BAD_REQUEST", problem);
      if (!packageFits(input.name, Buffer.from(input.data.slice(0, 12), "base64").toString("latin1"))) throw fail("BAD_REQUEST", "The content of this file doesn't fit its name. Open it, save it again and retry.");
      if (store.packageOf(s.id).length >= MAX_PACKAGE_FILES) throw fail("BAD_REQUEST", `A package can have ${MAX_PACKAGE_FILES} files at most. Remove one first.`);
      await store.addPackageFile({ sessionId: s.id, name: input.name, format: uploadType(input.name)!, size, by: nameOf(me), on: today() }, input.data);
      log(me, "package_added", s.id, { file: input.name });
    }),
    remove: signedIn.input(packageId).mutation(async ({ ctx: { me }, input }) => {
      const f = store.packageFile(input.id);
      if (!f) throw fail("NOT_FOUND", "This file was already removed.");
      if (!isOffice(me)) throw fail("FORBIDDEN", "Only the Executive Board and the officials of the assembly change the Invitation Package.");
      running(f.sessionId);
      await store.removePackageFile(f.id);
      log(me, "package_removed", f.sessionId, { file: f.name });
    }),
    open: signedIn.input(packageId).mutation(({ ctx: { me }, input }) => openPackage(input.id, (n) => mayOpen(me, n) || (coming()?.id === n && store.callOf(n) !== null))),
  }),

  /** The EBTO chooses the committee (Constitution 6.7); the super admin or the President opens its accounts, for this assembly only. */
  addCommittee: superAdminProcedure.input(committeeInput).mutation(({ ctx, input }) => {
    const me = accounts.findUserById(ctx.user!.id)!, s = running(input.sessionId), now = store.committeeOf(s.id).filter((c) => !c.archivedAt);
    if (input.chosenOn > today()) throw fail("BAD_REQUEST", "The day of the decision can't be in the future.");
    if (input.role === "Chairperson" && now.some((c) => c.role === "Chairperson")) throw fail("CONFLICT", "This committee already has a Chairperson. Archive that account first.");
    const old = accounts.findUserByIdentity(input.email);
    if (old && (old.role !== "official" || old.officialPosition !== OC_POSITION)) throw fail("CONFLICT", "This email belongs to another account. Use an address of the committee.");
    if (old && store.committeeSession(old.id) !== null) throw fail("CONFLICT", "This email already has an account for this assembly.");
    const made = accounts.createOfficial({ name: input.name, email: input.email, position: OC_POSITION, domain: s.title });
    if (!made.ok) throw fail("BAD_REQUEST", made.error);
    // An address used for an earlier assembly starts again: open, with a new password.
    accounts.updateOfficial(made.user.id, { active: true });
    const token = old ? accounts.resetOfficialPassword(made.user.id) : made.setupToken;
    store.addCommitteeAccount({ sessionId: s.id, userId: made.user.id, name: input.name, email: input.email, role: input.role, chosenOn: input.chosenOn, madeBy: nameOf(me) });
    log(me, "committee_account", made.user.id, { sessionId: s.id, role: input.role });
    const url = `${accounts.getPortalBaseUrl()}/set-password?token=${token}`;
    if (token && automaticEmails()) void queueOfficialSetupEmail({ name: input.name, positionLabel: `Organizing Committee, ${s.title}`, recipientEmail: input.email, setupUrl: url, expiresAt: new Date(Date.now() + ENV.passwordSetupTokenExpiryMs) });
    return { url: token ? url : null, emailed: Boolean(token) && automaticEmails() };
  }),
  archiveCommittee: superAdminProcedure.input(z.object({ sessionId: id, id })).mutation(({ ctx, input }) => {
    if (!store.archiveCommittee(input.sessionId, input.id)) throw fail("CONFLICT", "This account is already archived.");
    log(accounts.findUserById(ctx.user!.id)!, "committee_archived", input.id, { sessionId: input.sessionId });
  }),

  /** For visitors who are not members. */
  observer: router({
    info: rateLimitedProcedure(120, 15 * 60_000).query(() => {
      const s = coming(), call = s && store.callOf(s.id);
      return s && call?.observers ? { assembly: facts(s), call: { opensOn: call.opensOn, closesOn: call.closesOn, about: call.about, fees: call.fees }, package: store.packageOf(s.id), open: isOpen(call, today()) } : null;
    }),
    register: rateLimitedProcedure(5, 15 * 60_000).input(observerInput).mutation(({ input }) => {
      const s = coming(), call = s && store.callOf(s.id);
      if (!s || !call?.observers || !isOpen(call, today())) throw fail("CONFLICT", "The observer form is not open.");
      if (accounts.findUserByIdentity(input.email)) throw fail("CONFLICT", "This email belongs to a portal account. Members register in the portal after signing in.");
      if (store.registrationsOf(s.id).some((r) => r.email === input.email && r.state !== "withdrawn")) throw fail("CONFLICT", "We already have a form with this email.");
      const { notMember: _, agreed: __, ...given } = input;
      const r = store.addRegistration({ ...given, sessionId: s.id, who: "observer", userId: null, council: null, wantsVote: false, state: "waiting", oc: null, eb: null, note: "", paid: false, arrived: false }, `${input.name} (observer form)`);
      return { ref: r.ref };
    }),
    openPackage: rateLimitedProcedure(40, 15 * 60_000).input(packageId).mutation(({ input }) => openPackage(input.id, (n) => coming()?.id === n && Boolean(store.callOf(n)?.observers))),
    status: rateLimitedProcedure(20, 15 * 60_000).input(z.object({ ref: z.string().trim().toUpperCase().max(20), email: z.string().trim().toLowerCase().max(255) })).mutation(({ input }) => {
      const s = coming(), r = s && store.registrationsOf(s.id).find((x) => x.who === "observer" && x.ref === input.ref && x.email === input.email);
      if (!r) throw fail("NOT_FOUND", "No form matches this reference and email.");
      return { state: r.state, label: REGISTRATION_STATE[r.state], kind: OBSERVER_KINDS[r.kind as keyof typeof OBSERVER_KINDS].label, note: r.state === "declined" ? r.note : "" };
    }),
  }),
});

/** Registrations waiting for this person, for the home page. */
export function registrationsWaiting(userId: number): number {
  const u = accounts.findUserById(userId), s = coming();
  return u && s ? store.registrationsOf(s.id).filter((r) => r.state === "waiting" && (r.who === "member" ? answersCouncil(u, r) : answersBoards(u, r).length > 0)).length : 0;
}
