/**
 * Courses and what each learner has done in them.
 *
 * A course is a row of training_courses with its lessons in the metadata
 * column. A learner's record is one row of portal_snapshots per course, so a
 * video that reports every few seconds rewrites only that learner's row;
 * training_enrollments holds the number of the enrolment and its state.
 */
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { desc, eq, inArray, like, sql } from "drizzle-orm";
import { COMMITTEES } from "@shared/activities";
import { signersOf } from "@shared/certificates";
import {
  certificateDay, CODE_DIGITS, CODE_LETTERS, courseCertificateCode, courseCertificateNumber, courseLook, type CourseLook, lessonsOf, progressOf, showLength, videoSeconds,
  type CourseCertificate, type CourseInput, type CourseModule, type LearnerRecord,
} from "@shared/training";
import { portalSnapshots } from "../../drizzle/schema";
import { trainingCourses, trainingEnrollments } from "../../drizzle/schema.platform";
import { getDb } from "../db";
import { renderCertificatePdf } from "./certificatePdf";
import { backgroundToDraw, certificateDesign, signatoriesToDraw } from "./certificateService";
import { portalBaseUrl } from "./documentService";
import { letterTermFor } from "./letterDesignService";
import * as accounts from "./memberAccountService";

export class TrainingError extends Error {}
export type Course = CourseInput & { id: number; createdAt: Date; updatedAt: Date };

// Without a database, as in the tests and a first try on a computer.
let memory = { next: 1, courses: [] as Course[], records: new Map<string, LearnerRecord>(), codes: new Map<string, string>() };
export function resetTrainingForTests(): void {
  memory = { next: 1, courses: [], records: new Map(), codes: new Map() };
}

