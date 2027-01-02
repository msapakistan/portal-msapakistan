/** Training: members join courses, watch, answer and hand in; officials with the training area build courses and mark. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  attemptsLeft, courseInput, courseLook, lessonProblem, lessonsOf, markQuiz, MAX_VIDEO_BYTES, mergeRanges, openLessons, progressOf, readYoutubeId, secondsIn, SUBMISSION_FILE_MB, VIDEO_ID, videoSeconds, WATCHED,
  type LearnerRecord, type Lesson, type LessonKind, type LessonOf, type LessonRecord,
} from "@shared/training";
import { accessLevel, isModuleEnabled, officialAccess } from "./config/modulePermissionService";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { validateUpload } from "./_core/uploads";
import { logAuditForUser } from "./config/auditService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";
import { automaticEmails } from "./services/testPhase";
import * as store from "./services/trainingService";
import * as videos from "./services/trainingVideo";

const id = z.number().int().positive();
const lessonId = z.string().min(1).max(40);
const wrong = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
const gone = (message = "This course is no longer available.") => new TRPCError({ code: "NOT_FOUND", message });
/** The services' own messages are written for people. */
const say = <T>(run: () => Promise<T>) => run().catch((e) => { throw e instanceof store.TrainingError || e instanceof videos.VideoError ? wrong(e.message) : e; });

// ── What a learner sees ─────────────────────────────────────────────────────

/** A lesson without what would give the quiz away. */
function shownLesson(l: Lesson, courseId: number, r: LessonRecord | undefined, open: boolean) {
  const base = { id: l.id, title: l.title, kind: l.kind as LessonKind, open, done: Boolean(r?.doneAt), seconds: l.kind === "video" ? l.seconds : 0, questions: l.kind === "quiz" ? l.questions.length : 0 };
  if (!open) return { ...base, body: "", video: null, link: "", quiz: null, assignment: null };
  const last = r?.attempts?.at(-1), left = l.kind === "quiz" ? attemptsLeft(l, r) : null;
  /** The right answers are shown once they can no longer be used. */
  const reveal = Boolean(r?.doneAt) || (Boolean(last) && left === 0);
  return {
    ...base, body: l.body, link: l.kind === "reading" ? l.link : "",
    video: l.kind === "video" && l.source
      ? { source: l.source.type === "file" ? { type: "file" as const, url: `/api/training-video/${l.source.id}?course=${courseId}` } : { type: "youtube" as const, id: l.source.id }, seconds: l.seconds, watched: r?.watched ?? [], position: r?.position ?? 0 }
      : null,
    quiz: l.kind === "quiz" ? {
      passMark: l.passMark, attempts: l.attempts, left, shuffle: l.shuffle, tries: r?.attempts?.length ?? 0, best: r?.attempts?.length ? Math.max(...r.attempts.map((a) => a.score)) : null,
      questions: l.questions.map((q) => ({ id: q.id, text: q.text, options: q.options, several: q.correct.length > 1, correct: reveal ? q.correct : null, explanation: reveal ? q.explanation : "" })),
      last: last ? { score: last.score, passed: last.passed, answers: last.answers, wrong: last.wrong, at: last.at } : null,
    } : null,
    assignment: l.kind === "assignment" ? {
      file: l.file, passMark: l.passMark,
      sent: r?.submission ? { text: r.submission.text, link: r.submission.link, fileName: r.submission.file?.name ?? null, at: r.submission.at, status: r.submission.status, score: r.submission.score, feedback: r.submission.feedback } : null,
    } : null,
  };
}
const summary = (c: store.Course) => {
  const all = lessonsOf(c), count = (k: LessonKind) => all.filter((l) => l.kind === k).length;
  return {
    id: c.id, ...courseLook.parse(c), title: c.title, description: c.description, category: c.category, committee: c.committee, status: c.status, certificate: c.certificate, ordered: c.ordered, seats: c.seats,
    lessons: all.length, videos: count("video"), quizzes: count("quiz"), assignments: count("assignment"), seconds: videoSeconds(c),
  };
};
function shownCourse(c: store.Course, r: LearnerRecord | null, everything = false) {
  const done = r?.lessons ?? {}, open = everything ? new Set(lessonsOf(c).map((l) => l.id)) : r ? openLessons(c, done) : new Set<string>();
  const cert = r?.certificate && !r.certificate.cancelledAt ? r.certificate : null;
  return {
    ...summary(c), joined: Boolean(r), progress: progressOf(c, done), completedAt: r?.completedAt ?? null,
    certificateUrl: cert ? store.courseCertificateUrl(cert) : null, certificateNumber: cert?.number ?? null,
    modules: c.modules.map((m) => ({ id: m.id, title: m.title, lessons: m.lessons.map((l) => shownLesson(l, c.id, done[l.id], open.has(l.id))) })),
  };
}

