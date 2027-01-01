/**
 * A member's record: certificates, achievements, positions, activities,
 * investigations and disciplinary action. Most of it is read from the modules
 * that own it; what has no module of its own is kept here.
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { termKey } from "@shared/councilPosts";
import { personKey } from "@shared/councilProfile";
import { CERTIFICATE_ROLES, certificateRole, type CertificateRole } from "@shared/certificates";
import type { PositionInput, PositionRef, RecordEntry, RecordInput } from "@shared/memberRecord";
import { NATIONAL_GROUPS, type NationalGroup } from "@shared/nationalOfficials";
import { activities, activityParticipants } from "../../drizzle/schema.modules";
import { awardNominations, awards, trainingCourses, trainingEnrollments } from "../../drizzle/schema.platform";
import { getDb } from "../db";
import { certificateUrl, detailsOf, isIssued } from "./certificateService";
import { memberCases } from "./disciplinaryService";
import { councilFor, councilProfile, councilTest, membersByName, saveCouncilProfile } from "./localCouncilService";
import { letterTermFor } from "./letterDesignService";
import * as accounts from "./memberAccountService";
import { readEvidence } from "./memberEditRequestService";
import { findNationalOfficial, hasNationalOfficial, listNationalOfficials, removeNationalOfficial, updateNationalOfficial } from "./nationalOfficialService";
import { registerSnapshotStore } from "./snapshotStore";

type State = { nextId: number; entries: RecordEntry[] };
const initial = (): State => ({ nextId: 1, entries: [] });
let state = initial();
const save = registerSnapshotStore("member-records", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });

export function resetMemberRecordsForTests(): void {
  state = initial();
}

export const entriesOf = (userId: number): RecordEntry[] => state.entries.filter((e) => e.userId === userId).sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || b.id - a.id);

const same = (a: RecordInput & { userId: number }, b: RecordInput & { userId: number }) =>
  a.userId === b.userId && a.kind === b.kind && a.on === b.on && personKey(a.title) === personKey(b.title) && personKey(a.issuer) === personKey(b.issuer);
export const hasEntry = (entry: RecordInput & { userId: number }): boolean => state.entries.some((e) => same(e, entry));

export function addEntries(entries: Array<Omit<RecordEntry, "id" | "addedAt">>): RecordEntry[] {
  let { nextId } = state;
  const added = entries.map((e) => ({ ...e, id: nextId++, addedAt: new Date().toISOString() }));
  state = { nextId, entries: [...state.entries, ...added] };
  save();
  return added;
}

/** The entry as it was, or undefined when it is gone. */
export function removeEntry(userId: number, id: number): RecordEntry | undefined {
  const entry = state.entries.find((e) => e.id === id && e.userId === userId);
  if (entry) {
    state = { ...state, entries: state.entries.filter((e) => e !== entry) };
    save();
  }
  return entry;
}

/** The PDF or picture behind an entry, as a data URL. */
export async function recordFile(userId: number, id: number): Promise<string> {
  const file = state.entries.find((e) => e.id === id && e.userId === userId)?.file;
  const data = file ? await readEvidence(file.key) : null;
  if (!data) throw new TRPCError({ code: "NOT_FOUND", message: "This file is no longer available." });
  return data;
}

type Member = NonNullable<ReturnType<typeof accounts.findUserById>>;

/** Terms served, by name within the member's own council; none when two members there share the name. */
function positionsHeld(member: Member) {
  const council = councilFor(member.localCouncil ?? member.institution);
  const name = personKey(member.name);
  if (!council || !name) return [];
  const ours = councilTest(council.institute);
  if (membersByName(accounts.membersWithCouncil().filter((m) => ours(m.localCouncil)))[name] !== member.id) return [];
  return [
    ...listNationalOfficials().filter((o) => personKey(o.name) === name && ours(o.council)).map((o) => ({ source: "national" as const, id: o.id as number | null, title: o.position, body: o.group === "Other" ? "National" : o.group, term: o.term })),
    ...councilProfile(council.institute).officials.filter((o) => personKey(o.name) === name).map((o) => ({ source: "council" as const, id: null, title: o.position, body: council.short, term: o.term.replace("/", "-") })),
  ];
}

