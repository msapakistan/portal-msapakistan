/**
 * Activity certificates. Each belongs to a row of activity_participants, so a
 * member's are found with their activities. Designs (wording, signatures,
 * stamps) are kept per term in the database and never in the code.
 */
import { randomBytes, timingSafeEqual } from "crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  certificateNumber, certificateRole, certificateRowId, certificateSentence, DEFAULT_WORDING, signersOf,
  type CertificateDesign, type CertificateRole, type IssuedCertificate, type ParticipantDetails, type Signatory,
} from "@shared/certificates";
import { activityDetails } from "@shared/activities";
import type { LetterTerm } from "@shared/letterTerms";
import { activities, activityParticipants } from "../../drizzle/schema.modules";
import { getDb } from "../db";
import { renderCertificatePdf } from "./certificatePdf";
import { portalBaseUrl } from "./documentService";
import { letterTermFor } from "./letterDesignService";
import * as accounts from "./memberAccountService";
import { deleteEvidence, readEvidence, saveEvidence } from "./memberEditRequestService";
import { registerSnapshotStore } from "./snapshotStore";

export class CertificateError extends Error {}

type State = { designs: Record<number, CertificateDesign> };
let state: State = { designs: {} };
const save = registerSnapshotStore("activity-certificates", () => state, (saved: Partial<State>) => { state = { designs: {}, ...saved }; });
export function resetCertificatesForTests(): void {
  state = { designs: {} };
}

export type ActivityRecord = typeof activities.$inferSelect;
export type ParticipantRow = typeof activityParticipants.$inferSelect;
export const detailsOf = (row: Pick<ParticipantRow, "metadata">): ParticipantDetails => (row.metadata && typeof row.metadata === "object" ? (row.metadata as ParticipantDetails) : {});
/** True once the officials who sign this activity's certificates are saved for its term. */
export const hasSigners = (a: ActivityRecord): boolean => signersOf(certificateDesign(termOfActivity(a).id), activityDetails(a.metadata).nga).length > 0;
export const isIssued = (row: Pick<ParticipantRow, "metadata">): boolean => {
  const c = detailsOf(row).certificate;
  return Boolean(c && !c.cancelledAt);
};

/** Certificates carry the officials of the term the activity ended in. */
export const termOfActivity = (a: Pick<ActivityRecord, "startDate" | "endDate" | "createdAt">): LetterTerm => letterTermFor(a.endDate ?? a.startDate ?? a.createdAt);
export const certificateDesign = (termId: number): CertificateDesign | null => state.designs[termId] ?? null;

const picturesOf = (d: CertificateDesign | null): string[] => (d ? [d.background, ...[...d.signatories, ...(d.nga ? [d.nga] : [])].flatMap((s) => [s.signature, s.stamp])] : []).filter((p): p is string => Boolean(p));
/** One extra signatory an activity may have, such as its lead. */
export const leadOf = (a: Pick<ActivityRecord, "metadata">): Signatory | null => (a.metadata as { certificateLead?: Signatory } | null)?.certificateLead ?? null;

/** Stores new pictures; a key is accepted only when it was already part of `before`. */
async function storePictures<T>(before: string[], make: (take: (p: string | null) => Promise<string | null>) => Promise<T>): Promise<T> {
  return make(async (p) => {
    if (!p) return null;
    if (p.startsWith("data:")) return (await saveEvidence([{ name: "certificate picture", data: p }]))[0].key;
    if (!before.includes(p)) throw new CertificateError("A picture in this design is missing. Please add it again.");
    return p;
  });
}
const dropUnused = (before: string[], after: string[]) => deleteEvidence(before.filter((k) => !after.includes(k)).map((key) => ({ key, name: "" })));

export async function saveCertificateDesign(termId: number, input: CertificateDesign): Promise<void> {
  const before = picturesOf(certificateDesign(termId));
  await drawSample(input, before);
  const design = await storePictures(before, async (take) => ({
    ...input,
    background: await take(input.background),
    signatories: await Promise.all(input.signatories.map(async (s) => ({ ...s, signature: await take(s.signature), stamp: await take(s.stamp) }))),
    nga: input.nga ? { ...input.nga, signature: await take(input.nga.signature), stamp: await take(input.nga.stamp) } : null,
  }));
  state = { designs: { ...state.designs, [termId]: design } };
  save();
  await dropUnused(before, picturesOf(design));
}

/** The lead as it should be kept with the activity. */
export async function storeLead(activity: ActivityRecord, input: Signatory | null): Promise<Signatory | null> {
  const old = leadOf(activity);
  const before = [old?.signature, old?.stamp].filter((p): p is string => Boolean(p));
  const lead = input && (await storePictures(before, async (take) => ({ ...input, signature: await take(input.signature), stamp: await take(input.stamp) })));
  await dropUnused(before, [lead?.signature, lead?.stamp].filter((p): p is string => Boolean(p)));
  return lead;
}

const pictures = new Map<string, Buffer>();
async function bytes(picture: string | null): Promise<Buffer | null> {
  if (!picture) return null;
  const kept = pictures.get(picture);
  if (kept) return kept;
  const data = picture.startsWith("data:") ? picture : await readEvidence(picture);
  if (!data) return null;
  const buf = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
  if (!picture.startsWith("data:")) {
    // A term has a handful; the cap only guards against growth over years.
    if (pictures.size > 60) pictures.clear();
    pictures.set(picture, buf);
  }
  return buf;
}
/** Signatories with their pictures read, for a certificate drawn elsewhere. */
export const signatoriesToDraw = (list: Signatory[]) => withPictures(list);
export const backgroundToDraw = (design: CertificateDesign) => bytes(design.background);
const withPictures = (list: Signatory[]) => Promise.all(list.map(async (s) => ({ ...s, signature: await bytes(s.signature), stamp: await bytes(s.stamp) })));