const courseFor = async (courseId: number, userId: number) => {
  const c = await store.findCourse(courseId);
  // A closed course stays open to those already in it.
  if (!c || c.status === "draft" || (c.status === "archived" && !(await store.findRecord(courseId, userId)))) throw gone();
  return c;
};
/** Runs a change on one lesson the learner may open now. */
async function onLesson<K extends LessonKind, T>(userId: number, at: { courseId: number; lessonId: string }, kind: K, change: (l: LessonOf<K>, r: LessonRecord, record: LearnerRecord) => T | Promise<T>) {
  const course = await courseFor(at.courseId, userId), lesson = lessonsOf(course).find((l) => l.id === at.lessonId);
  if (!lesson || lesson.kind !== kind) throw gone("This lesson has changed. Reload the page.");
  return say(async () => {
    const { record, result } = await store.changeRecord(course, userId, (r) => {
      if (!openLessons(course, r.lessons).has(lesson.id)) throw new store.TrainingError("Finish the lessons before this one first.");
      return change(lesson as LessonOf<K>, (r.lessons[lesson.id] ??= {}), r);
    });
    return { result, completed: Boolean(record.completedAt), done: Boolean(record.lessons[lesson.id].doneAt) };
  });
}
const at = z.object({ courseId: id, lessonId });

/** Switching the module off closes courses for members too, not only the officials' pages. */
const learning = protectedProcedure.use(({ ctx, next }) => {
  if (!isModuleEnabled("training")) throw new TRPCError({ code: "FORBIDDEN", message: "This module is not available yet. Please contact the Superadmin." });
  return next({ ctx });
});

