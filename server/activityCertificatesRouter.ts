/** Certificates of one activity: who is on the list, issuing, emailing and cancelling, and each term's design. */
import { personKey as nameKey } from "@shared/councilProfile";
import { termKey } from "@shared/councilPosts";
import { listNationalOfficials } from "./services/nationalOfficialService";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { CERTIFICATE_ROLE_IDS, CERTIFICATE_ROLES, certificateDesignSchema, certificateRole, certificateWhen, signatorySchema, type CertificateRole, type ParticipantDetails } from "@shared/certificates";
import { activityDetails, COMMITTEE_IDS } from "@shared/activities";
import { nefDetails } from "@shared/activityForms";
import { canEditLetter } from "@shared/letterAccess";
import { activities, activityParticipants } from "../drizzle/schema.modules";
import { officialModuleProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { reportedLate } from "./activityFormsRouter";
import { getDb } from "./db";
import * as certs from "./services/certificateService";
import { portalBaseUrl } from "./services/documentService";
import { queueCertificateEmail } from "./services/emailService";
import { letterAssetUrl, letterDesignForEditing, savedLetterDesign } from "./services/letterDesignService";
import { councilFor, councilName } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { certificateDay } from "@shared/training";
import { courseCertificateUrl, findCourseCertificate } from "./services/trainingService";
import { EXPORT_PART, issuedCertificates, withPdf } from "./certificateExport";
import { parseTable } from "./services/memberImport";
import { emailsInLastDay, getInvitationSettings } from "./services/memberInvitationService";

const staff = officialModuleProcedure("activities");
/** Signatures: the same people who look after the membership letter. */
const designers = staff.use(({ ctx, next }) => {
  if (!canEditLetter(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the super admin and the National President can change the certificate's design and signatures." });
  return next({ ctx });
});
const id = z.number().int().positive();
const ids = z.array(id).min(1).max(2_000);
const role = z.enum(CERTIFICATE_ROLE_IDS);

const database = () => {
  const db = getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database is not available. Nothing was saved." });
  return db;
};
async function activityOrThrow(activityId: number) {
  const [row] = await database().select().from(activities).where(eq(activities.id, activityId)).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "This activity has been deleted. Reload the page." });
  return row;
}
const rowsOf = (activityId: number) => database().select().from(activityParticipants).where(eq(activityParticipants.activityId, activityId)).orderBy(activityParticipants.id);
const problem = <T>(run: () => Promise<T>) => run().catch((e) => {
  throw e instanceof certs.CertificateError ? new TRPCError({ code: "BAD_REQUEST", message: e.message }) : e;
});
const councilOf = (u: { localCouncil?: string | null; institution?: string | null }) => {
  const c = councilFor(u.localCouncil ?? u.institution);
  return c ? councilName(c) : u.localCouncil ?? u.institution ?? null;
};

type Person = { userId: number; role: CertificateRole; name: string; email: string; institution: string };
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, "");
/** One person in one role, once: members by account, others by email, or by name and college. */
const personKey = (p: Person) => (p.userId ? `u${p.userId}` : p.email ? `e${p.email.toLowerCase()}` : `n${norm(p.name)}|${norm(p.institution)}`) + `|${p.role}`;
const personOf = (r: certs.ParticipantRow): Person => {
  const d = certs.detailsOf(r);
  return { userId: r.userId, role: certificateRole(r.role), name: d.name ?? "", email: d.email ?? "", institution: d.institution ?? "" };
};

const HEADINGS: Record<string, keyof Person | "membershipId"> = {
  name: "name", fullname: "name", participant: "name", participantname: "name", nameofparticipant: "name", email: "email", emailaddress: "email", mail: "email",
  membershipid: "membershipId", memberid: "membershipId", msapid: "membershipId", id: "membershipId", role: "role", position: "role", as: "role",
  institution: "institution", institute: "institution", college: "institution", university: "institution", localcouncil: "institution", lc: "institution",
};
const ROLE_WORDS: Record<string, CertificateRole> = {
  coordinator: "coordinator", activitycoordinator: "coordinator", ac: "coordinator", committee: "committee", organizingcommittee: "committee", organisingcommittee: "committee", organizer: "committee", organiser: "committee", oc: "committee", participant: "participant", attendee: "participant",
};

