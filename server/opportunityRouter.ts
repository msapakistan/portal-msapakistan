/** Opportunities: members see and apply; officials with the recruitment area post them and decide. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { pakistanDay } from "@shared/letterTerms";
import { COUNCIL_POST_IDS, COUNCIL_POSTS, councilPost } from "@shared/councilPosts";
import { canStartEdit } from "@shared/councilAccess";
import { personKey } from "@shared/councilProfile";
import { acceptsApplications, applicationInput, endorsementInput, interviewInput, isWaiting, opportunityInput, type Application, type Opportunity } from "@shared/opportunities";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { board } from "./councilMembersRouter";
import { renderCvPdf } from "./services/cvPdf";
import * as cvs from "./services/cvService";
import { memberCases } from "./services/disciplinaryService";
import { councilFor, councilName, listCouncils } from "./services/localCouncilService";
import { addHolder, currentTerm, holdersOf, removeHolder, vacancies } from "./services/councilVacancyService";
import * as accounts from "./services/memberAccountService";
import { sendNotice } from "./services/memberNoticeService";
import * as store from "./services/opportunityService";
import { automaticEmails } from "./services/testPhase";

const id = z.number().int().positive();
type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const wrong = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
const gone = () => new TRPCError({ code: "NOT_FOUND", message: "This opportunity is no longer available." });
const today = () => pakistanDay(new Date());
const councilOf = (user: User) => councilFor(user.localCouncil ?? user.institution);
const forMember = (user: User, o: Opportunity) => (o.type !== "council" && !o.council) || (councilOf(user) !== null && (!o.council || councilOf(user)!.institute === councilFor(o.council)?.institute));
/** The post this person was already given in the term; one person holds one. */
const givenIn = (userId: number, term: string | null) => store.applicationsOf(userId).find((a) => a.status === "accepted" && a.post && store.findOpportunity(a.opportunityId)?.term === term);

const memberOnly = protectedProcedure.use(({ ctx, next }) => {
  const member = accounts.findUserById(ctx.user!.id);
  if (!member || (member.role ?? "user") !== "user") throw new TRPCError({ code: "FORBIDDEN", message: "Applications are sent from a member's own account." });
  return next({ ctx: { ...ctx, member } });
});

export const opportunityRouter = router({
  list: protectedProcedure.query(({ ctx }) => {
    const user = accounts.findUserById(ctx.user!.id);
    if (!user) return { opportunities: [], cvs: [] };
    const mine = new Map(store.applicationsOf(user.id).map((a) => [a.opportunityId, a]));
    return {
      opportunities: store.listOpportunities().filter((o) => mine.has(o.id) || (o.status !== "draft" && forMember(user, o))).map(({ createdBy: _by, ...o }) => {
        const a = mine.get(o.id);
        const council = o.type === "council" ? councilOf(user) : null;
        return {
          ...o, open: acceptsApplications(o, today()),
          application: a ? { id: a.id, status: a.status, note: a.note, appliedAt: a.appliedAt, text: a.text, posts: a.posts ?? [], post: a.post ?? null, interview: a.status === "interview" ? a.interview ?? null : null } : null,
          /** Free positions in the member's own council. */
          posts: council ? vacancies(council, o.term!) : [],
        };
      }),
      cvs: cvs.cvsOf(user.id).map((c) => ({ id: c.id, name: c.name })),
    };
  }),
  submit: memberOnly.input(applicationInput).mutation(({ ctx: { user, member }, input }) => {
    const o = store.findOpportunity(input.opportunityId);
    if (!o || o.status === "draft" || !forMember(member, o)) throw gone();
    if (!acceptsApplications(o, today())) throw wrong("Applications are closed.");
    if (member.membershipStatus !== "Active") throw wrong("Only active members can apply. Ask the National Office about your membership status.");
    if (memberCases(member.id).some((c) => c.outcome === "deny_opportunities")) throw wrong("Your account can't apply for opportunities at the moment. Please contact the National Office.");
    if (store.applicationsOf(member.id).some((a) => a.opportunityId === o.id && a.status !== "withdrawn")) throw new TRPCError({ code: "CONFLICT", message: "You have already applied." });
    if (input.cvId && !cvs.cvsOf(member.id).some((c) => c.id === input.cvId)) throw wrong("This CV no longer exists. Choose another one.");
    if (o.cvNeeded && !input.cvId) throw wrong("A CV is needed. Make one in the CV Builder first.");
    let council: string | undefined;
    if (o.type === "council") {
      const own = councilOf(member)!, free = vacancies(own, o.term!);
      if (!member.name?.trim()) throw wrong("Add your name in Settings first.");
      if (!input.posts.length) throw wrong("Choose the position you are applying for.");
      const taken = input.posts.find((p) => !free.includes(p));
      if (taken) throw wrong(`${COUNCIL_POSTS[taken]} is already filled in your council. Choose another position.`);
      if (givenIn(member.id, o.term)) throw wrong("You already have a position in your council for this term. One person holds one position.");
      council = own.institute;
    }
    const a = store.apply({ opportunityId: o.id, userId: member.id, text: input.text, cvId: input.cvId, ...(council && { council, posts: input.posts }) });
    void logAuditForUser(user!, "opportunity.applied", { category: "member", entityType: "opportunity", entityId: o.id, after: { application: a.id } });
  }),
  withdraw: memberOnly.input(z.object({ id })).mutation(({ ctx, input }) => {
    const a = store.findApplication(input.id);
    if (a?.userId !== ctx.member.id) throw new TRPCError({ code: "NOT_FOUND", message: "Application not found." });
    if (!isWaiting(a.status)) throw wrong("This application has already been answered.");
    store.moveApplication(a.id, "withdrawn", null);
  }),
});

