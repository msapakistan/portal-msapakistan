/** Opportunities: members see and apply; officials with the recruitment area post them and decide. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { pakistanDay } from "@shared/letterTerms";
import { COUNCIL_POST_IDS, COUNCIL_POSTS, councilPost } from "@shared/councilPosts";
import { canStartEdit } from "@shared/councilAccess";
import { personKey } from "@shared/councilProfile";
import { acceptsApplications, applicationInput, averageOf, endorsementInput, INTERVIEWER, interviewInput, isWaiting, needsReading, opportunityInput, recruitmentSettings, replyInput, scoreInput, type Application, type Opportunity } from "@shared/opportunities";
import { isNationalOfficial } from "@shared/councilProfile";
import { OFFICIAL_POSITION_LABELS, type OfficialPosition } from "@shared/officialPositions";
import { inOffice } from "@shared/registry";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { isModuleEnabled } from "./config/modulePermissionService";
import { logAuditForUser } from "./config/auditService";
import { tell } from "./departureRouter";
import { official } from "./registryRouter";
import { sendOfficialMail } from "./services/emailService";
import { headsOf, recruitingFor, remindVacancies, toEndorse } from "./services/recruitmentMessages";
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
          application: a ? { id: a.id, status: a.status, note: a.note, appliedAt: a.appliedAt, text: a.text, posts: a.posts ?? [], post: a.post ?? null, reply: a.reply ?? null, reference: a.reference?.name ?? null, interview: a.status === "interview" ? a.interview ?? null : null } : null,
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
    const a = store.apply({ opportunityId: o.id, userId: member.id, text: input.text, cvId: input.cvId, reference: input.reference, ...(council && { council, posts: input.posts }) });
    void logAuditForUser(user!, "opportunity.applied", { category: "member", entityType: "opportunity", entityId: o.id, after: { application: a.id } });
  }),
  /** Answers the question of the National Office; the application is then read again. */
  reply: memberOnly.input(replyInput).mutation(({ ctx, input }) => {
    const a = store.findApplication(input.id);
    if (a?.userId !== ctx.member.id) throw new TRPCError({ code: "NOT_FOUND", message: "Application not found." });
    if (a.status !== "clarify") throw wrong("No answer is needed for this application any more.");
    store.replyToClarification(a.id, input.text);
    void logAuditForUser(ctx.user!, "opportunity.clarified", { category: "member", entityType: "opportunity", entityId: a.opportunityId, after: { application: a.id } });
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
/** National officials in office, who can be asked to interview. */
const interviewers = () => accounts.listOfficials().map((o) => accounts.findUserById(o.id)!).filter((u) => inOffice(u) && isNationalOfficial(u));
const positionName = (u: User) => OFFICIAL_POSITION_LABELS[u.officialPosition as OfficialPosition] ?? "Official";
/** The national official of the position the member wants most. */
const suggested = (a: Application, all: User[]): number | null => (a.posts?.[0] && all.find((u) => u.officialPosition === INTERVIEWER[a.posts![0]])?.id) || null;
/** The applicant's CV as it is now, in base64. */
const cvFile = async (a: Application, reader: NonNullable<Parameters<typeof logAuditForUser>[0]>) => {
  const user = accounts.findUserById(a.userId), cv = cvs.cvsOf(a.userId).find((c) => c.id === a.cvId);
  if (!user || !cv) throw new TRPCError({ code: "NOT_FOUND", message: "The member has deleted this CV." });
  void logAuditForUser(reader, "opportunity.cv_opened", { category: "member", entityType: "member", entityId: user.id, after: { application: a.id } });
  return (await renderCvPdf(cvs.withRecord(cv, await cvs.recordLines(user, accounts.getPortalBaseUrl())), cvs.photoOf(user))).toString("base64");
};
const saveScore = (input: z.infer<typeof scoreInput>, me: { id: number; name?: string | null }) => {
  const a = application(input.id), { id: _id, ...score } = input;
  if (!isWaiting(a.status) && a.status !== "noshow") throw wrong("This application has already been answered.");
  store.scoreApplication(a.id, { ...score, userId: me.id, by: me.name?.trim() || "Official", at: new Date().toISOString() });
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
    return { ...o, open: acceptsApplications(o, today()), applications: all.length, waiting: all.filter(needsReading).length };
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
    interviewers: interviewers().map((u) => ({ id: u.id, name: u.name ?? "Official", position: positionName(u) })),
    applicants: store.applicationsFor(input.id).filter((a) => a.status !== "withdrawn").map((a) => {
      const u = accounts.findUserById(a.userId);
      return {
        id: a.id, text: a.text, status: a.status, note: a.note, appliedAt: a.appliedAt, decidedBy: a.decidedBy, posts: a.posts ?? [], post: a.post ?? null, endorsement: a.endorsement ?? null, interview: a.interview ?? null, reply: a.reply ?? null, reference: a.reference ?? null, scores: a.scores ?? [], average: averageOf(a.scores ?? []), interviewerId: a.interviewerId ?? null, suggested: suggested(a, interviewers()), interviewer: a.interviewerId ? accounts.findUserById(a.interviewerId)?.name ?? null : null, hasCv: cvs.cvsOf(a.userId).some((c) => c.id === a.cvId),
        member: { id: a.userId, name: u?.name ?? "Former member", email: u?.email ?? null, phone: u?.phone ?? null, membershipId: u?.membershipId ?? null, council: u?.localCouncil ?? u?.institution ?? null, status: u?.membershipStatus ?? null },
      };
    }),
  })),
  /** The applicant's CV as it is now, in base64. */
  cv: staff.input(z.object({ id })).query(({ ctx, input }) => cvFile(application(input.id), ctx.user!)),
  decide: staff.input(z.object({
    id, status: z.enum(["review", "clarify", "interview", "noshow", "withheld", "accepted", "rejected"]), note: z.string().trim().max(1000).default(""),
    interview: interviewInput.nullable().default(null), post: councilPost.nullable().default(null), /** Left out: the national official of the position. */ interviewerId: id.nullable().optional(),
  })).mutation(({ ctx, input }) => {
    const a = application(input.id), o = existing(a.opportunityId), by = ctx.user!.name?.trim() || "National Office";
    const asks = input.status === "clarify" || input.status === "withheld";
    if (a.status === input.status && input.status !== "interview" && !(asks && input.note !== a.note)) return;
    if (asks && input.note.length < 5) throw wrong(input.status === "clarify" ? "Write in the note what the member should explain." : "Write in the note why the decision is withheld.");
    const interviewerId = input.status === "interview" ? (input.interviewerId === undefined ? suggested(a, interviewers()) : input.interviewerId) : a.interviewerId ?? null;
    if (input.status === "interview" && interviewerId && !interviewers().some((u) => u.id === interviewerId)) throw wrong("Choose a national official in office as the interviewer.");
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
    store.moveApplication(a.id, input.status, by, input.note, { ...(a.posts && { post }), ...(input.interview && { interview: input.interview, interviewerId }) });
    void logAuditForUser(ctx.user!, "opportunity.decided", { category: "admin", entityType: "opportunity", entityId: o.id, before: { application: a.id, status: a.status }, after: { status: input.status, note: input.note, post } });
    const when = input.interview && `${new Date(input.interview.on).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} at ${input.interview.time}, Pakistan time`;
    const says = {
      review: "Your application is under review.", clarify: "We need a clarification from you. Open your application under Opportunities in the portal and write your answer.", withheld: "The decision on your application is withheld for now.", interview: `You are invited to an interview on ${when}.${input.interview?.link ? ` Join here: ${input.interview.link}` : ""}`, noshow: "You did not attend your interview.",
      accepted: post ? `Congratulations. You were selected as ${COUNCIL_POSTS[post]} of your local council for ${o.term}.` : "Your application was accepted.", rejected: "You were not selected this time. Thank you for applying.",
    }[input.status];
    sendNotice(ctx.user!, { userIds: [a.userId], email: automaticEmails() && input.status !== "review", title: `Your application: ${o.title}`.slice(0, 200), body: `${says}${input.note ? `\n\n${input.note}` : ""}` });
    const me = accounts.findUserById(ctx.user!.id), name = accounts.findUserById(a.userId)?.name ?? "A member", council = councilFor(a.council);
    if (me && input.status === "interview" && interviewerId && interviewerId !== me.id) tell(me, [interviewerId], `You interview ${name}`, `${o.title}\n${when}.${input.interview?.link ? ` Meeting link: ${input.interview.link}` : ""}\nOpen My Interviews in the portal to read the application and give your scores afterwards.`);
    if (me && input.status === "withheld" && council) tell(me, headsOf(council).filter((u) => u.id !== a.userId).map((u) => u.id), `Decision withheld: ${name}`, `The decision on the application of ${name} (${o.title}) is withheld.\n${input.note}`);
    // One person holds one position, so their other council applications for the term end here.
    if (post) for (const other of store.applicationsOf(a.userId)) {
      if (other.id !== a.id && other.posts && isWaiting(other.status) && store.findOpportunity(other.opportunityId)?.term === o.term) store.moveApplication(other.id, "rejected", by, `Selected as ${COUNCIL_POSTS[post]}. One person holds one position.`);
    }
  }),
  score: staff.input(scoreInput).mutation(({ ctx, input }) => {
    const a = saveScore(input, ctx.user!);
    void logAuditForUser(ctx.user!, "opportunity.scored", { category: "admin", entityType: "opportunity", entityId: a.opportunityId, after: { application: a.id } });
  }),
  /** Writes to the person the member named. Their answer goes to the official's own mailbox. */
  askReference: staff.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const a = application(input.id), o = existing(a.opportunityId), ref = a.reference, me = accounts.findUserById(ctx.user!.id), name = accounts.findUserById(a.userId)?.name ?? "A member";
    if (!ref || !me) throw wrong("This member gave no reference.");
    const sent = await sendOfficialMail({
      from: { name: me.name?.trim() || "National Office", email: me.email ?? null }, to: ref.email, subject: `Reference for ${name}`, heading: "Reference", link: null, file: null,
      text: `Dear ${ref.name},\n${name} applied for "${o.title}" in MSA-Pakistan and named you as a reference (${ref.relation}).\nWould you recommend ${name} for this role? Please answer this email in a few sentences. Only the officials who decide on the application read your answer.\nThank you,\n${me.name?.trim() || "National Office"}\nMSA-Pakistan`,
    });
    if (!sent.sent) throw wrong(`The email was not sent. ${sent.why}.`);
    store.updateReference(a.id, { askedAt: new Date().toISOString() });
    void logAuditForUser(ctx.user!, "opportunity.reference_asked", { category: "admin", entityType: "opportunity", entityId: o.id, after: { application: a.id } });
  }),
  saveReference: staff.input(z.object({ id, recommends: z.boolean(), note: z.string().trim().max(2000) })).mutation(({ ctx, input }) => {
    const a = application(input.id);
    if (!a.reference) throw wrong("This member gave no reference.");
    store.updateReference(a.id, { answer: { recommends: input.recommends, note: input.note, by: ctx.user!.name?.trim() || "National Office", at: new Date().toISOString() } });
    void logAuditForUser(ctx.user!, "opportunity.reference_saved", { category: "admin", entityType: "opportunity", entityId: a.opportunityId, after: { application: a.id, recommends: input.recommends } });
  }),
  settings: staff.query(() => store.settings()),
  saveSettings: staff.input(recruitmentSettings).mutation(({ ctx, input }) => {
    const before = store.settings();
    store.saveSettings(input);
    void logAuditForUser(ctx.user!, "opportunity.settings", { category: "admin", entityType: "opportunity", entityId: 0, before, after: input });
  }),
  /** Emails the heads of these councils about their free positions. */
  remindCouncils: staff.input(z.object({ term: z.string().regex(/^20\d{2}-\d{2}$/), institutes: z.array(z.string().max(255)).min(1).max(200) })).mutation(async ({ ctx, input }) => {
    const wanted = new Set(input.institutes), list = listCouncils().filter((c) => wanted.has(c.institute) && vacancies(c, input.term).length);
    const noHead = list.filter((c) => !headsOf(c).some((u) => u.email)).map(councilName);
    let sent = 0;
    for (const c of list) if (await remindVacancies(c, input.term, "VACANCY_REMINDER", today())) sent += 1;
    void logAuditForUser(ctx.user!, "opportunity.councils_reminded", { category: "admin", entityType: "opportunity", entityId: 0, after: { term: input.term, councils: list.length, sent } });
    return { sent, noHead, failed: list.length - noHead.length - sent };
  }),
  /** Application numbers, for one term of council positions or for everything. */
  totals: staff.input(z.object({ term: z.string().regex(/^20\d{2}-\d{2}$/).nullable() })).query(({ input }) => {
    const calls = new Map(store.listOpportunities().filter((o) => !input.term || o.term === input.term).map((o) => [o.id, o]));
    const all = store.allApplications().filter((a) => calls.has(a.opportunityId)), count = (list: Application[], status: Application["status"]) => list.filter((a) => a.status === status).length;
    const council = all.filter((a) => a.council), line = (list: Application[]) => ({ applied: list.length, waiting: list.filter((a) => isWaiting(a.status)).length, selected: count(list, "accepted") });
    return {
      terms: Array.from(new Set(store.listOpportunities().flatMap((o) => (o.term ? [o.term] : [])))).sort().reverse(),
      total: all.length, people: new Set(all.map((a) => a.userId)).size, byStatus: (["submitted", "review", "clarify", "interview", "noshow", "withheld", "accepted", "rejected"] as const).map((status) => ({ status, count: count(all, status) })),
      notEndorsed: council.filter((a) => isWaiting(a.status) && !a.endorsement).length, average: averageOf(all.flatMap((a) => a.scores ?? [])),
      byPost: COUNCIL_POST_IDS.map((post) => ({ post, first: council.filter((a) => a.posts?.[0] === post).length, second: council.filter((a) => a.posts?.[1] === post).length, selected: council.filter((a) => a.status === "accepted" && a.post === post).length })),
      byCouncil: Array.from(new Set(council.map((a) => a.council!))).map((i) => ({ name: councilFor(i) ? councilName(councilFor(i)!) : i, ...line(council.filter((a) => a.council === i)) })).sort((a, b) => b.applied - a.applied || a.name.localeCompare(b.name)),
      others: Array.from(calls.values()).filter((o) => o.type !== "council").map((o) => ({ id: o.id, title: o.title, ...line(all.filter((a) => a.opportunityId === o.id)) })).filter((o) => o.applied),
    };
  }),
});