const allPositions = (member: Member) => [
  ...positionsHeld(member),
  ...entriesOf(member.id).filter((e) => e.kind === "position").map((e) => ({ source: "added" as const, id: e.id as number | null, title: e.title, body: e.issuer, term: e.on ?? "" })),
].sort((a, b) => b.term.localeCompare(a.term));

/** Changes one of the member's positions where it is kept, or takes it off when `next` is null. */
export function changePosition(member: Member, ref: PositionRef, next: PositionInput | null): void {
  const found = allPositions(member).find((p) => p.source === ref.source && p.id === ref.id && p.title === ref.title && p.term === ref.term);
  if (!found) throw new TRPCError({ code: "CONFLICT", message: "This position was changed in the meantime. Reload the page." });
  const twice = () => new TRPCError({ code: "CONFLICT", message: "This person already has this position in this term." });
  if (found.source === "national") {
    if (!next) return removeNationalOfficial(found.id!);
    const group = next.body === "National" ? "Other" : (next.body as NationalGroup);
    if (!NATIONAL_GROUPS.includes(group)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose the body from the list." });
    const { id, ...official } = findNationalOfficial(found.id!)!;
    const changed = { ...official, group, position: next.title, term: next.term };
    if (hasNationalOfficial(changed, id)) throw twice();
    return updateNationalOfficial(id, changed);
  }
  if (found.source === "council") {
    const { institute } = councilFor(member.localCouncil ?? member.institution)!;
    const profile = councilProfile(institute), name = personKey(member.name);
    const is = (o: (typeof profile.officials)[number], title: string, term: string) => personKey(o.name) === name && o.position === title && o.term.replace("/", "-") === term;
    const at = profile.officials.findIndex((o) => is(o, found.title, found.term));
    if (next && profile.officials.some((o, i) => i !== at && is(o, next.title, next.term))) throw twice();
    const officials = next ? profile.officials.map((o, i) => (i === at ? { ...o, position: next.title, term: next.term } : o)) : profile.officials.filter((_, i) => i !== at);
    return saveCouncilProfile(institute, { ...profile, officials });
  }
  if (!next) return void removeEntry(member.id, found.id!);
  const changed = { title: next.title, issuer: next.body, on: next.term };
  if (state.entries.some((e) => e.id !== found.id && same(e, { ...e, ...changed, kind: "position", userId: member.id }))) throw twice();
  state = { ...state, entries: state.entries.map((e) => (e.id === found.id ? { ...e, ...changed } : e)) };
  save();
}

async function fromDatabase(userId: number) {
  const db = getDb();
  if (!db) return { taken: [], courses: [], won: [] };
  const [taken, courses, won] = await Promise.all([
    db.select({ title: activities.title, date: activities.startDate, role: activityParticipants.role, metadata: activityParticipants.metadata })
      .from(activityParticipants).innerJoin(activities, eq(activities.id, activityParticipants.activityId))
      .where(eq(activityParticipants.userId, userId)).orderBy(desc(activities.startDate)).limit(500),
    db.select({ title: trainingCourses.title, date: trainingEnrollments.completedAt })
      .from(trainingEnrollments).innerJoin(trainingCourses, eq(trainingCourses.id, trainingEnrollments.courseId))
      .where(and(eq(trainingEnrollments.userId, userId), eq(trainingEnrollments.certificateIssued, true))).limit(200),
    db.select({ title: awards.title, date: awardNominations.decidedAt })
      .from(awardNominations).innerJoin(awards, eq(awards.id, awardNominations.awardId))
      .where(and(eq(awardNominations.nomineeId, userId), eq(awardNominations.status, "awarded"))).limit(200),
  ]);
  return { taken, courses, won };
}

const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export type PaperGroup = CertificateRole | "appointment" | "other";
/** Certificates added by hand or imported say their kind only in words. */
export const groupOf = (words: string): PaperGroup =>
  /\bco-?ordinator/i.test(words) ? "coordinator" : /organi[sz]ing (committee|team)|organi[sz]er|\bOC\b/i.test(words) ? "committee" : /particip|attend/i.test(words) ? "participant" : "other";

/** The term a certificate is about: the one it names, else the one it was given in. A term completion is often signed just after the term. */
export function termOfPaper(c: { title: string; details: string; on: string | null }): string | null {
  const named = /\b20\d{2}[-/]\d{2}\b(?![-/]\d)/.exec(`${c.title} ${c.details}`)?.[0];
  const [y, next] = named ? [Number(named.slice(2, 4)), Number(named.slice(5))] : [0, 0];
  if (named && (y + 1) % 100 === next) return termKey(named);
  if (!c.on || c.on.length < 7) return null;
  const at = new Date(`${c.on.length === 7 ? `${c.on}-15` : c.on}T12:00:00Z`);
  return termKey(letterTermFor(/complet/i.test(c.title) ? new Date(at.getTime() - 92 * 86_400_000) : at).name);
}

/** `mayOpen` decides which disciplinary cases this reader sees. */
export async function memberRecord(member: Member, mayOpen: (caseId: number) => boolean) {
  const { taken, courses, won } = await fromDatabase(member.id);
  const added = entriesOf(member.id).map(({ userId: _id, file, addedBy: _by, addedAt: _at, ...e }) => ({ ...e, hasFile: Boolean(file) }));
  const cases = memberCases(member.id).filter((c) => mayOpen(c.id));
  // Cleared cases stay with the investigations; only a real measure is an action.
  const measure = (c: (typeof cases)[number]) => Boolean(c.outcome && c.outcome !== "no_action" && c.outcome !== "dismissed");
  return {
    certificates: [
      ...taken.filter(isIssued).map((a) => ({ title: a.title, issuer: `${CERTIFICATE_ROLES[certificateRole(a.role)]}, MSA-Pakistan`, on: day(a.date), details: `No. ${detailsOf(a).certificate!.number}`, url: certificateUrl(detailsOf(a).certificate!), entryId: null, group: certificateRole(a.role) as PaperGroup })),
      ...added.filter((e) => e.kind === "certificate").map((e) => ({ title: e.title, issuer: e.issuer, on: e.on, details: e.details, url: e.link, entryId: e.hasFile ? e.id : null, group: groupOf(`${e.title} ${e.details}`) })),
      ...courses.map((c) => ({ title: c.title, issuer: "MSA-Pakistan training", on: day(c.date), details: "", url: null, entryId: null, group: "other" as PaperGroup })),
      ...accounts.getMemberDocuments(member.id).filter((d) => d.type !== "Membership Letter" && d.type !== "Membership Card")
        .map((d) => ({ title: d.fileName, issuer: d.type, on: null, details: "", url: d.viewUrl, entryId: null, group: (d.type === "Appointment Letter" ? "appointment" : "other") as PaperGroup })),
    ].map((c) => ({ ...c, term: termOfPaper(c) })),
    achievements: [
      ...added.filter((e) => e.kind === "achievement").map((e) => ({ title: e.title, issuer: e.issuer, on: e.on, details: e.details, url: e.link, entryId: e.hasFile ? e.id : null, group: "other" as PaperGroup })),
      ...won.map((a) => ({ title: a.title, issuer: "MSA-Pakistan award", on: day(a.date), details: "", url: null, entryId: null, group: "other" as PaperGroup })),
    ],
    positions: allPositions(member),
    council: councilFor(member.localCouncil ?? member.institution)?.short ?? "",
    activities: taken.map((a) => ({ title: a.title, role: a.role ?? "participant", on: day(a.date) })),
    investigations: cases.filter((c) => !measure(c)),
    actions: cases.filter(measure),
    /** Entries an official can take off again. */
    added: added.map(({ id, kind, title }) => ({ id, kind, title })),
  };
}
export type MemberRecord = Awaited<ReturnType<typeof memberRecord>>;

/** Approved suspensions and the like; reasons stay in Lifecycle. */
export const membershipChanges = (userId: number) =>
  accounts.listLifecycleCases({ limit: Number.MAX_SAFE_INTEGER }).filter((c) => c.userId === userId && c.status === "approved").map((c) => ({ id: c.id, action: c.action, on: c.requestedAt }));