/** Reads a pasted or uploaded list. Without a heading row, each line is a name and perhaps an email. */
export function readPeople(text: string, fallback: CertificateRole, taken: Set<string>) {
  const table = parseTable(text).filter((r) => r.some(Boolean));
  if (!table.length) return [];
  let columns: Array<string | undefined> = table[0].map((h) => HEADINGS[norm(h)]);
  const headed = columns.includes("name") || columns.includes("membershipId");
  if (!headed) {
    const email = table[0].findIndex((c) => c.includes("@"));
    columns = table[0].map((_, i) => (i === email ? "email" : i === (email === 0 ? 1 : 0) ? "name" : undefined));
  }
  const seen = new Set(taken);
  return table.slice(headed ? 1 : 0, 3_001).map((cells, i) => {
    const get = (key: string) => cells[columns.indexOf(key)]?.trim() ?? "";
    const line = { row: i + (headed ? 2 : 1), name: get("name").slice(0, 255), member: false, note: "", problem: "", person: null as Person | null };
    const asked = norm(get("role"));
    const as = asked ? ROLE_WORDS[asked] : fallback;
    if (!as) return { ...line, problem: `"${get("role")}" is not a role. Use ${Object.values(CERTIFICATE_ROLES).join(", ")}` };
    const email = get("email").toLowerCase();
    if (email && !z.string().email().max(320).safeParse(email).success) return { ...line, problem: `"${email.slice(0, 60)}" is not an email address` };
    const wanted = get("membershipId");
    const member = wanted ? accounts.findUserByIdentity(wanted) : email ? accounts.findUserByIdentity(email) : undefined;
    if (wanted && !member) return { ...line, problem: `No member has the ID ${wanted.slice(0, 40)}` };
    const person: Person = member ? { userId: member.id, role: as, name: "", email: "", institution: "" } : { userId: 0, role: as, name: line.name, email, institution: get("institution").slice(0, 255) };
    const name = member?.name?.trim() || line.name;
    if (!name) return { ...line, problem: "The name is missing" };
    const key = personKey(person);
    if (seen.has(key)) return { ...line, name, problem: "Already on the list" };
    seen.add(key);
    return { ...line, name, member: Boolean(member), person };
  });
}

async function addPeople(activityId: number, people: Person[]) {
  const db = database();
  const taken = new Set((await rowsOf(activityId)).map((r) => personKey(personOf(r))));
  const fresh = people.filter((p) => !taken.has(personKey(p)));
  const rows = fresh.map((p) => ({
    activityId, userId: p.userId, role: p.role, status: "attended" as const,
    metadata: p.userId ? {} : ({ name: p.name, email: p.email || undefined, institution: p.institution || undefined } satisfies ParticipantDetails),
  }));
  if (rows.length) await db.transaction(async (tx) => { for (let i = 0; i < rows.length; i += 200) await tx.insert(activityParticipants).values(rows.slice(i, i + 200)); });
  return rows.length;
}