const interviewer = official.use(({ next }) => {
  if (!isModuleEnabled("recruitment")) throw new TRPCError({ code: "FORBIDDEN", message: "Recruitment is switched off at the moment." });
  return next();
});
const asked = (n: number, me: User) => {
  const a = application(n);
  if (a.interviewerId !== me.id) throw new TRPCError({ code: "NOT_FOUND", message: "You are not the interviewer of this application." });
  return a;
};
const stillToScore = (a: Application, userId: number) => a.status === "interview" && Boolean(a.interview && a.interview.on <= today()) && !a.scores?.some((s) => s.userId === userId);
/** For "Needs your attention" on the home page. */
export const interviewsToScore = (userId: number): number => store.allApplications().filter((a) => a.interviewerId === userId && stillToScore(a, userId)).length;
/** Free positions of a council while it recruits, and who still waits for its endorsement. */
export const councilRecruitment = (institute: string, head: { name?: string | null }): { free: number; endorse: number } => {
  const council = councilFor(institute), term = council && recruitingFor(council, today());
  return { free: council && term ? vacancies(council, term).length : 0, endorse: council ? toEndorse(council, head).length : 0 };
};

/** The interviews a national official was asked to hold. They see these applications only, without the contact details. */
export const interviewsRouter = router({
  mine: interviewer.query(({ ctx: { me } }) => store.allApplications().filter((a) => a.interviewerId === me.id && a.interview).sort((a, b) => `${b.interview!.on} ${b.interview!.time}`.localeCompare(`${a.interview!.on} ${a.interview!.time}`)).map((a) => {
    const u = accounts.findUserById(a.userId);
    return {
      id: a.id, name: u?.name ?? "Former member", membershipId: u?.membershipId ?? null, council: u?.localCouncil ?? u?.institution ?? null, title: store.findOpportunity(a.opportunityId)?.title ?? "", posts: a.posts ?? [], text: a.text, reply: a.reply?.text ?? null,
      status: a.status, interview: a.interview!, endorsement: a.endorsement ?? null, hasCv: isWaiting(a.status) && cvs.cvsOf(a.userId).some((c) => c.id === a.cvId), score: a.scores?.find((s) => s.userId === me.id) ?? null,
      toScore: stillToScore(a, me.id), mayScore: isWaiting(a.status) && a.interview!.on <= today(),
    };
  })),
  cv: interviewer.input(z.object({ id })).query(({ ctx: { me, user }, input }) => {
    const a = asked(input.id, me);
    if (!isWaiting(a.status)) throw wrong("This application has been answered, so the CV is closed.");
    return cvFile(a, user!);
  }),
  score: interviewer.input(scoreInput).mutation(({ ctx: { me, user }, input }) => {
    const a = asked(input.id, me);
    if (!isWaiting(a.status) || (a.interview?.on ?? "") > today()) throw wrong("You can give your scores from the day of the interview until the decision.");
    saveScore(input, me);
    void logAuditForUser(user!, "opportunity.scored", { category: "admin", entityType: "opportunity", entityId: a.opportunityId, after: { application: a.id } });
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
