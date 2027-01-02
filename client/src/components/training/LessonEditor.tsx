import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { lessonProblem, LESSON_KINDS, type Lesson, type LessonOf, type Question } from "@shared/training";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VideoSource } from "./VideoSource";

export const newKey = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const newQuestion = (): Question => ({ id: newKey(), text: "", options: [{ id: newKey(), text: "" }, { id: newKey(), text: "" }], correct: [], explanation: "" });
export function newLesson(kind: Lesson["kind"]): Lesson {
  const base = { id: newKey(), title: "", body: "" };
  if (kind === "video") return { ...base, kind, source: null, seconds: 0 };
  if (kind === "reading") return { ...base, kind, link: "" };
  if (kind === "quiz") return { ...base, kind, questions: [newQuestion()], passMark: 70, attempts: 0, shuffle: true };
  return { ...base, kind, passMark: 50, file: true };
}
/** A list with one item moved by a step. */
export function moved<T>(list: T[], at: number, by: 1 | -1): T[] {
  const out = [...list];
  [out[at], out[at + by]] = [out[at + by], out[at]];
  return out;
}
export const iconButton = "h-8 w-8 shrink-0 p-0 text-[#5D7086]";

/** `onChange` takes a function: an upload can finish after other fields were edited. */
export function LessonEditor({ lesson: l, onChange, onRemove }: { lesson: Lesson; onChange: (change: (l: Lesson) => Lesson) => void; onRemove: () => void }) {
  const set = (patch: Record<string, unknown>) => onChange((x) => ({ ...x, ...patch }) as Lesson);
  const wrong = lessonProblem(l);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1"><Label htmlFor="l-title">{LESSON_KINDS[l.kind]} title</Label><Input id="l-title" maxLength={200} value={l.title} onChange={(e) => set({ title: e.target.value })} /></div>
        <Button type="button" variant="ghost" className="text-red-700" onClick={onRemove}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden /> Remove lesson</Button>
      </div>
      {l.kind === "video" && <VideoSource lesson={l} onChange={set} />}
      <div className="space-y-1">
        <Label htmlFor="l-body">{{ video: "Notes under the video (optional)", reading: "Text", quiz: "Introduction (optional)", assignment: "What to do" }[l.kind]}</Label>
        <Textarea id="l-body" rows={l.kind === "reading" ? 14 : l.kind === "assignment" ? 8 : 4} maxLength={30_000} value={l.body} onChange={(e) => set({ body: e.target.value })} aria-describedby="l-body-help" />
        <p id="l-body-help" className="text-xs text-[#5D7086]">Start a line with ## and a space to make it a heading.</p>
      </div>
      {l.kind === "reading" && <div className="space-y-1"><Label htmlFor="l-link">Link to a document or page (optional)</Label><Input id="l-link" type="url" placeholder="https://" maxLength={500} value={l.link} onChange={(e) => set({ link: e.target.value })} /></div>}
      {l.kind === "assignment" && (
        <div className="space-y-3">
          <Percent id="l-pass" label="Mark needed to pass (%)" value={l.passMark} min={0} onChange={(passMark) => set({ passMark })} />
          <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={l.file} onCheckedChange={(v) => set({ file: v === true })} /> Members may attach a PDF or picture</label>
          <p className="text-sm text-[#5D7086]">An official reads and marks each answer. The member can go on with the next lesson while it waits.</p>
        </div>
      )}
      {l.kind === "quiz" && <QuizEditor quiz={l} set={set} />}
      {wrong && <p className="text-sm text-[#8A5A00]">Before publishing: {wrong}.</p>}
    </div>
  );
}

function Percent({ id, label, value, min, onChange }: { id: string; label: string; value: number; min: number; onChange: (n: number) => void }) {
  return <div className="w-48 space-y-1"><Label htmlFor={id}>{label}</Label><Input id={id} type="number" min={min} max={100} value={value} onChange={(e) => onChange(Math.min(100, Math.max(min, Math.round(Number(e.target.value) || 0))))} /></div>;
}

function QuizEditor({ quiz: l, set }: { quiz: LessonOf<"quiz">; set: (patch: Partial<LessonOf<"quiz">>) => void }) {
  const change = (id: string, patch: Partial<Question>) => set({ questions: l.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-4">
        <Percent id="l-pass" label="Mark needed to pass (%)" value={l.passMark} min={1} onChange={(passMark) => set({ passMark })} />
        <div className="w-48 space-y-1"><Label htmlFor="l-tries">Attempts allowed</Label><select id="l-tries" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={l.attempts} onChange={(e) => set({ attempts: Number(e.target.value) })}><option value={0}>As many as needed</option>{[1, 2, 3, 4, 5, 10].map((n) => <option key={n}>{n}</option>)}</select></div>
        <label className="flex h-9 items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={l.shuffle} onCheckedChange={(v) => set({ shuffle: v === true })} /> Mix the order of the questions</label>
      </div>
      <ol className="space-y-5">
        {l.questions.map((q, n) => (
          <li key={q.id} className="space-y-3 rounded-lg border border-[#D9E4E1] p-4">
            <div className="flex items-center gap-1"><Label htmlFor={`q-${q.id}`} className="flex-1">Question {n + 1}</Label>
              <Button type="button" variant="ghost" className={iconButton} disabled={n === 0} aria-label={`Move question ${n + 1} up`} onClick={() => set({ questions: moved(l.questions, n, -1) })}><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" className={iconButton} disabled={n === l.questions.length - 1} aria-label={`Move question ${n + 1} down`} onClick={() => set({ questions: moved(l.questions, n, 1) })}><ArrowDown className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" className={iconButton} aria-label={`Remove question ${n + 1}`} onClick={() => set({ questions: l.questions.filter((x) => x.id !== q.id) })}><Trash2 className="h-4 w-4" /></Button></div>
            <Textarea id={`q-${q.id}`} rows={2} maxLength={2_000} value={q.text} onChange={(e) => change(q.id, { text: e.target.value })} />
            <fieldset className="space-y-2"><legend className="mb-2 text-sm text-[#5D7086]">Answers. Tick every correct one.</legend>
              {q.options.map((o, i) => (
                <div key={o.id} className="flex items-center gap-2">
                  <Checkbox aria-label={`Answer ${i + 1} is correct`} checked={q.correct.includes(o.id)} onCheckedChange={(v) => change(q.id, { correct: v === true ? [...q.correct, o.id] : q.correct.filter((c) => c !== o.id) })} />
                  <Input aria-label={`Answer ${i + 1} of question ${n + 1}`} maxLength={500} value={o.text} onChange={(e) => change(q.id, { options: q.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
                  <Button type="button" variant="ghost" className={iconButton} disabled={q.options.length <= 2} aria-label={`Remove answer ${i + 1}`} onClick={() => change(q.id, { options: q.options.filter((x) => x.id !== o.id), correct: q.correct.filter((c) => c !== o.id) })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              {q.options.length < 8 && <Button type="button" size="sm" variant="ghost" onClick={() => change(q.id, { options: [...q.options, { id: newKey(), text: "" }] })}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add answer</Button>}
            </fieldset>
            <div className="space-y-1"><Label htmlFor={`e-${q.id}`}>Explanation shown after passing (optional)</Label><Textarea id={`e-${q.id}`} rows={2} maxLength={2_000} value={q.explanation} onChange={(e) => change(q.id, { explanation: e.target.value })} /></div>
          </li>
        ))}
      </ol>
      <Button type="button" variant="outline" disabled={l.questions.length >= 100} onClick={() => set({ questions: [...l.questions, newQuestion()] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add question</Button>
    </div>
  );
}
