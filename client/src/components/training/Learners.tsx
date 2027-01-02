import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../../server/routers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { Bar, primary } from "./CourseView";

type Data = inferRouterOutputs<AppRouter>["admin"]["training"]["learners"];
const onError = (e: { message: string }) => void toast.error(e.message);
const empty = (text: string) => <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{text}</p>;

export function Learners({ courseId, mayEdit }: { courseId: number; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const query = trpc.admin.training.learners.useQuery({ id: courseId }, { retry: false });
  const [text, setText] = useState("");
  const done = (m: string) => () => { toast.success(m); void utils.admin.training.learners.invalidate(); };
  const more = trpc.admin.training.moreAttempts.useMutation({ onSuccess: done("One more attempt given."), onError });
  const certificate = trpc.admin.training.setCertificate.useMutation({ onSuccess: done("Saved."), onError });
  const give = trpc.admin.training.giveCertificate.useMutation({ onSuccess: done("Certificate issued, and the member was told."), onError });
  const [early, setEarly] = useState<number | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!query.data) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  const list = query.data.learners.filter((l) => `${l.name} ${l.membershipId} ${l.council}`.toLowerCase().includes(text.trim().toLowerCase()));
  if (!query.data.learners.length) return empty("Nobody has joined this course yet.");
  return (
    <div className="space-y-3">
      <Input aria-label="Search learners" placeholder="Search by name, ID or council" className="max-w-sm bg-white" value={text} onChange={(e) => setText(e.target.value)} />
      <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
        {list.map((l) => (
          <li key={l.userId} className="grid gap-3 p-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1.5fr)]">
            <div className="min-w-0"><p className="break-words font-bold text-[#1B355E]">{l.name}</p><p className="break-words text-[#5D7086]">{[l.membershipId, l.council].filter(Boolean).join(", ")}</p><p className="text-[#5D7086]">Joined {showPartialDate(l.joinedAt.slice(0, 10))}</p></div>
            <div className="min-w-0 space-y-1.5"><Bar percent={l.progress.percent} label={`Progress of ${l.name}`} /><p className="text-[#5D7086]">{l.completedAt ? `Finished ${showPartialDate(l.completedAt.slice(0, 10))}` : `${l.progress.done} of ${l.progress.total} lessons finished`}</p>
              {l.quizzes.map((q) => <p key={q.lessonId} className="break-words text-[#2B3F57]">{q.title}: {q.best}% in {q.tries} {q.tries === 1 ? "attempt" : "attempts"}{q.stuck && <>, none left {mayEdit && <button type="button" className="font-semibold text-[#106E5B] underline" disabled={more.isPending} onClick={() => more.mutate({ courseId, userId: l.userId, lessonId: q.lessonId })}>Give another attempt</button>}</>}</p>)}</div>
            <div className="min-w-0 space-y-1">{l.certificate ? <><p className="break-words text-[#1B355E]">{l.certificate.cancelledAt ? <>Cancelled: {l.certificate.number}</> : <a href={l.certificate.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#106E5B] underline">{l.certificate.number}</a>}</p>
              {mayEdit && <Button size="sm" variant="ghost" className={l.certificate.cancelledAt ? "" : "text-red-700"} disabled={certificate.isPending} onClick={() => { if (!l.certificate!.cancelledAt && sure !== l.userId) return setSure(l.userId); setSure(null); certificate.mutate({ courseId, userId: l.userId, cancelled: !l.certificate!.cancelledAt }); }}>{l.certificate.cancelledAt ? "Make valid again" : sure === l.userId ? "Cancel it?" : "Cancel certificate"}</Button>}</> : <><p className="text-[#5D7086]">{early === l.userId && !l.completedAt ? <>{l.progress.done} of {l.progress.total} lessons are finished. The certificate will say that {l.name} successfully completed the course today.</> : "No certificate yet"}</p>
              {mayEdit && <div className="flex flex-wrap gap-2">{early === l.userId || l.completedAt ? <Button size="sm" className={primary} disabled={give.isPending} onClick={() => give.mutate({ courseId, userId: l.userId }, { onSettled: () => setEarly(null) })}>Issue certificate</Button> : <Button size="sm" variant="outline" aria-label={`Issue certificate to ${l.name}`} onClick={() => setEarly(l.userId)}>Issue certificate</Button>}{early === l.userId && !l.completedAt && <Button size="sm" variant="ghost" onClick={() => setEarly(null)}>Not now</Button>}</div>}</>}
              {l.certificate?.given && <p className="break-words text-[#5D7086]">Issued by {l.certificate.given.by} at {l.certificate.given.done} of {l.certificate.given.total} lessons</p>}</div>
          </li>
        ))}
      </ul>
      {!list.length && empty("Nobody matches your search.")}
    </div>
  );
}

export function ToMark({ courseId, mayEdit }: { courseId: number; mayEdit: boolean }) {
  const query = trpc.admin.training.learners.useQuery({ id: courseId }, { retry: false });
  const [all, setAll] = useState(false);
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!query.data) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  const list = query.data.handedIn.filter((h) => all || h.status === "waiting"), marked = query.data.handedIn.length - query.data.handedIn.filter((h) => h.status === "waiting").length;
  return (
    <div className="space-y-3">
      {marked > 0 && <Button size="sm" variant="outline" aria-pressed={all} onClick={() => setAll(!all)}>{all ? "Show only what waits" : `Show marked ones too (${marked})`}</Button>}
      {!list.length && empty(query.data.handedIn.length ? "Everything is marked." : "Nothing has been handed in yet.")}
      <ul className="space-y-4">{list.map((h) => <Answer key={`${h.userId}|${h.lessonId}|${h.at}|${h.status}`} h={h} courseId={courseId} mayEdit={mayEdit} />)}</ul>
    </div>
  );
}

function Answer({ h, courseId, mayEdit }: { h: Data["handedIn"][number]; courseId: number; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const [score, setScore] = useState(h.score === null ? "" : String(h.score)), [feedback, setFeedback] = useState(h.status === "waiting" ? "" : h.feedback);
  const mark = trpc.admin.training.mark.useMutation({ onSuccess: () => { toast.success("Marked, and the member was told."); void utils.admin.training.invalidate(); }, onError });
  const open = async () => { try { await openDataUrl(() => utils.admin.training.file.fetch({ courseId, userId: h.userId, lessonId: h.lessonId })); } catch (e) { onError(e as Error); } };
  const id = `${h.userId}-${h.lessonId}`, n = Number(score);
  return (
    <li className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#2B3F57]">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words text-base font-bold text-[#1B355E]">{h.name}</h2><p className="break-words text-[#5D7086]">{[h.membershipId, h.lesson, `handed in ${showPartialDate(h.at.slice(0, 10))}`].filter(Boolean).join(", ")}</p></div>
        {h.status !== "waiting" && <Badge className={h.status === "passed" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}>{h.status === "passed" ? "Passed" : "Sent back"} {h.score}%</Badge>}</div>
      <details><summary className="cursor-pointer font-semibold text-[#106E5B]">The task</summary><p className="whitespace-pre-line break-words pt-2">{h.task}</p></details>
      {h.text && <p className="whitespace-pre-line break-words rounded-lg bg-[#F4F7F9] p-4">{h.text}</p>}
      {h.link && <a href={h.link} target="_blank" rel="noopener noreferrer" className="block break-all font-semibold text-[#106E5B] underline">{h.link}</a>}
      {h.file && <Button size="sm" variant="outline" onClick={() => void open()}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> {h.file}</Button>}
      {mayEdit && (
        <form className="grid items-end gap-3 border-t border-[#E7EFEC] pt-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); mark.mutate({ courseId, userId: h.userId, lessonId: h.lessonId, score: n, feedback, sentAt: h.at }); }}>
          <div className="space-y-1 self-start"><Label htmlFor={`s-${id}`}>Mark (%)</Label><Input id={`s-${id}`} type="number" min={0} max={100} required value={score} onChange={(e) => setScore(e.target.value)} /><p className="text-xs text-[#5D7086]">{h.passMark}% to pass</p></div>
          <div className="space-y-1"><Label htmlFor={`f-${id}`}>Feedback to the member</Label><Textarea id={`f-${id}`} rows={3} maxLength={5_000} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></div>
          <Button type="submit" className={primary} disabled={mark.isPending || score === ""}>{score !== "" && n < h.passMark ? "Send back" : "Save mark"}</Button>
        </form>
      )}
    </li>
  );
}