type Row = typeof trainingCourses.$inferSelect;
type Content = CourseLook & Pick<CourseInput, "committee" | "ordered" | "certificate" | "modules">;
const fromRow = (r: Row): Course => {
  const m = (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Partial<Content>;
  return {
    id: r.id, title: r.title, description: r.description ?? "", category: r.category ?? "general", status: r.status ?? "draft", seats: r.maxEnrollments, createdAt: r.createdAt, updatedAt: r.updatedAt,
    ...courseLook.parse(m), committee: m.committee ?? null, ordered: m.ordered ?? true, certificate: m.certificate ?? true, modules: (m.modules as CourseModule[] | undefined) ?? [],
  };
};
const toRow = (c: CourseInput) => ({
  title: c.title, description: c.description, category: c.category, status: c.status, maxEnrollments: c.seats, duration: Math.round(videoSeconds(c) / 60) || null,
  metadata: { ...courseLook.parse(c), committee: c.committee, ordered: c.ordered, certificate: c.certificate, modules: c.modules } satisfies Content,
});

/** Newest first. */
export async function listCourses(): Promise<Course[]> {
  const db = getDb();
  if (!db) return [...memory.courses].reverse();
  return (await db.select().from(trainingCourses).orderBy(desc(trainingCourses.id)).limit(2_000)).map(fromRow);
}
export async function findCourse(id: number): Promise<Course | null> {
  const db = getDb();
  if (!db) return memory.courses.find((c) => c.id === id) ?? null;
  const [row] = await db.select().from(trainingCourses).where(eq(trainingCourses.id, id)).limit(1);
  return row ? fromRow(row) : null;
}
export async function addCourse(input: CourseInput, createdBy: number): Promise<number> {
  const db = getDb();
  if (!db) {
    const now = new Date();
    memory.courses.push({ ...input, id: memory.next, createdAt: now, updatedAt: now });
    return memory.next++;
  }
  const [done] = await db.insert(trainingCourses).values({ ...toRow(input), createdBy });
  return Number(done.insertId);
}
export async function updateCourse(id: number, input: CourseInput): Promise<void> {
  const db = getDb();
  if (!db) memory.courses = memory.courses.map((c) => (c.id === id ? { ...c, ...input, updatedAt: new Date() } : c));
  else await db.update(trainingCourses).set(toRow(input)).where(eq(trainingCourses.id, id));
}
export async function removeCourse(id: number): Promise<void> {
  const db = getDb();
  if (!db) memory.courses = memory.courses.filter((c) => c.id !== id);
  else await db.delete(trainingCourses).where(eq(trainingCourses.id, id));
}

const keyOf = (courseId: number, userId: number) => `training:${courseId}:${userId}`;
export async function recordsOfCourse(courseId: number): Promise<LearnerRecord[]> {
  const db = getDb();
  if (!db) return Array.from(memory.records.values()).filter((r) => r.courseId === courseId).map((r) => structuredClone(r));
  return (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(like(portalSnapshots.name, `training:${courseId}:%`))).map((r) => JSON.parse(r.data) as LearnerRecord);
}
export async function findRecord(courseId: number, userId: number): Promise<LearnerRecord | null> {
  return (await recordsOfLearner(userId, [courseId]))[0] ?? null;
}
export async function recordsOfLearner(userId: number, courseIds: number[]): Promise<LearnerRecord[]> {
  const keys = courseIds.map((c) => keyOf(c, userId)), db = getDb();
  if (!db) return keys.flatMap((k) => (memory.records.has(k) ? [structuredClone(memory.records.get(k)!)] : []));
  if (!keys.length) return [];
  return (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(inArray(portalSnapshots.name, keys))).map((r) => JSON.parse(r.data) as LearnerRecord);
}
/** Learners, finished learners and assignments to mark, by course. */
export async function tally(): Promise<Map<number, { learners: number; completed: number; waiting: number }>> {
  const db = getDb(), out = new Map<number, { learners: number; completed: number; waiting: number }>();
  const rows = db
    ? await db.select({ name: portalSnapshots.name, done: sql<number>`${portalSnapshots.data} LIKE '%"completedAt":"2%'`, waiting: sql<number>`${portalSnapshots.data} LIKE '%"status":"waiting"%'` }).from(portalSnapshots).where(like(portalSnapshots.name, "training:%"))
    : Array.from(memory.records, ([name, r]) => ({ name, done: Number(Boolean(r.completedAt)), waiting: Number(Object.values(r.lessons).some((l) => l.submission?.status === "waiting")) }));
  for (const r of rows) {
    const id = Number(r.name.split(":")[1]), at = out.get(id) ?? { learners: 0, completed: 0, waiting: 0 };
    out.set(id, { learners: at.learners + 1, completed: at.completed + Number(r.done), waiting: at.waiting + Number(r.waiting) });
  }
  return out;
}

async function saveRecord(course: Course, r: LearnerRecord): Promise<void> {
  const db = getDb();
  if (!db) return void memory.records.set(keyOf(r.courseId, r.userId), structuredClone(r));
  const data = JSON.stringify(r), { percent } = progressOf(course, r.lessons);
  await db.insert(portalSnapshots).values({ name: keyOf(r.courseId, r.userId), data }).onDuplicateKeyUpdate({ set: { data } });
  await db.update(trainingEnrollments).set({
    progress: r.completedAt ? 100 : percent, status: r.completedAt ? "completed" : percent ? "in_progress" : "enrolled", passed: r.completedAt ? true : null,
    certificateIssued: Boolean(r.certificate && !r.certificate.cancelledAt), completedAt: r.completedAt ? new Date(r.completedAt) : null,
  }).where(eq(trainingEnrollments.id, r.enrolmentId));
}

/** One change at a time per learner and course: a video reports while a quiz is being sent. */
const queues = new Map<string, Promise<unknown>>();
function inTurn<T>(key: string, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(run);
  queues.set(key, next);
  const clear = () => { if (queues.get(key) === next) queues.delete(key); };
  next.then(clear, clear);
  return next;
}

export const enrol = (course: Course, userId: number): Promise<LearnerRecord> => inTurn(`course:${course.id}`, async () => {
  const before = await findRecord(course.id, userId);
  if (before) return before;
  if (course.seats !== null && ((await tally()).get(course.id)?.learners ?? 0) >= course.seats) throw new TrainingError("All seats in this course are taken.");
  const db = getDb();
  const enrolmentId = db ? Number((await db.insert(trainingEnrollments).values({ courseId: course.id, userId }))[0].insertId) : memory.next++;
  const record: LearnerRecord = { courseId: course.id, userId, enrolmentId, enrolledAt: new Date().toISOString(), lessons: {}, completedAt: null, certificate: null };
  await saveRecord(course, record);
  return record;
});

/** Changes a learner's record, then finishes the course and gives the certificate when that was the last lesson. */
export const changeRecord = <T>(course: Course, userId: number, change: (r: LearnerRecord) => T | Promise<T>): Promise<{ record: LearnerRecord; result: T }> => inTurn(keyOf(course.id, userId), async () => {
  const record = await findRecord(course.id, userId);
  if (!record) throw new TrainingError("Join the course first.");
  const result = await change(record);
  const { done, total } = progressOf(course, record.lessons);
  if (!record.completedAt && total > 0 && done === total) record.completedAt = new Date().toISOString();
  if (record.completedAt && !record.certificate && course.certificate) record.certificate = await newCertificate(course, record);
  await saveRecord(course, record);
  return { record, result };
});

// ── Certificates ────────────────────────────────────────────────────────────

const designOn = (day: Date) => certificateDesign(letterTermFor(day).id);
/** The officials who sign the association's other certificates in the same term. */
export const certificateReady = (on = new Date()): boolean => signersOf(designOn(on), false).length > 0;

const codeKey = (code: string) => `course-certificate:${code}`;
/** Takes a random code for this learner. The name is the table's primary key, so the database itself refuses a code that is taken. */
async function uniqueCode(r: LearnerRecord): Promise<string> {
  const pick = (from: string) => Array.from({ length: 3 }, () => from[randomInt(from.length)]).join("");
  const db = getDb(), data = JSON.stringify({ courseId: r.courseId, userId: r.userId });
  for (let n = 0; n < 5; n++) {
    const code = `${pick(CODE_LETTERS)}-${pick(CODE_DIGITS)}-${pick(CODE_LETTERS)}`;
    if (!db) {
      if (memory.codes.has(code)) continue;
      memory.codes.set(code, data);
      return code;
    }
    const [done] = await db.insert(portalSnapshots).ignore().values({ name: codeKey(code), data });
    if (done.affectedRows === 1) return code;
  }
  throw new Error("No free certificate code was found.");
}

/** Null until the signatures of the term are saved; the next visit to the course tries again. */
async function newCertificate(course: Course, r: LearnerRecord, on = r.completedAt!): Promise<CourseCertificate | null> {
  const name = accounts.findUserById(r.userId)?.name?.trim(), at = new Date(on);
  if (!name || !certificateReady(at)) return null;
  return {
    number: courseCertificateNumber(course, await uniqueCode(r)), token: randomBytes(18).toString("base64url"),
    name, course: course.title, length: videoSeconds(course), issuedAt: new Date().toISOString(), cancelledAt: null,
  };
}

/** An official gives the certificate at any stage of the course. */
export const giveCertificate = (course: Course, userId: number, by: string) => changeRecord(course, userId, async (r) => {
  if (r.certificate) throw new TrainingError(r.certificate.cancelledAt ? "This member's certificate was cancelled. Make it valid again instead." : "This member already has the certificate of this course.");
  if (!course.certificate) throw new TrainingError("This course gives no certificate. Turn certificates on in the course's settings first.");
  const on = r.completedAt ?? new Date().toISOString(), { done, total } = progressOf(course, r.lessons);
  if (!certificateReady(new Date(on))) throw new TrainingError("This term has no signatures yet. Add them under Certificate design first.");
  const certificate = await newCertificate(course, r, on);
  if (!certificate) throw new TrainingError("This member's account has no name, so the certificate can't be printed.");
  r.certificate = r.completedAt ? certificate : { ...certificate, given: { by, done, total, on } };
  return r.certificate;
});

const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });
export async function drawCourseCertificate(course: Course, completedAt: string, c: Pick<CourseCertificate, "name" | "course" | "length" | "issuedAt"> & Partial<CourseCertificate>): Promise<Buffer> {
  const design = designOn(new Date(completedAt));
  const plain = (t: string) => ({ t, bold: false }), bold = (t: string) => ({ t, bold: true });
  return renderCertificatePdf({
    role: "participant", number: c.number ?? null, verifyUrl: c.number && c.token ? `${portalBaseUrl()}/verify?c=${encodeURIComponent(c.number)}&t=${c.token}` : null,
    name: c.name, wording: { line: "of completion", opening: "For successfully completing" }, committee: course.committee, issuedOn: new Date(c.issuedAt),
    sentence: [
      plain("For successfully completing "), bold(`\u201c${c.course},\u201d`),
      plain(` an online ${course.committee ? `${COMMITTEES[course.committee]} ` : ""}course${c.length >= 60 ? ` with ${showLength(c.length)} of video lessons` : ""} by `), bold("MSA-Pakistan"), ...(course.councils ? [plain(" with "), bold(course.councils)] : []), plain(`, on ${day(completedAt)}.`),
    ],
    signatories: design ? await signatoriesToDraw(signersOf(design, false)) : [], background: design ? await backgroundToDraw(design) : null,
  });
}

