import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_POSTS } from "@shared/councilPosts";
import { APPLICATION_STATUS, ENDORSEMENT, endorsementInput, type Endorsement } from "@shared/opportunities";
import type { AppRouter } from "../../../server/routers";
import { APPLICATION_TONE, showPosts } from "@/pages/Opportunities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

type Row = inferRouterOutputs<AppRouter>["admin"]["councilApplications"]["list"][number];

/** For the LC President or Coordinator: members of the council who applied for one of its positions. */
export function CouncilApplicants() {
  const query = trpc.admin.councilApplications.list.useQuery(undefined, { retry: false });
  return (
    <div className="space-y-3">
      <p className="text-sm text-[#5D7086]">Say whether your council supports each applicant. The National Office reads your answer and decides; applicants do not see it.</p>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-40 animate-pulse rounded-xl bg-white" />}
      {query.data?.length === 0 && <p className="py-10 text-center text-sm text-[#5D7086]">Nobody from your council has applied for a position yet.</p>}
      <ul className="space-y-3">{query.data?.map((a) => <Applicant key={`${a.id}-${a.endorsement?.at}`} a={a} />)}</ul>
    </div>
  );
}

function Applicant({ a }: { a: Row }) {
  const utils = trpc.useUtils();
  const [answer, setAnswer] = useState<Endorsement["answer"] | "">(a.endorsement?.answer ?? "");
  const [note, setNote] = useState(a.endorsement?.note ?? "");
  const endorse = trpc.admin.councilApplications.endorse.useMutation({ onSuccess: () => { toast.success("Your answer was saved."); void utils.admin.councilApplications.invalidate(); }, onError: (e) => toast.error(e.message) });
  return (
    <li className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="break-words text-base font-bold">{a.name}</h2><p className="text-[#5D7086]">{[a.membershipId, a.title].filter(Boolean).join(" · ")}</p></div>
        <Badge className={APPLICATION_TONE[a.status]}>{APPLICATION_STATUS[a.status]}</Badge>
      </div>
      <p className="break-words"><strong>{a.post ? "Selected as:" : "Applied for:"}</strong> {a.post ? COUNCIL_POSTS[a.post] : showPosts(a.posts)}</p>
      <p className="whitespace-pre-line break-words">{a.text}</p>
      {a.mayEndorse ? (
        <form className="space-y-3 border-t border-[#E7EFEC] pt-3" onSubmit={(e) => {
          e.preventDefault();
          const input = endorsementInput.safeParse({ id: a.id, answer: answer || undefined, note });
          if (!input.success) return void toast.error(answer ? input.error.issues[0].message : "Choose an answer");
          endorse.mutate(input.data);
        }}>
          <fieldset className="flex flex-wrap gap-x-5 gap-y-2"><legend className="mb-1 font-semibold">Does your council endorse this member?</legend>
            {(Object.entries(ENDORSEMENT) as Array<[Endorsement["answer"], string]>).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="radio" name={`e-${a.id}`} checked={answer === k} onChange={() => setAnswer(k)} className="accent-[#138A73]" /> {l}</label>)}
          </fieldset>
          <div className="space-y-1"><Label htmlFor={`en-${a.id}`}>Comment for the National Office{answer === "yes" || !answer ? " (optional)" : ""}</Label><Textarea id={`en-${a.id}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={endorse.isPending}>{a.endorsement ? "Change my answer" : "Send my answer"}</Button>
        </form>
      ) : a.endorsement && <p className="text-[#5D7086]">{ENDORSEMENT[a.endorsement.answer]} by {a.endorsement.by}</p>}
    </li>
  );
}
