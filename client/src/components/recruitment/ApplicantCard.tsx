import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_POSTS, type CouncilPost } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { APPLICATION_STATUS, ENDORSEMENT, interviewInput, isWaiting } from "@shared/opportunities";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { APPLICATION_TONE, showInterview, showPosts } from "@/pages/Opportunities";
import { ScoreForm, ScoreView } from "./Scores";

type Data = inferRouterOutputs<AppRouter>["admin"]["opportunities"]["applicants"];
type Applicant = Data["applicants"][number];
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const onError = (e: { message: string }) => toast.error(e.message);

/** One application, with everything the office knows about it and the decisions. */
export function ApplicantCard({ a, people, mayEdit }: { a: Applicant; people: Data["interviewers"]; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const [note, setNote] = useState(a.note);
  const [post, setPost] = useState<CouncilPost | null>(a.posts[0] ?? null);
  const [planning, setPlanning] = useState(false), [scoring, setScoring] = useState(false);
  const { user } = useAuth();
  const [who, setWho] = useState<number | null>(a.interview ? a.interviewerId : a.suggested);
  const score = trpc.admin.opportunities.score.useMutation({ onSuccess: () => { toast.success("Your scores were saved."); setScoring(false); void utils.admin.opportunities.invalidate(); void utils.admin.attention.invalidate(); }, onError });
  const [meet, setMeet] = useState({ on: a.interview?.on ?? "", time: a.interview?.time ?? "", link: a.interview?.link ?? "" });
  const decide = trpc.admin.opportunities.decide.useMutation({ onSuccess: () => { toast.success("Saved, and the member was told."); void utils.admin.opportunities.invalidate(); setPlanning(false); }, onError });
  const openCv = async () => { try { await openDataUrl(async () => `data:application/pdf;base64,${await utils.admin.opportunities.cv.fetch({ id: a.id })}`); } catch (e) { onError(e as Error); } };
  const go = (status: "review" | "clarify" | "noshow" | "withheld" | "accepted" | "rejected", label: string, tone = "") => (a.status !== status || ((status === "clarify" || status === "withheld") && note !== a.note)) && <Button size="sm" variant={tone ? "default" : "outline"} className={tone} disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, status, note, post: status === "accepted" ? post : null })}>{label}</Button>;
  return (
    <li className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="break-words text-base font-bold text-[#1B355E]">{a.member.name}</h2><p className="break-words text-[#5D7086]">{[a.member.membershipId, a.member.council, a.member.status].filter(Boolean).join(" · ")}</p><p className="break-words text-[#5D7086]">{[a.member.email, a.member.phone].filter(Boolean).join(" · ")}</p></div>
        <div className="text-right"><Badge className={APPLICATION_TONE[a.status]}>{a.status === "submitted" ? "New" : APPLICATION_STATUS[a.status]}</Badge><p className="mt-1 text-xs text-[#5D7086]">{showPartialDate(a.appliedAt.slice(0, 10))}</p></div>
      </div>
      {a.posts.length > 0 && <p className="break-words text-[#1B355E]"><strong>{a.post ? "Selected as:" : "Applied for:"}</strong> {a.post ? COUNCIL_POSTS[a.post] : showPosts(a.posts)}</p>}
      <p className="whitespace-pre-line break-words text-[#1B355E]">{a.text}</p>
      {a.posts.length > 0 && <p className="break-words rounded-lg bg-[#F3FAF7] p-3 text-[#1B355E]">{a.endorsement ? <><strong>{ENDORSEMENT[a.endorsement.answer]}</strong> by {a.endorsement.by}{a.endorsement.note && `: ${a.endorsement.note}`}</> : "The LC President or Coordinator has not endorsed this application yet."}</p>}
      {a.reply && <p className="whitespace-pre-line break-words rounded-lg bg-sky-50 p-3 text-[#1B355E]"><strong>Answer of the member, {showPartialDate(a.reply.at.slice(0, 10))}:</strong> {a.reply.text}</p>}
      {a.interview && <p className="text-[#1B355E]"><strong>Interview:</strong> {showInterview(a.interview)}{a.interviewer ? `, with ${a.interviewer}` : ". No interviewer chosen"}</p>}
      <ScoreView scores={a.scores} average={a.average} />
      {a.reference && <Reference id={a.id} reference={a.reference} mayEdit={mayEdit && isWaiting(a.status)} />}
      {a.hasCv ? <Button size="sm" variant="outline" onClick={() => void openCv()}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> Open CV</Button> : <p className="text-[#5D7086]">No CV attached.</p>}
      {mayEdit && (
        <div className="space-y-2 border-t border-[#E7EFEC] pt-3">
          <Label htmlFor={`n-${a.id}`}>Note to the member (needed for a clarification or a withheld decision)</Label>
          <Textarea id={`n-${a.id}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          {a.posts.length > 1 && a.status !== "accepted" && <div className="space-y-1"><Label htmlFor={`p-${a.id}`}>Position, if you accept</Label><select id={`p-${a.id}`} className={selectClass} value={post ?? ""} onChange={(e) => setPost(e.target.value as CouncilPost)}>{a.posts.map((p) => <option key={p} value={p}>{COUNCIL_POSTS[p]}</option>)}</select></div>}
          {planning && (
            <form className="grid items-end gap-3 rounded-lg border border-[#D9E4E1] p-3 sm:grid-cols-2" onSubmit={(e) => {
              e.preventDefault();
              const interview = interviewInput.safeParse({ ...meet, link: meet.link.trim() || null });
              if (!interview.success) return void toast.error(interview.error.issues[0].message);
              decide.mutate({ id: a.id, status: "interview", note, interview: interview.data, interviewerId: who });
            }}>
              <div className="space-y-1"><Label htmlFor={`d-${a.id}`}>Day</Label><Input id={`d-${a.id}`} type="date" required value={meet.on} onChange={(e) => setMeet({ ...meet, on: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor={`t-${a.id}`}>Time in Pakistan</Label><Input id={`t-${a.id}`} type="time" required value={meet.time} onChange={(e) => setMeet({ ...meet, time: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor={`l-${a.id}`}>Meeting link (optional)</Label><Input id={`l-${a.id}`} type="url" placeholder="https://meet.google.com/" value={meet.link} onChange={(e) => setMeet({ ...meet, link: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor={`w-${a.id}`}>Interviewer</Label><select id={`w-${a.id}`} className={selectClass} value={who ?? ""} onChange={(e) => setWho(Number(e.target.value) || null)}><option value="">Nobody yet</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.position}</option>)}</select></div>
              <Button type="submit" className={`${primary} sm:col-span-2 sm:justify-self-start`} disabled={decide.isPending}>Send invitation</Button>
            </form>
          )}
          {scoring && <ScoreForm id={a.id} mine={a.scores.find((s) => s.userId === user?.id) ?? null} busy={score.isPending} onSave={(v) => score.mutate(v)} />}
          <div className="flex flex-wrap gap-2">{go("review", "Mark under review")}{go("clarify", "Ask for a clarification")}<Button size="sm" variant="outline" aria-expanded={planning} onClick={() => setPlanning(!planning)}>{a.interview ? "Change the interview" : "Invite to an interview"}</Button>{a.status === "interview" && go("noshow", "Missed the interview")}{a.interview && (isWaiting(a.status) || a.status === "noshow") && <Button size="sm" variant="outline" aria-expanded={scoring} onClick={() => setScoring(!scoring)}>{a.scores.some((s) => s.userId === user?.id) ? "Change my scores" : "Give scores"}</Button>}{go("withheld", "Withhold the decision")}{go("accepted", "Accept", primary)}{go("rejected", "Not selected")}</div>
        </div>
      )}
    </li>
  );
}

function Reference({ id, reference: r, mayEdit }: { id: number; reference: NonNullable<Applicant["reference"]>; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const [writing, setWriting] = useState(false), [note, setNote] = useState(r.answer?.note ?? ""), [yes, setYes] = useState<boolean | null>(r.answer?.recommends ?? null);
  const done = (m: string) => ({ onSuccess: () => { toast.success(m); setWriting(false); void utils.admin.opportunities.invalidate(); }, onError });
  const ask = trpc.admin.opportunities.askReference.useMutation(done("The email was sent. The answer comes to your own mailbox.")), save = trpc.admin.opportunities.saveReference.useMutation(done("Saved."));
  return (
    <div className="space-y-2 rounded-lg border border-[#D9E4E1] p-3 text-[#1B355E]">
      <p className="break-words"><strong>Reference:</strong> {r.name}, {r.relation} ({r.email}){r.askedAt && !r.answer && `. Asked on ${showPartialDate(r.askedAt.slice(0, 10))}`}</p>
      {r.answer && <p className="whitespace-pre-line break-words"><strong>{r.answer.recommends ? "Recommends the applicant" : "Does not recommend the applicant"}</strong>{r.answer.note && `: ${r.answer.note}`} <span className="text-[#5D7086]">(noted by {r.answer.by})</span></p>}
      {mayEdit && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={ask.isPending} onClick={() => ask.mutate({ id })}>{ask.isPending ? "Sending…" : r.askedAt ? "Ask again by email" : "Ask by email"}</Button><Button size="sm" variant="outline" aria-expanded={writing} onClick={() => setWriting(!writing)}>{r.answer ? "Change the answer" : "Note the answer"}</Button></div>}
      {writing && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (yes === null) return void toast.error("Choose whether they recommend the applicant"); save.mutate({ id, recommends: yes, note }); }}>
          <fieldset className="flex flex-wrap gap-5"><legend className="sr-only">Does this person recommend the applicant?</legend>{([[true, "Recommends"], [false, "Does not recommend"]] as const).map(([v, l]) => <label key={l} className="flex items-center gap-2"><input type="radio" name={`ref-${id}`} className="accent-[#138A73]" checked={yes === v} onChange={() => setYes(v)} /> {l}</label>)}</fieldset>
          <div className="space-y-1"><Label htmlFor={`rn-${id}`}>What they wrote</Label><Textarea id={`rn-${id}`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" size="sm" className={primary} disabled={save.isPending}>Save</Button>
        </form>
      )}
    </div>
  );
}
