import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { averageOf, ENDORSEMENT } from "@shared/opportunities";
import type { AppRouter } from "../../../server/routers";
import { Button } from "@/components/ui/button";
import { ScoreForm, ScoreView } from "@/components/recruitment/Scores";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { showInterview, showPosts } from "./Opportunities";

type Row = inferRouterOutputs<AppRouter>["admin"]["interviews"]["mine"][number];

/** For a national official: the applicants the National Office asked them to interview. */
export default function MyInterviews() {
  const query = trpc.admin.interviews.mine.useQuery(undefined, { retry: false });
  const all = query.data ?? [];
  const groups = [
    { label: "Waiting for your scores", list: all.filter((a) => a.toScore) },
    { label: "Coming up", list: all.filter((a) => !a.toScore && !a.mayScore && a.status === "interview").reverse() },
    { label: "Done", list: all.filter((a) => !a.toScore && (a.mayScore || a.status !== "interview")) },
  ].filter((g) => g.list.length);
  return (
    <div className="max-w-4xl space-y-5 py-6">
      <div><h1 className="text-2xl font-bold text-[#1B355E]">My Interviews</h1><p className="text-sm text-[#5D7086]">Read the application before the interview, and give your scores after it. The National Office decides.</p></div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {query.data && !all.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">You have no interviews. The National Office chooses the interviewer when it invites an applicant.</p>}
      {groups.map((g) => <section key={g.label} className="space-y-3"><h2 className="text-lg font-bold text-[#1B355E]">{g.label}</h2><ul className="space-y-3">{g.list.map((a) => <Item key={`${a.id}-${a.score?.at}`} a={a} />)}</ul></section>)}
    </div>
  );
}

function Item({ a }: { a: Row }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(a.toScore);
  const score = trpc.admin.interviews.score.useMutation({ onSuccess: () => { toast.success("Your scores were saved."); void utils.admin.interviews.invalidate(); void utils.admin.attention.invalidate(); }, onError: (e) => toast.error(e.message) });
  const openCv = async () => { try { await openDataUrl(async () => `data:application/pdf;base64,${await utils.admin.interviews.cv.fetch({ id: a.id })}`); } catch (e) { toast.error((e as Error).message); } };
  return (
    <li className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
      <div><h3 className="break-words text-base font-bold">{a.name}</h3><p className="break-words text-[#5D7086]">{[a.membershipId, a.council, a.title].filter(Boolean).join(" · ")}</p></div>
      <p><strong>Interview:</strong> {showInterview(a.interview)}{a.interview.link && <>. <a href={a.interview.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#106E5B] underline">Join the interview</a></>}</p>
      {a.posts.length > 0 && <p className="break-words"><strong>Applied for:</strong> {showPosts(a.posts)}</p>}
      <p className="whitespace-pre-line break-words">{a.text}</p>
      {a.reply && <p className="whitespace-pre-line break-words"><strong>Answer to a question of the National Office:</strong> {a.reply}</p>}
      {a.endorsement && <p className="break-words"><strong>{ENDORSEMENT[a.endorsement.answer]}</strong> by {a.endorsement.by}{a.endorsement.note && `: ${a.endorsement.note}`}</p>}
      {a.score && !open && <ScoreView scores={[a.score]} average={averageOf([a.score])} />}
      <div className="flex flex-wrap gap-2">
        {a.hasCv && <Button size="sm" variant="outline" onClick={() => void openCv()}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> Open CV</Button>}
        {a.mayScore && !a.toScore && <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>{a.score ? "Change my scores" : "Give scores"}</Button>}
      </div>
      {a.mayScore && open && <ScoreForm id={a.id} mine={a.score} busy={score.isPending} onSave={(v) => score.mutate(v)} />}
    </li>
  );
}
