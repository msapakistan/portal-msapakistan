/** Training courses: modules of video lessons, readings, quizzes and assignments, and what a learner has done in them. */
import { z } from "zod";
import { COMMITTEE_IDS } from "./activities";

export const COURSE_CATEGORIES = {
  general: "General", leadership: "Leadership and soft skills", medical: "Medical education", public_health: "Public health", research: "Research",
  advocacy: "Advocacy and human rights", exchange: "Exchanges", governance: "MSA-Pakistan and governance",
} as const;
export type CourseCategory = keyof typeof COURSE_CATEGORIES;
/** Courses imported from a spreadsheet may carry any word. */
export const categoryLabel = (c: string | null | undefined): string => (c && Object.hasOwn(COURSE_CATEGORIES, c) ? COURSE_CATEGORIES[c as CourseCategory] : c || COURSE_CATEGORIES.general);

export const COURSE_STATUS = { draft: "Draft", published: "Published", archived: "Closed" } as const;
export type CourseStatus = keyof typeof COURSE_STATUS;
export const LESSON_KINDS = { video: "Video", reading: "Reading", quiz: "Quiz", assignment: "Assignment" } as const;
export type LessonKind = keyof typeof LESSON_KINDS;

const text = (max: number) => z.string().trim().max(max);
const key = z.string().regex(/^[A-Za-z0-9_-]{4,40}$/);
/** The eleven characters YouTube gives a video. */
const youtubeId = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "This is not a YouTube video.");
export const VIDEO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const source = z.discriminatedUnion("type", [
  z.object({ type: z.literal("file"), id: z.string().regex(VIDEO_ID), name: text(200), size: z.number().int().min(0) }),
  z.object({ type: z.literal("youtube"), id: youtubeId }),
]);
export type VideoSource = z.infer<typeof source>;

const option = z.object({ id: key, text: text(500) });
const question = z.object({ id: key, text: text(2_000), options: z.array(option).max(8), correct: z.array(key).max(8), explanation: text(2_000) });
export type Question = z.infer<typeof question>;