/** Emails what today's allowance has room for, and says how many are left. */
async function emailCertificates(activity: certs.ActivityRecord, rows: certs.ParticipantRow[]) {
  const withAddress = rows.filter((r) => certs.isIssued(r) && certs.emailOfRow(r));
  const room = Math.max(0, getInvitationSettings().dailyLimit - (await emailsInLastDay()));
  let sent = 0;
  for (const r of withAddress.slice(0, room)) {
    const d = certs.detailsOf(r), c = d.certificate!;
    const queued = await queueCertificateEmail({
      recipientEmail: certs.emailOfRow(r)!, name: c.name, activity: `${activity.title}${certificateWhen(activity)}`, role: CERTIFICATE_ROLES[certificateRole(r.role)].toLowerCase(),
      number: c.number, url: `${portalBaseUrl()}/verify?c=${encodeURIComponent(c.number)}&t=${c.token}`,
    });
    if (queued === null) break;
    await database().update(activityParticipants).set({ metadata: { ...d, certificate: { ...c, emailedAt: new Date().toISOString() } } }).where(eq(activityParticipants.id, r.id));
    sent++;
  }
  return { sent, waiting: withAddress.length - sent, noAddress: rows.length - withAddress.length };
}

const designInput = z.object({ termId: id, design: certificateDesignSchema });