export const courseCertificateUrl = (c: CourseCertificate, inline = true): string => `/api/certificate-pdf?c=${encodeURIComponent(c.number)}&t=${c.token}${inline ? "&inline=1" : ""}`;

/** By the printed number; with the code from its QR when there is one. */
export async function findCourseCertificate(number: string, token?: string): Promise<{ course: Course; record: LearnerRecord; certificate: CourseCertificate } | null> {
  const code = courseCertificateCode(number), db = getDb();
  if (!code) return null;
  const held = db ? (await db.select({ data: portalSnapshots.data }).from(portalSnapshots).where(eq(portalSnapshots.name, codeKey(code))).limit(1))[0]?.data : memory.codes.get(code);
  if (!held) return null;
  const at = JSON.parse(held) as { courseId: number; userId: number };
  const [course, record] = await Promise.all([findCourse(at.courseId), findRecord(at.courseId, at.userId)]);
  const certificate = record?.certificate;
  if (!course || !certificate || certificate.number !== number.trim().toUpperCase()) return null;
  if (token !== undefined) {
    const a = Buffer.from(certificate.token), b = Buffer.from(token);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  }
  return { course, record, certificate };
}

/** For a member's own record and achievements. */
export async function certificatesOfLearner(userId: number): Promise<Array<{ title: string; completedAt: string; certificate: CourseCertificate }>> {
  const db = getDb();
  const ids = db
    ? (await db.select({ id: trainingEnrollments.courseId }).from(trainingEnrollments).where(eq(trainingEnrollments.userId, userId)).limit(500)).map((r) => r.id)
    : memory.courses.map((c) => c.id);
  return (await recordsOfLearner(userId, Array.from(new Set(ids)))).flatMap((r) => (r.certificate && !r.certificate.cancelledAt ? [{ title: r.certificate.course, completedAt: certificateDay(r.certificate, r.completedAt), certificate: r.certificate }] : []));
}

/** Every video a course uses. Fails rather than guess when the courses can't be read. */
export async function videosInUse(): Promise<Set<string>> {
  return new Set((await listCourses()).flatMap((c) => lessonsOf(c)).flatMap((l) => (l.kind === "video" && l.source?.type === "file" ? [l.source.id] : [])));
}