const common = { id: key, title: text(200), body: text(30_000) };
const lesson = z.discriminatedUnion("kind", [
  z.object({ ...common, kind: z.literal("video"), source: source.nullable(), seconds: z.number().int().min(0).max(36_000) }),
  z.object({ ...common, kind: z.literal("reading"), link: z.union([z.literal(""), z.string().trim().max(500).regex(/^https:\/\//i, "Links must start with https://")]) }),
  z.object({ ...common, kind: z.literal("quiz"), questions: z.array(question).max(100), passMark: z.number().int().min(1).max(100), attempts: z.number().int().min(0).max(20), shuffle: z.boolean() }),
  z.object({ ...common, kind: z.literal("assignment"), passMark: z.number().int().min(0).max(100), file: z.boolean() }),
]);
export type Lesson = z.infer<typeof lesson>;
export type LessonOf<K extends LessonKind> = Extract<Lesson, { kind: K }>;
const courseModule = z.object({ id: key, title: text(200), lessons: z.array(lesson).max(60) });
export type CourseModule = z.infer<typeof courseModule>;

/** What is missing in a lesson before members may see it. */
export function lessonProblem(l: Lesson): string | null {
  if (!l.title) return "it has no title";
  if (l.kind === "video") return !l.source ? "it has no video" : l.seconds < 1 ? "the length of its video is not known yet, so play it once in the editor" : null;
  if (l.kind === "reading") return l.body || l.link ? null : "it has nothing to read";
  if (l.kind === "assignment") return l.body ? null : "it has no instructions";
  if (!l.questions.length) return "it has no questions";
  for (const [i, q] of Array.from(l.questions.entries())) {
    const ids = q.options.map((o) => o.id);
    if (!q.text) return `question ${i + 1} is empty`;
    if (q.options.length < 2 || q.options.some((o) => !o.text)) return `question ${i + 1} needs at least two answers, none of them empty`;
    if (!q.correct.length || q.correct.some((c) => !ids.includes(c))) return `question ${i + 1} has no correct answer marked`;
  }
  return null;
}

const colour = z.string().regex(/^#[0-9a-f]{6}$/i, "Write a colour like #102B46");
/** How a course presents itself. A course saved before these existed has none of them. */
export const courseLook = z.object({
  subtitle: text(200).default(""),
  /** One short line under the title. */
  tagline: text(160).default(""),
  slogan: text(160).default(""),
  organiser: text(150).default(""),
  /** Local Councils that hold the course together, as they should be printed. */
  councils: text(200).default(""),
  level: text(60).default(""),
  /** What the whole course takes, lessons and own work together. */
  hours: text(60).default(""),
  /** Two to five letters, printed in the certificate numbers. */
  code: z.string().trim().toUpperCase().regex(/^([A-Z]{2,5})?$/, "The short code is 2 to 5 letters").default(""),
  brand: z.object({ primary: colour, secondary: colour, accent: colour }).nullable().default(null),
});
export type CourseLook = z.infer<typeof courseLook>;

export const courseInput = courseLook.extend({
  title: text(255).min(1, "Enter a title"),
  description: text(10_000),
  category: text(100),
  committee: z.enum(COMMITTEE_IDS).nullable(),
  status: z.enum(["draft", "published", "archived"]),
  seats: z.number().int().min(1).max(100_000).nullable(),
  /** Each lesson opens when the ones before it are finished. */
  ordered: z.boolean(),
  certificate: z.boolean(),
  modules: z.array(courseModule).max(40),
}).superRefine((c, ctx) => {
  const all = c.modules.flatMap((m) => m.lessons), ids = [...c.modules.map((m) => m.id), ...all.map((l) => l.id)];
  const stop = (message: string) => ctx.addIssue({ code: "custom", message });
  if (new Set(ids).size !== ids.length) stop("Two lessons share the same key. Reload the page.");
  if (c.status !== "published") return;
  if (!all.length) return stop("Add at least one lesson before publishing.");
  for (const m of c.modules) {
    if (!m.title) stop("Every module needs a title.");
    for (const l of m.lessons) {
      const wrong = lessonProblem(l);
      if (wrong) stop(`"${l.title || LESSON_KINDS[l.kind]}" can't be published: ${wrong}.`);
    }
  }
});
export type CourseInput = z.infer<typeof courseInput>;
export const lessonsOf = (c: Pick<CourseInput, "modules">): Lesson[] => c.modules.flatMap((m) => m.lessons);

/** The video a pasted link or embed code is about. */
export function readYoutubeId(link: string): string | null {
  const t = link.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  return /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s"']*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i.exec(t)?.[1] ?? null;
}

// ── What a learner has done ─────────────────────────────────────────────────

/** Parts of a video, in seconds, sorted and never overlapping. */
export type Ranges = Array<[number, number]>;
export function mergeRanges(a: Ranges, b: Ranges, end: number): Ranges {
  const all = [...a, ...b].map(([s, e]): [number, number] => [Math.max(0, s), Math.min(end, e)]).filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0]);
  const out: Ranges = [];
  for (const [s, e] of all) {
    const last = out[out.length - 1];
    // Less than a second apart is the same stretch; players report in steps.
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out.map(([s, e]) => [Math.round(s * 10) / 10, Math.round(e * 10) / 10]);
}
export const secondsIn = (r: Ranges): number => r.reduce((t, [s, e]) => t + e - s, 0);
/** A video counts as watched at this share; credits at the end may be skipped. */
export const WATCHED = 0.9;

export type Attempt = { at: string; score: number; passed: boolean; answers: Record<string, string[]>; wrong: string[] };
export type Submission = {
  text: string; link: string; file: { key: string; name: string } | null; at: string;
  status: "waiting" | "passed" | "returned"; score: number | null; feedback: string; by: string | null; markedAt: string | null;
};
export type LessonRecord = {
  doneAt?: string;
  watched?: Ranges; position?: number; seenAt?: string;
  attempts?: Attempt[];
  /** Attempts an official gave on top of those the quiz allows. */
  extra?: number;
  submission?: Submission;
};
/** `given` when an official issued it before the course was finished: by whom, how far the learner was, and the day printed on it. */
export type CourseCertificate = { number: string; token: string; name: string; course: string; length: number; issuedAt: string; cancelledAt: string | null; given?: { by: string; done: number; total: number; on: string } };
/** The day a certificate names. Finishing the course later doesn't change a certificate already given. */
export const certificateDay = (c: CourseCertificate, completedAt: string | null): string => c.given?.on ?? completedAt ?? c.issuedAt;
export type LearnerRecord = { courseId: number; userId: number; enrolmentId: number; enrolledAt: string; lessons: Record<string, LessonRecord>; completedAt: string | null; certificate: CourseCertificate | null };

/** Ready to go on: done, or an assignment that is with its marker. */
const handled = (r: LessonRecord | undefined) => Boolean(r?.doneAt) || r?.submission?.status === "waiting";
export function openLessons(c: Pick<CourseInput, "modules" | "ordered">, done: LearnerRecord["lessons"]): Set<string> {
  const open = new Set<string>();
  let blocked = false;
  for (const l of lessonsOf(c)) {
    // What was finished stays open when a new lesson is put before it.
    if (!c.ordered || !blocked || done[l.id]?.doneAt) open.add(l.id);
    if (!handled(done[l.id])) blocked = true;
  }
  return open;
}
export function progressOf(c: Pick<CourseInput, "modules">, done: LearnerRecord["lessons"]): { done: number; total: number; percent: number } {
  const all = lessonsOf(c), n = all.filter((l) => done[l.id]?.doneAt).length;
  return { done: n, total: all.length, percent: all.length ? Math.floor((n / all.length) * 100) : 0 };
}

export const attemptsLeft = (l: Pick<LessonOf<"quiz">, "attempts">, r: LessonRecord | undefined): number | null => (l.attempts ? Math.max(0, l.attempts + (r?.extra ?? 0) - (r?.attempts?.length ?? 0)) : null);
/** Every option must be right: a question with several correct answers has no part marks. */
export function markQuiz(l: LessonOf<"quiz">, answers: Record<string, string[]>): Omit<Attempt, "at"> {
  const given = Object.fromEntries(l.questions.map((q) => [q.id, Array.from(new Set(answers[q.id] ?? [])).filter((a) => q.options.some((o) => o.id === a))]));
  const wrong = l.questions.filter((q) => given[q.id].length !== q.correct.length || q.correct.some((c) => !given[q.id].includes(c))).map((q) => q.id);
  const score = Math.round(((l.questions.length - wrong.length) / l.questions.length) * 100);
  return { score, passed: score >= l.passMark, answers: given, wrong };
}

/** Letters and digits that can't be mistaken for each other on paper, and no vowels, so no words. */
export const CODE_LETTERS = "BCDFGHJKMNPQRSTVWXYZ", CODE_DIGITS = "23456789";
/** MSAP-T-MM-XYF-345-GHT: training, the course's short code or else its committee, and a code no other certificate has. */
export const courseCertificateNumber = (course: { code: string; committee: string | null }, unique: string): string => `MSAP-T-${course.code || course.committee?.slice(3) || "GEN"}-${unique}`;
export const courseCertificateCode = (number: string): string | null => /^MSAP-T-[A-Z]{2,5}-([A-Z]{3}-\d{3}-[A-Z]{3})$/.exec(number.trim().toUpperCase())?.[1] ?? null;

const light = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour when it can be read on that background, else white or navy. */
export function readableOn(background: string, wanted?: string): string {
  const contrast = (c: string) => { const [a, b] = [light(c), light(background)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
  return wanted && contrast(wanted) >= 4.5 ? wanted : contrast("#FFFFFF") >= contrast("#12263F") ? "#FFFFFF" : "#12263F";
}

export function showSeconds(s: number): string {
  const t = Math.max(0, Math.floor(s)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
export function showLength(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60);
  return !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
export const videoSeconds = (c: Pick<CourseInput, "modules">): number => lessonsOf(c).reduce((t, l) => t + (l.kind === "video" ? l.seconds : 0), 0);

export const SUBMISSION_FILE_MB = 8;
export const MAX_VIDEO_BYTES = 2 * 1024 ** 3;
export const VIDEO_PART_BYTES = 8 * 1024 ** 2;