export const activityCertificatesRouter = router({
  open: staff.input(z.object({ activityId: id })).query(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    const term = certs.termOfActivity(activity);
    const lead = certs.leadOf(activity);
    return {
      activity: { id: activity.id, title: activity.title, status: activity.status, when: certificateWhen(activity).trim(), committee: activity.standingCommittee },
      term: { id: term.id, name: term.name, ready: certs.hasSigners(activity) },
      nga: activityDetails(activity.metadata).nga,
      mayDesign: canEditLetter(ctx.user),
      lead: lead && { name: lead.name, title: lead.title, signature: lead.signature, stamp: lead.stamp },
      people: (await rowsOf(activity.id)).filter((r) => r.status !== "cancelled" && r.status !== "no_show").map((r) => {
        const user = r.userId ? accounts.findUserById(r.userId) : undefined;
        const { certificate: c, institution } = certs.detailsOf(r);
        return {
          id: r.id, userId: r.userId, name: certs.nameOfRow(r) || "Former member", role: certificateRole(r.role), member: r.userId > 0,
          membershipId: user?.membershipId ?? null, from: user ? councilOf(user) : institution ?? null, hasEmail: Boolean(certs.emailOfRow(r)),
          certificate: c ? { number: c.number, issuedAt: c.issuedAt, cancelledAt: c.cancelledAt, emailedAt: c.emailedAt, url: certs.certificateUrl(c) } : null,
        };
      }),
    };
  }),

  /** Activities that took place or already have people on their list. */
  overview: staff.query(async ({ ctx }) => {
    const db = database(), people = new Map<number, { people: number; issued: number }>();
    for (const r of await db.select().from(activityParticipants)) {
      if (r.status === "cancelled" || r.status === "no_show") continue;
      const at = people.get(r.activityId) ?? { people: 0, issued: 0 };
      people.set(r.activityId, { people: at.people + 1, issued: at.issued + (certs.isIssued(r) ? 1 : 0) });
    }
    const rows = (await db.select().from(activities).orderBy(desc(activities.startDate), desc(activities.id)).limit(10_000)).filter((a) => a.status === "completed" || people.has(a.id));
    return {
      mayDesign: canEditLetter(ctx.user),
      activities: rows.map((a) => ({ id: a.id, title: a.title, status: a.status, when: certificateWhen(a).trim(), term: certs.termOfActivity(a).name, committee: a.standingCommittee, councils: activityDetails(a.metadata).localCouncils, ready: certs.hasSigners(a), ...(people.get(a.id) ?? { people: 0, issued: 0 }) })),
    };
  }),

  /** How many there are to export, in all and by term. */
  exportCounts: staff.query(async () => {
    const list = await issuedCertificates();
    const terms = new Map<number, { id: number; name: string; listed: number; files: number }>();
    const ready = new Set(withPdf(list));
    for (const e of list) {
      const t = certs.termOfActivity(e.activity), at = terms.get(t.id) ?? { id: t.id, name: t.name, listed: 0, files: 0 };
      terms.set(t.id, { ...at, listed: at.listed + 1, files: at.files + (ready.has(e) ? 1 : 0) });
    }
    return { listed: list.length, files: ready.size, part: EXPORT_PART, terms: Array.from(terms.values()).sort((a, b) => b.id - a.id) };
  }),

  /** Just enough to pick the right member. */
  findMembers: staff.input(z.object({ text: z.string().trim().min(2).max(100) })).query(({ input }) =>
    accounts.searchAccounts(input.text, 40).filter((u) => u.role !== "superadmin").slice(0, 20)
      .map((u) => ({ id: u.id, name: u.name ?? "Unnamed member", membershipId: u.membershipId, council: councilOf(u) }))),

  addMembers: staff.input(z.object({ activityId: id, role, userIds: ids })).mutation(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    const people = input.userIds.filter((u) => accounts.findUserById(u)).map((userId) => ({ userId, role: input.role, name: "", email: "", institution: "" }));
    const added = await addPeople(activity.id, people);
    void logAuditForUser(ctx.user!, "certificate.people_added", { category: "admin", entityType: "activity", entityId: activity.id, after: { role: input.role, added } });
    return { added };
  }),

  checkList: staff.input(z.object({ activityId: id, role, text: z.string().min(1).max(1_000_000) })).mutation(async ({ input }) => {
    await activityOrThrow(input.activityId);
    const taken = new Set((await rowsOf(input.activityId)).map((r) => personKey(personOf(r))));
    return readPeople(input.text, input.role, taken).map(({ person, ...line }) => ({ ...line, role: person?.role ?? null }));
  }),
  addList: staff.input(z.object({ activityId: id, role, text: z.string().min(1).max(1_000_000) })).mutation(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    const taken = new Set((await rowsOf(activity.id)).map((r) => personKey(personOf(r))));
    const added = await addPeople(activity.id, readPeople(input.text, input.role, taken).flatMap((l) => (l.person ? [l.person] : [])));
    void logAuditForUser(ctx.user!, "certificate.people_added", { category: "admin", entityType: "activity", entityId: activity.id, after: { added } });
    return { added };
  }),

  setRole: staff.input(z.object({ activityId: id, id, role })).mutation(async ({ input }) => {
    const [row] = await certs.rowsById(input.activityId, [input.id]);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "This person is no longer on the list." });
    if (certs.isIssued(row)) throw new TRPCError({ code: "CONFLICT", message: "Cancel the certificate first, then change the role and issue it again." });
    await database().update(activityParticipants).set({ role: input.role }).where(eq(activityParticipants.id, row.id));
  }),

  remove: staff.input(z.object({ activityId: id, ids })).mutation(async ({ ctx, input }) => {
    const rows = await certs.rowsById(input.activityId, input.ids);
    // A cancelled certificate must still say so when its code is scanned.
    const kept = rows.filter((r) => certs.detailsOf(r).certificate);
    const gone = rows.filter((r) => !kept.includes(r));
    for (const r of gone) await database().delete(activityParticipants).where(eq(activityParticipants.id, r.id));
    void logAuditForUser(ctx.user!, "certificate.people_removed", { category: "admin", entityType: "activity", entityId: input.activityId, before: { removed: gone.length } });
    return { removed: gone.length, kept: kept.length };
  }),

  /** An extra signatory for this activity, such as its lead. */
  setLead: staff.input(z.object({ activityId: id, lead: signatorySchema.nullable() })).mutation(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    const lead = await problem(() => certs.storeLead(activity, input.lead));
    await database().update(activities).set({ metadata: { ...(activity.metadata as Record<string, unknown> | null), certificateLead: lead } }).where(eq(activities.id, activity.id));
    void logAuditForUser(ctx.user!, "certificate.lead_signatory_saved", { category: "admin", entityType: "activity", entityId: activity.id, after: { name: lead?.name ?? null } });
  }),

  preview: staff.input(z.object({ activityId: id, id })).query(async ({ input }) => {
    const activity = await activityOrThrow(input.activityId);
    const [row] = await certs.rowsById(activity.id, [input.id]);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "This person is no longer on the list." });
    return problem(async () => (await certs.drawCertificate(activity, row)).toString("base64"));
  }),

  issue: staff.input(z.object({ activityId: id, ids, email: z.boolean() })).mutation(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    if (activity.status !== "completed") throw new TRPCError({ code: "BAD_REQUEST", message: "Mark the activity as completed first. Certificates are only for activities that took place." });
    // Bylaws 16.10 and 16.13, for activities proposed with an NEF in the portal.
    if (nefDetails(activity.metadata)) {
      if (!activity.nrfApprovedAt) throw new TRPCError({ code: "BAD_REQUEST", message: "Certificates follow an approved report. Send the NRF of this activity first (bylaws 16.10)." });
      if (reportedLate(activity)) throw new TRPCError({ code: "BAD_REQUEST", message: "This activity was reported after the term in which it was proposed, so no national certificates can be issued (bylaws 16.13)." });
    }
    const term = certs.termOfActivity(activity);
    if (!certs.hasSigners(activity)) throw new TRPCError({ code: "BAD_REQUEST", message: `The ${term.name} ${activityDetails(activity.metadata).nga ? "certificate has no signature of the next VPM" : "certificate has no signatures"} yet. The super admin or the National President adds them under Design and signatures.` });
    const by = ctx.user!.name?.trim() || "National Office";
    const waiting = (await certs.rowsById(activity.id, input.ids)).filter((r) => !certs.isIssued(r) && r.status !== "cancelled" && r.status !== "no_show" && certs.nameOfRow(r));
    const issued = waiting.map((r) => ({ ...r, certificateIssued: true, metadata: { ...certs.detailsOf(r), certificate: certs.newCertificate(r, activity, by) } }));
    await database().transaction(async (tx) => {
      for (const r of issued) await tx.update(activityParticipants).set({ certificateIssued: true, metadata: r.metadata }).where(eq(activityParticipants.id, r.id));
      if (issued.length) await tx.update(activities).set({ certificateIssued: true }).where(eq(activities.id, activity.id));
    });
    void logAuditForUser(ctx.user!, "certificate.issued", { category: "admin", entityType: "activity", entityId: activity.id, after: { numbers: issued.map((r) => r.metadata.certificate.number) } });
    return { issued: issued.length, email: input.email ? await emailCertificates(activity, issued) : null };
  }),

  email: staff.input(z.object({ activityId: id, ids })).mutation(async ({ ctx, input }) => {
    const activity = await activityOrThrow(input.activityId);
    const result = await emailCertificates(activity, (await certs.rowsById(activity.id, input.ids)).filter(certs.isIssued));
    void logAuditForUser(ctx.user!, "certificate.emailed", { category: "admin", entityType: "activity", entityId: activity.id, after: result });
    return result;
  }),

  cancel: staff.input(z.object({ activityId: id, id })).mutation(async ({ ctx, input }) => {
    const [row] = await certs.rowsById(input.activityId, [input.id]);
    if (!row || !certs.isIssued(row)) throw new TRPCError({ code: "CONFLICT", message: "This certificate is not in force. Reload the page." });
    const d = certs.detailsOf(row);
    await database().update(activityParticipants).set({ certificateIssued: false, metadata: { ...d, certificate: { ...d.certificate!, cancelledAt: new Date().toISOString() } } }).where(eq(activityParticipants.id, row.id));
    void logAuditForUser(ctx.user!, "certificate.cancelled", { category: "admin", entityType: "activity", entityId: input.activityId, before: { number: d.certificate!.number } });
  }),

  design: designers.input(z.object({ termId: id.optional() })).query(({ input }) => {
    const { termId, terms } = letterDesignForEditing(input.termId);
    const letter = savedLetterDesign(termId);
    const name = terms.find((t) => t.id === termId)?.name ?? "", next = terms[terms.findIndex((t) => t.id === termId) + 1]?.name ?? null;
    /** From the list of national officials; a signature already on that term's letter comes along. */
    const signer = (position: RegExp, term: string | null, title: string) => {
      const who = term ? listNationalOfficials().find((o) => termKey(o.term) === termKey(term) && o.group === "Executive Board" && position.test(o.position))?.name ?? "" : "";
      const known = who ? letter?.officials.find((o) => nameKey(o.name) === nameKey(who)) : undefined;
      return { name: who, title, signature: known?.signature ? letterAssetUrl(known.signature) : null, stamp: known?.stamp ? letterAssetUrl(known.stamp) : null };
    };
    return {
      termId,
      terms: terms.map(({ id: t, name }) => ({ id: t, name, ready: Boolean(certs.certificateDesign(t)) })),
      saved: certs.certificateDesign(termId),
      wording: certs.DEFAULT_WORDING,
      /** Activity certificates are signed by the term's VPM and VPA (bylaws 16.10), those of the NGA by the next VPM. */
      signers: [signer(/vice.president.*members/i, name, "Vice President for Members, MSA-Pakistan"), signer(/vice.president.*activit/i, name, "Vice President for Activities, MSA-Pakistan")],
      next, nextVpm: signer(/vice.president.*members/i, next, `Vice President for Members, MSA-Pakistan${next ? `, ${next}` : ""}`),
    };
  }),
  sample: designers.input(designInput.extend({ role, committee: z.enum(COMMITTEE_IDS).nullable().optional() })).mutation(({ input }) => problem(async () => (await certs.sampleFor(input.termId, input.design, input.role, input.committee === undefined ? "SCOPH" : input.committee)).toString("base64"))),
  saveDesign: designers.input(designInput).mutation(async ({ ctx, input }) => {
    if (!letterDesignForEditing().terms.some((t) => t.id === input.termId)) throw new TRPCError({ code: "NOT_FOUND", message: "That term no longer exists. Please reload the page." });
    await problem(() => certs.saveCertificateDesign(input.termId, input.design));
    void logAuditForUser(ctx.user!, "certificate.design_saved", { category: "admin", entityType: "certificate_design", entityId: input.termId, after: { signatories: input.design.signatories.map((s) => s.name) } });
  }),
});