const staff = officialModuleProcedure("recruitment");
const existing = (n: number) => {
  const o = store.findOpportunity(n);
  if (!o) throw gone();
  return o;
};
const application = (n: number) => {
  const a = store.findApplication(n);
  if (!a || a.status === "withdrawn") throw new TRPCError({ code: "NOT_FOUND", message: "The member took this application back." });
  return a;
};
const checked = (input: z.infer<typeof opportunityInput>) => {
  if (input.type !== "council") input = { ...input, term: null };
  if (!input.council) return { ...input, council: null };
  const council = councilFor(input.council);
  if (!council) throw wrong("Choose a local council from the list.");
  return { ...input, council: councilName(council) };
};

export const adminOpportunityRouter = router({
  councils: staff.query(() => listCouncils().map(councilName).sort()),
  /** Every council's filled and free positions in one term. */
  vacancies: staff.input(z.object({ term: z.string().regex(/^20\d{2}-\d{2}$/).nullable() })).query(({ input }) => {
    const term = input.term ?? currentTerm();
    return {
      term,
      councils: listCouncils().map((c) => {
        const holders = holdersOf(c, term);
        return { institute: c.institute, name: councilName(c), filled: COUNCIL_POST_IDS.flatMap((p) => (holders.has(p) ? [{ post: p, name: holders.get(p)! }] : [])), free: COUNCIL_POST_IDS.filter((p) => !holders.has(p)) };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }),
  list: staff.query(() => store.listOpportunities().map((o) => {
    const all = store.applicationsFor(o.id).filter((a) => a.status !== "withdrawn");
    return { ...o, open: acceptsApplications(o, today()), applications: all.length, waiting: all.filter((a) => a.status === "submitted").length };
  })),
  save: staff.input(z.object({ id: id.nullable(), opportunity: opportunityInput })).mutation(({ ctx, input }) => {
    const next = checked(input.opportunity);
    const before = input.id ? existing(input.id) : null;
    if (before && store.applicationsFor(before.id).length && (before.type === "council") !== (next.type === "council")) throw wrong("Members have applied, so the type can't change any more.");
    if (before?.type === "council" && before.term !== next.term && store.applicationsFor(before.id).length) throw wrong("Members have applied, so the term can't change any more.");
    const saved = before ? (store.updateOpportunity(before.id, next), before.id) : store.addOpportunity(next, ctx.user!.name?.trim() || "National Office").id;
    void logAuditForUser(ctx.user!, before ? "opportunity.updated" : "opportunity.added", { category: "admin", entityType: "opportunity", entityId: saved, before, after: next });
    return { id: saved };
  }),
  remove: staff.input(z.object({ id })).mutation(({ ctx, input }) => {
    const before = existing(input.id);
    if (store.applicationsFor(before.id).length) throw wrong("Members have applied, so this can't be deleted. Close it instead.");
    store.removeOpportunity(before.id);
    void logAuditForUser(ctx.user!, "opportunity.removed", { category: "admin", entityType: "opportunity", entityId: before.id, before });
  }),
  applicants: staff.input(z.object({ id })).query(({ input }) => ({
    opportunity: existing(input.id),
    applicants: store.applicationsFor(input.id).filter((a) => a.status !== "withdrawn").map((a) => {
      const u = accounts.findUserById(a.userId);
      return {
        id: a.id, text: a.text, status: a.status, note: a.note, appliedAt: a.appliedAt, decidedBy: a.decidedBy, posts: a.posts ?? [], post: a.post ?? null, endorsement: a.endorsement ?? null, interview: a.interview ?? null, hasCv: cvs.cvsOf(a.userId).some((c) => c.id === a.cvId),
        member: { id: a.userId, name: u?.name ?? "Former member", email: u?.email ?? null, phone: u?.phone ?? null, membershipId: u?.membershipId ?? null, council: u?.localCouncil ?? u?.institution ?? null, status: u?.membershipStatus ?? null },
      };
    }),
  })),
  /** The applicant's CV as it is now, in base64. */
  cv: staff.input(z.object({ id })).query(async ({ ctx, input }) => {
    const a = application(input.id);
    const user = accounts.findUserById(a.userId), cv = cvs.cvsOf(a.userId).find((c) => c.id === a.cvId);
    if (!user || !cv) throw new TRPCError({ code: "NOT_FOUND", message: "The member has deleted this CV." });
    void logAuditForUser(ctx.user!, "opportunity.cv_opened", { category: "member", entityType: "member", entityId: user.id, after: { application: a.id } });
    return (await renderCvPdf(cvs.withRecord(cv, await cvs.recordLines(user, accounts.getPortalBaseUrl())), cvs.photoOf(user))).toString("base64");
  }),
  decide: staff.input(z.object({
    id, status: z.enum(["review", "interview", "noshow", "accepted", "rejected"]), note: z.string().trim().max(1000).default(""),
    interview: interviewInput.nullable().default(null), post: councilPost.nullable().default(null),
  })).mutation(({ ctx, input }) => {
    const a = application(input.id), o = existing(a.opportunityId), by = ctx.user!.name?.trim() || "National Office";
    if (a.status === input.status && input.status !== "interview") return;
    if (input.status === "interview" && !input.interview) throw wrong("Choose the day and time of the interview.");
    const post = a.posts && input.status === "accepted" ? input.post : null;
    if (a.posts && input.status === "accepted") {
      if (!post || !a.posts.includes(post)) throw wrong("Choose which position this person gets.");
      const council = councilFor(a.council), name = accounts.findUserById(a.userId)?.name?.trim();
      if (!council || !name) throw wrong("This member or council is no longer in the portal.");
      const holder = holdersOf(council, o.term!).get(post);
      if (holder && personKey(holder) !== personKey(name)) throw wrong(`${COUNCIL_POSTS[post]} is already filled by ${holder}.`);
      if (givenIn(a.userId, o.term)) throw wrong("This person already has a position for this term. One person holds one position.");
      addHolder(council, o.term!, post, name);
    }
    // Taking an acceptance back frees the position again.
    if (a.status === "accepted" && a.post) {
      const council = councilFor(a.council), name = accounts.findUserById(a.userId)?.name;
      if (council && name) removeHolder(council, o.term!, a.post, name);
    }
    store.moveApplication(a.id, input.status, by, input.note, { ...(a.posts && { post }), ...(input.interview && { interview: input.interview }) });
    void logAuditForUser(ctx.user!, "opportunity.decided", { category: "admin", entityType: "opportunity", entityId: o.id, before: { application: a.id, status: a.status }, after: { status: input.status, note: input.note, post } });
    const when = input.interview && `${new Date(input.interview.on).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} at ${input.interview.time}, Pakistan time`;
    const says = {
      review: "Your application is under review.", interview: `You are invited to an interview on ${when}.${input.interview?.link ? ` Join here: ${input.interview.link}` : ""}`, noshow: "You did not attend your interview.",
      accepted: post ? `Congratulations. You were selected as ${COUNCIL_POSTS[post]} of your local council for ${o.term}.` : "Your application was accepted.", rejected: "You were not selected this time. Thank you for applying.",
    }[input.status];
    sendNotice(ctx.user!, { userIds: [a.userId], email: automaticEmails() && input.status !== "review", title: `Your application: ${o.title}`.slice(0, 200), body: `${says}${input.note ? `\n\n${input.note}` : ""}` });
    // One person holds one position, so their other council applications for the term end here.
    if (post) for (const other of store.applicationsOf(a.userId)) {
      if (other.id !== a.id && other.posts && isWaiting(other.status) && store.findOpportunity(other.opportunityId)?.term === o.term) store.moveApplication(other.id, "rejected", by, `Selected as ${COUNCIL_POSTS[post]}. One person holds one position.`);
    }
  }),
});

const head = board.use(({ ctx, next }) => {
  if (!canStartEdit(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the LC President or Coordinator endorses applications." });
  return next({ ctx });
});
/** Nobody endorses their own application. */
const isOwn = (name: string | null | undefined, a: Application) => personKey(accounts.findUserById(a.userId)?.name) === personKey(name);

/** The LC President or Coordinator says whether the council supports an applicant; the National Office decides. */
export const councilApplicationsRouter = router({
  list: head.query(({ ctx }) => store.councilApplications(ctx.council.institute).map((a) => {
    const u = accounts.findUserById(a.userId), o = store.findOpportunity(a.opportunityId);
    return { id: a.id, name: u?.name ?? "Former member", membershipId: u?.membershipId ?? null, title: o?.title ?? "", posts: a.posts ?? [], post: a.post ?? null, text: a.text, status: a.status, appliedAt: a.appliedAt, endorsement: a.endorsement ?? null, mayEndorse: isWaiting(a.status) && !isOwn(ctx.user!.name, a) };
  })),
  endorse: head.input(endorsementInput).mutation(({ ctx, input }) => {
    const a = store.findApplication(input.id);
    if (!a || a.council !== ctx.council.institute || a.status === "withdrawn") throw new TRPCError({ code: "NOT_FOUND", message: "This application is no longer there." });
    if (!isWaiting(a.status)) throw wrong("This application has already been answered.");
    if (isOwn(ctx.user!.name, a)) throw wrong("You can't endorse your own application.");
    store.endorseApplication(a.id, { answer: input.answer, note: input.note, by: ctx.user!.name?.trim() || "LC President", at: new Date().toISOString() });
    void logAuditForUser(ctx.user!, "opportunity.endorsed", { category: "member", entityType: "opportunity", entityId: a.opportunityId, after: { application: a.id, answer: input.answer } });
  }),
});