export const trainingRouter = router({
  list: learning.query(async ({ ctx }) => {
    const all = await store.listCourses(), mine = new Map((await store.recordsOfLearner(ctx.user!.id, all.map((c) => c.id))).map((r) => [r.courseId, r]));
    const counts = all.some((c) => c.seats !== null) ? await store.tally() : null;
    return all.filter((c) => c.status === "published" || (c.status === "archived" && mine.has(c.id))).map((c) => {
      const r = mine.get(c.id);
      return { ...summary(c), joined: Boolean(r), progress: progressOf(c, r?.lessons ?? {}), completedAt: r?.completedAt ?? null, full: !r && c.seats !== null && (counts?.get(c.id)?.learners ?? 0) >= c.seats };
    });
  }),
  open: learning.input(z.object({ id })).query(async ({ ctx, input }) => {
    const course = await courseFor(input.id, ctx.user!.id);
    let record = await store.findRecord(course.id, ctx.user!.id);
    // The term's signatures, or the end of a changed course, may have come since the last visit.
    if (record && course.certificate && !record.certificate && (record.completedAt ? store.certificateReady(new Date(record.completedAt)) : progressOf(course, record.lessons).percent === 100)) record = (await store.changeRecord(course, ctx.user!.id, () => undefined)).record;
    return shownCourse(course, record);
  }),
  join: learning.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const course = await courseFor(input.id, ctx.user!.id);
    if (course.status !== "published") throw gone();
    await say(() => store.enrol(course, ctx.user!.id));
    void logAuditForUser(ctx.user!, "training.joined", { category: "member", entityType: "training_course", entityId: course.id });
  }),
  /** Which parts of a video played since the last report. */
  watch: learning.input(at.extend({ played: z.array(z.tuple([z.number().min(0).max(40_000), z.number().min(0).max(40_000)])).max(200), position: z.number().min(0).max(40_000) })).mutation(({ ctx, input }) =>
    onLesson(ctx.user!.id, input, "video", (l, r, record) => {
      const now = Date.now(), before = r.watched ?? [], next = mergeRanges(before, input.played, l.seconds);
      // At double speed a second on the clock covers two of the video; more than that was not watched.
      const possible = ((now - Date.parse(r.seenAt ?? record.enrolledAt)) / 1000) * 2.2 + 20;
      if (secondsIn(next) - secondsIn(before) <= possible) r.watched = next;
      r.position = Math.min(input.position, l.seconds);
      r.seenAt = new Date(now).toISOString();
      if (!r.doneAt && secondsIn(r.watched ?? []) >= l.seconds * WATCHED) r.doneAt = r.seenAt;
      return { watched: secondsIn(r.watched ?? []) };
    })),
  read: learning.input(at).mutation(({ ctx, input }) => onLesson(ctx.user!.id, input, "reading", (_l, r) => { r.doneAt ??= new Date().toISOString(); })),
  answer: learning.input(at.extend({ answers: z.record(z.string().max(40), z.array(z.string().max(40)).max(8)) })).mutation(({ ctx, input }) =>
    onLesson(ctx.user!.id, input, "quiz", (l, r) => {
      if (r.doneAt) throw new store.TrainingError("You have already passed this quiz.");
      if (attemptsLeft(l, r) === 0) throw new store.TrainingError("You have used all your attempts. Ask the National Office for another one.");
      const missing = l.questions.filter((q) => !input.answers[q.id]?.length).length;
      if (missing) throw new store.TrainingError(missing === 1 ? "One question has no answer yet." : `${missing} questions have no answer yet.`);
      const marked = { at: new Date().toISOString(), ...markQuiz(l, input.answers) };
      r.attempts = [...(r.attempts ?? []), marked].slice(-50);
      if (marked.passed) r.doneAt = marked.at;
      return { score: marked.score, passed: marked.passed };
    })),
  handIn: learning.input(at.extend({
    text: z.string().trim().max(20_000), link: z.union([z.literal(""), z.string().trim().max(500).regex(/^https:\/\//i, "Links must start with https://")]),
    file: z.object({ name: z.string().trim().min(1).max(200), data: z.string().max(Math.ceil((SUBMISSION_FILE_MB * 1024 ** 2 * 4) / 3) + 100, `The file must be under ${SUBMISSION_FILE_MB} MB.`).regex(/^data:(application\/pdf|image\/(png|jpeg));base64,/, "Send a PDF, PNG or JPEG file.") }).nullable(),
    /** Hand in again with the file already sent. */
    keepFile: z.boolean().default(false),
  })).mutation(async ({ ctx, input }) => {
    if (input.file) {
      const [head, base64] = input.file.data.split(",", 2), problem = validateUpload({ fileName: input.file.name, mimeType: head.slice(5, head.indexOf(";")), base64 }, ["image", "pdf"]);
      if (problem) throw wrong(problem);
    }
    let old: { key: string; name: string } | null = null;
    const done = await onLesson(ctx.user!.id, input, "assignment", async (l, r) => {
      if (r.submission?.status === "passed") throw new store.TrainingError("This assignment has already been passed.");
      if (input.file && !l.file) throw new store.TrainingError("This assignment takes no files.");
      const had = r.submission?.file ?? null, keep = input.keepFile && !input.file ? had : null;
      if (!input.text && !input.link && !input.file && !keep) throw new store.TrainingError("Write your answer, add a link or attach a file.");
      const file = input.file ? (await saveEvidence([input.file]))[0] : keep;
      if (had && had !== file) old = had;
      r.submission = { text: input.text, link: input.link, file, at: new Date().toISOString(), status: "waiting", score: null, feedback: r.submission?.feedback ?? "", by: null, markedAt: null };
    });
    if (old) await deleteEvidence([old]);
    return done;
  }),
  myFile: learning.input(at).query(async ({ ctx, input }) => fileOf(await store.findRecord(input.courseId, ctx.user!.id), input.lessonId)),
});

async function fileOf(r: LearnerRecord | null, lesson: string): Promise<string> {
  const file = r?.lessons[lesson]?.submission?.file, data = file && (await readEvidence(file.key));
  if (!data) throw gone("This file is no longer there.");
  return data;
}

/** Officials with the training area see every video; a member those of lessons open to them. */
export async function mayWatch(user: Parameters<typeof officialAccess>[0] & { id: number }, courseId: number, videoId: string): Promise<boolean> {
  if (officialAccess(user, "training").level !== "none") return true;
  if (!isModuleEnabled("training") || accessLevel(user, "training") === "none" || !Number.isInteger(courseId) || courseId < 1) return false;
  const [course, record] = await Promise.all([store.findCourse(courseId), store.findRecord(courseId, user.id)]);
  if (!course || !record || course.status === "draft") return false;
  const open = openLessons(course, record.lessons);
  return lessonsOf(course).some((l) => l.kind === "video" && l.source?.type === "file" && l.source.id === videoId && open.has(l.id));
}

// ── Officials ───────────────────────────────────────────────────────────────

const staff = officialModuleProcedure("training");
const existing = async (n: number) => (await store.findCourse(n)) ?? Promise.reject(gone("This course has been deleted."));
const learner = z.object({ courseId: id, userId: id, lessonId });

export const adminTrainingRouter = router({
  list: staff.query(async () => {
    const counts = await store.tally();
    return (await store.listCourses()).map((c) => ({ ...summary(c), updatedAt: c.updatedAt, learners: 0, completed: 0, waiting: 0, ...counts.get(c.id) }));
  }),
  open: staff.input(z.object({ id })).query(async ({ input }) => {
    const { createdAt: _c, updatedAt: _u, id: courseId, ...course } = await existing(input.id);
    return { id: courseId, course, learners: (await store.tally()).get(courseId)?.learners ?? 0, certificateReady: store.certificateReady() };
  }),
  /** The course as a learner meets it, with every lesson open. */
  preview: staff.input(z.object({ id })).query(async ({ input }) => shownCourse(await existing(input.id), null, true)),
  save: staff.input(z.object({ id: id.nullable(), course: courseInput })).mutation(async ({ ctx, input }) => {
    const before = input.id ? await existing(input.id) : null;
    if (before?.status !== "draft" && input.course.status === "draft" && before && (await store.tally()).get(before.id)?.learners) throw wrong("Members have joined, so the course can't go back to a draft. Close it instead.");
    for (const l of lessonsOf(input.course)) {
      if (l.kind === "video" && l.source?.type === "file" && !(await videos.findVideo(l.source.id))) throw wrong(`The video of "${l.title || "a lesson"}" did not finish uploading. Upload it again.`);
    }
    const saved = before ? (await store.updateCourse(before.id, input.course), before.id) : await store.addCourse(input.course, ctx.user!.id);
    void logAuditForUser(ctx.user!, before ? "training.updated" : "training.added", { category: "admin", entityType: "training_course", entityId: saved, before: before && { title: before.title, status: before.status }, after: { title: input.course.title, status: input.course.status, lessons: lessonsOf(input.course).length } });
    return { id: saved, problems: lessonsOf(input.course).flatMap((l) => { const p = lessonProblem(l); return p ? [{ id: l.id, problem: p }] : []; }) };
  }),
  remove: staff.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const before = await existing(input.id);
    if ((await store.tally()).get(before.id)?.learners) throw wrong("Members have joined, so this course can't be deleted. Close it instead.");
    await store.removeCourse(before.id);
    void logAuditForUser(ctx.user!, "training.removed", { category: "admin", entityType: "training_course", entityId: before.id, before: { title: before.title } });
  }),

  /** Whether YouTube lets this video play on other sites. */
  checkYoutube: staff.input(z.object({ link: z.string().max(2_000) })).mutation(async ({ input }) => {
    const video = readYoutubeId(input.link);
    if (!video) throw wrong("This is not a link to a YouTube video.");
    const answer = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${video}`)}`, { signal: AbortSignal.timeout(8_000), redirect: "error" }).catch(() => null);
    if (answer && [400, 401, 403, 404].includes(answer.status)) throw wrong("YouTube doesn't let this video play outside YouTube. Private videos never do: set its visibility to Unlisted and allow embedding in YouTube Studio, or upload the file here.");
    const about = answer?.ok ? ((await answer.json().catch(() => null)) as { title?: unknown } | null) : null;
    return { id: video, title: typeof about?.title === "string" ? about.title.slice(0, 200) : "" };
  }),
  startVideo: staff.input(z.object({ size: z.number().int().min(1).max(MAX_VIDEO_BYTES, "This video is larger than 2 GB. Export it at 720p and try again.") })).mutation(({ input }) => say(async () => {
    await videos.sweepVideos(await store.videosInUse());
    return { id: await videos.startVideo(input.size) };
  })),
  finishVideo: staff.input(z.object({ id: z.string().regex(VIDEO_ID), size: z.number().int().min(1) })).mutation(({ input }) => say(() => videos.finishVideo(input.id, input.size))),

  sampleCertificate: staff.input(z.object({ id })).query(async ({ input }) => {
    const c = await existing(input.id), now = new Date().toISOString();
    return `data:application/pdf;base64,${(await store.drawCourseCertificate(c, now, { name: "Ayesha Khan", course: c.title, length: videoSeconds(c), issuedAt: now })).toString("base64")}`;
  }),

  learners: staff.input(z.object({ id })).query(async ({ input }) => {
    const course = await existing(input.id), all = lessonsOf(course);
    return {
      title: course.title,
      learners: (await store.recordsOfCourse(course.id)).map((r) => {
        const u = accounts.findUserById(r.userId), tries = all.flatMap((l) => (l.kind === "quiz" && r.lessons[l.id]?.attempts?.length ? [{ l, r: r.lessons[l.id] }] : []));
        return {
          userId: r.userId, name: u?.name?.trim() || "Former member", membershipId: u?.membershipId ?? null, council: u?.localCouncil ?? u?.institution ?? null,
          joinedAt: r.enrolledAt, completedAt: r.completedAt, progress: progressOf(course, r.lessons), certificate: r.certificate && { number: r.certificate.number, cancelledAt: r.certificate.cancelledAt, given: r.certificate.given ?? null, url: store.courseCertificateUrl(r.certificate) },
          quizzes: tries.map(({ l, r: q }) => ({ lessonId: l.id, title: l.title, tries: q.attempts!.length, best: Math.max(...q.attempts!.map((a) => a.score)), passed: Boolean(q.doneAt), stuck: !q.doneAt && attemptsLeft(l, q) === 0 })),
        };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      handedIn: (await store.recordsOfCourse(course.id)).flatMap((r) => all.flatMap((l) => {
        const s = r.lessons[l.id]?.submission;
        if (l.kind !== "assignment" || !s) return [];
        const u = accounts.findUserById(r.userId);
        return [{ userId: r.userId, lessonId: l.id, lesson: l.title, task: l.body, passMark: l.passMark, name: u?.name?.trim() || "Former member", membershipId: u?.membershipId ?? null, ...s, file: s.file?.name ?? null }];
      })).sort((a, b) => a.at.localeCompare(b.at)),
    };
  }),
  file: staff.input(learner).query(async ({ ctx, input }) => {
    void logAuditForUser(ctx.user!, "training.assignment_opened", { category: "member", entityType: "training_course", entityId: input.courseId, after: { member: input.userId } });
    return fileOf(await store.findRecord(input.courseId, input.userId), input.lessonId);
  }),
  mark: staff.input(learner.extend({ score: z.number().int().min(0).max(100), feedback: z.string().trim().max(5_000), sentAt: z.string() })).mutation(async ({ ctx, input }) => {
    const course = await existing(input.courseId), lesson = lessonsOf(course).find((l) => l.id === input.lessonId);
    if (lesson?.kind !== "assignment") throw gone("This assignment has been removed from the course.");
    const passed = input.score >= lesson.passMark;
    if (!passed && !input.feedback) throw wrong("Say what has to be better, so the member knows what to change.");
    const { record } = await say(() => store.changeRecord(course, input.userId, (r) => {
      const s = r.lessons[lesson.id]?.submission;
      if (!s) throw new store.TrainingError("Nothing was handed in.");
      if (s.at !== input.sentAt) throw new store.TrainingError("The member has handed in a newer version. Reload the page.");
      if (r.certificate && !r.certificate.given && !passed) throw new store.TrainingError("This member already has the certificate of this course.");
      Object.assign(s, { status: passed ? "passed" : "returned", score: input.score, feedback: input.feedback, by: ctx.user!.name?.trim() || "National Office", markedAt: new Date().toISOString() });
      if (passed) r.lessons[lesson.id].doneAt ??= s.markedAt!;
      else {
        delete r.lessons[lesson.id].doneAt;
        r.completedAt = null;
      }
    }));
    void logAuditForUser(ctx.user!, "training.assignment_marked", { category: "admin", entityType: "training_course", entityId: course.id, after: { member: input.userId, lesson: lesson.title, score: input.score, passed } });
    const more = record.completedAt && record.certificate ? " You have finished the course, and your certificate is ready." : "";
    sendNotice(ctx.user!, { userIds: [input.userId], email: automaticEmails(), title: `Your assignment: ${lesson.title}`.slice(0, 200), body: `${passed ? `You passed this assignment of the course "${course.title}" with ${input.score}%.${more}` : `Your assignment of the course "${course.title}" needs changes. You can hand it in again.`}${input.feedback ? `\n\n${input.feedback}` : ""}` });
  }),
  moreAttempts: staff.input(learner).mutation(async ({ ctx, input }) => {
    const course = await existing(input.courseId);
    await say(() => store.changeRecord(course, input.userId, (r) => { const q = r.lessons[input.lessonId]; if (q?.attempts) q.extra = (q.extra ?? 0) + 1; }));
    void logAuditForUser(ctx.user!, "training.attempt_given", { category: "admin", entityType: "training_course", entityId: course.id, after: { member: input.userId } });
  }),
  giveCertificate: staff.input(z.object({ courseId: id, userId: id })).mutation(async ({ ctx, input }) => {
    const course = await existing(input.courseId);
    const { result } = await say(() => store.giveCertificate(course, input.userId, ctx.user!.name?.trim() || "National Office"));
    void logAuditForUser(ctx.user!, "certificate.issued", { category: "admin", entityType: "training_course", entityId: course.id, after: { member: input.userId, number: result.number, lessonsDone: result.given?.done ?? null, lessons: result.given?.total ?? null } });
    sendNotice(ctx.user!, { userIds: [input.userId], email: automaticEmails(), title: `Your certificate: ${course.title}`.slice(0, 200), body: `The National Office has issued your certificate for the course "${course.title}". Its number is ${result.number}. You find it on the course's page and under My achievements.` });
  }),
  setCertificate: staff.input(z.object({ courseId: id, userId: id, cancelled: z.boolean() })).mutation(async ({ ctx, input }) => {
    const course = await existing(input.courseId);
    await say(() => store.changeRecord(course, input.userId, (r) => {
      if (!r.certificate) throw new store.TrainingError("This member has no certificate yet.");
      r.certificate.cancelledAt = input.cancelled ? new Date().toISOString() : null;
    }));
    void logAuditForUser(ctx.user!, input.cancelled ? "certificate.cancelled" : "certificate.restored", { category: "admin", entityType: "training_course", entityId: course.id, after: { member: input.userId } });
  }),
});