/** What anyone may know about a certificate: that it is genuine, whose it is and for what. */
export async function checkCertificate(number: string, token?: string) {
  const training = await findCourseCertificate(number, token);
  if (training) {
    const { certificate: c, record } = training;
    return {
      valid: true as const, cancelled: Boolean(c.cancelledAt), number: c.number, name: c.name, role: "Course completion",
      activity: c.course, when: `on ${new Date(certificateDay(c, record.completedAt)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" })}`,
      issuedAt: c.issuedAt, url: c.cancelledAt || !token ? null : courseCertificateUrl(c),
    };
  }
  const found = token ? await certs.findCertificate(number, token) : await certs.certificateByNumber(number);
  if (!found) return { valid: false as const };
  const { certificate: c, activity, row } = found;
  return {
    valid: true as const, cancelled: Boolean(c.cancelledAt), number: c.number, name: c.name, role: CERTIFICATE_ROLES[certificateRole(row.role)],
    activity: activity.title, when: certificateWhen(activity).trim(), issuedAt: c.issuedAt, url: c.cancelledAt || !token ? null : certs.certificateUrl(c),
  };
}
/** The QR code also carries the token, which opens the PDF. */
export const certificateRouter = router({
  verify: rateLimitedProcedure(40, 15 * 60 * 1000).input(z.object({ number: z.string().min(1).max(60), token: z.string().min(1).max(64).optional() })).query(({ input }) => checkCertificate(input.number, input.token)),
});

export const activityHasCertificates = async (activityId: number): Promise<boolean> => (await certs.issuedCount(activityId)) > 0;