const SAMPLE = {
  title: "Sample Activity", type: "workshop", activityLevel: "national", standingCommittee: "SCOPH", mode: "in_person",
  startDate: new Date("2026-04-17T00:00:00Z"), endDate: null, metadata: { localCouncils: ["MSA-Pakistan KEMU LC", "MSA-Pakistan RMU LC"] },
};
/** The design as the editor has it, with made-up details. */
export async function drawSample(design: CertificateDesign, mayUse: string[], role: CertificateRole = "participant", committee: string | null = SAMPLE.standingCommittee): Promise<Buffer> {
  if (picturesOf(design).some((p) => !p.startsWith("data:") && !mayUse.includes(p))) throw new CertificateError("A picture in this design is missing. Please add it again.");
  try {
    return await renderCertificatePdf({
      role, number: certificateNumber(0, role, committee, 2026), verifyUrl: `${portalBaseUrl()}/verify?c=sample&t=sample`,
      name: "Ayesha Khan", wording: design.wording[role], sentence: certificateSentence({ ...SAMPLE, standingCommittee: committee }, design.wording[role].opening), committee, issuedOn: new Date(), signatories: await withPictures(design.signatories), background: await bytes(design.background),
    });
  } catch {
    throw new CertificateError("One of the pictures can't be used. Try saving it again as PNG.");
  }
}
export const sampleFor = (termId: number, design: CertificateDesign, role: CertificateRole, committee: string | null) => drawSample(design, picturesOf(certificateDesign(termId)), role, committee);

export const nameOfRow = (row: ParticipantRow): string => (row.userId ? accounts.findUserById(row.userId)?.name : detailsOf(row).name)?.trim() || "";
export const emailOfRow = (row: ParticipantRow): string | null => (row.userId ? accounts.findUserById(row.userId)?.email : detailsOf(row).email) || null;

export const certificateUrl = (c: IssuedCertificate, inline = true): string => `/api/certificate-pdf?c=${encodeURIComponent(c.number)}&t=${c.token}${inline ? "&inline=1" : ""}`;

export async function drawCertificate(activity: ActivityRecord, row: ParticipantRow): Promise<Buffer> {
  const term = termOfActivity(activity);
  const design = certificateDesign(term.id);
  const signers = signersOf(design, activityDetails(activity.metadata).nga);
  if (!design || !signers.length) throw new CertificateError(`The ${term.name} certificate has no signatures yet.`);
  const issued = detailsOf(row).certificate;
  const live = issued && !issued.cancelledAt ? issued : null;
  const wording = design.wording[certificateRole(row.role)];
  const lead = leadOf(activity);
  return renderCertificatePdf({
    role: certificateRole(row.role),
    number: live?.number ?? null,
    verifyUrl: live ? `${portalBaseUrl()}/verify?c=${encodeURIComponent(live.number)}&t=${live.token}` : null,
    name: live?.name ?? nameOfRow(row),
    wording, sentence: certificateSentence(activity, wording.opening), committee: activity.standingCommittee,
    issuedOn: live ? new Date(live.issuedAt) : new Date(),
    signatories: await withPictures([...(lead ? [lead] : []), ...signers].slice(0, 3)),
    background: await bytes(design.background),
  });
}

export const newCertificate = (row: ParticipantRow, activity: ActivityRecord, issuedBy: string): IssuedCertificate => ({
  number: certificateNumber(row.id, certificateRole(row.role), activity.standingCommittee, (activity.endDate ?? activity.startDate ?? new Date()).getUTCFullYear()),
  token: randomBytes(18).toString("base64url"), name: nameOfRow(row), issuedAt: new Date().toISOString(), issuedBy, cancelledAt: null, emailedAt: null,
});

/** The certificate a number and its code belong to, cancelled ones included; null when they don't match. */
export async function findCertificate(number: string, token: string) {
  const found = await certificateByNumber(number);
  if (!found) return null;
  const a = Buffer.from(found.certificate.token), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b) ? found : null;
}

/** By the printed number alone: enough to compare with the paper, not to download it. */
export async function certificateByNumber(number: string) {
  const id = certificateRowId(number);
  const db = getDb();
  if (!id || !db) return null;
  const [row] = await db.select().from(activityParticipants).where(eq(activityParticipants.id, id)).limit(1);
  const certificate = row && detailsOf(row).certificate;
  if (!certificate || certificate.number !== number.trim().toUpperCase()) return null;
  const [activity] = await db.select().from(activities).where(eq(activities.id, row.activityId)).limit(1);
  return activity ? { row, activity, certificate } : null;
}

export async function issuedCount(activityId: number): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  const rows = await db.select({ metadata: activityParticipants.metadata }).from(activityParticipants).where(and(eq(activityParticipants.activityId, activityId), eq(activityParticipants.certificateIssued, true)));
  return rows.filter(isIssued).length;
}

export async function rowsById(activityId: number, ids: number[]): Promise<ParticipantRow[]> {
  const db = getDb();
  return db && ids.length ? db.select().from(activityParticipants).where(and(eq(activityParticipants.activityId, activityId), inArray(activityParticipants.id, ids))) : [];
}

export { DEFAULT_WORDING };
