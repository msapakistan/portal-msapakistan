import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { MAJORITIES, type MajorityType } from "@shared/ccc/voteRules";
import type { EditData, EditSlide } from "@/components/council/plenaryShow";
import { primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const BOXES = [["votesFor", "In favour"], ["votesAgainst", "Against"], ["abstentions", "Abstention"], ["present", "Councils present"], ["totalRights", "Councils with a vote"]] as const;
/** The vote on the motion of this slide. The same record is in CCC Review, the Plenary Console and the minutes. */
export function PlenaryVote({ assembly, slide, voting }: { assembly: number; slide: EditSlide; voting: EditData["voting"] }) {
  const v = slide.vote, utils = trpc.useUtils(), [again, setAgain] = useState(false), [byHand, setByHand] = useState(false), [majority, setMajority] = useState<MajorityType>("simple");
  const [counted, setCounted] = useState({ votesFor: 0, votesAgainst: 0, abstentions: 0, present: voting.present, totalRights: voting.links });
  const done = { onSuccess: () => { setAgain(false); setByHand(false); void utils.plenarySlides.invalidate(); void utils.ccc.invalidate(); }, onError: (e: { message: string }) => { toast.error(e.message); } };
  const open = trpc.plenarySlides.voteOpen.useMutation(done), close = trpc.plenarySlides.voteClose.useMutation(done), count = trpc.plenarySlides.voteCount.useMutation(done), enter = trpc.plenarySlides.voteEnter.useMutation({ onSuccess: () => { void utils.plenarySlides.show.invalidate(); }, onError: done.onError }), at = { assembly, key: slide.key, majority };
  return (
    <section aria-label="Vote on this motion" className="rounded-lg border border-[#D9E4E1] bg-white p-3">
      {v?.open && <div className="flex flex-wrap items-center justify-between gap-2"><p role="status"><strong>Voting is open.</strong> {v.voted} of {v.rights} councils have voted. The count shows when you close it.</p><Button className={primary} disabled={close.isPending} onClick={() => { if (window.confirm("Close the vote and show the result on the slide?")) close.mutate({ assembly, id: v.id }); }}>Close the vote</Button></div>}
      {v?.open && <details className="mt-2"><summary className="cursor-pointer font-semibold text-[#106E5B]">Enter votes called out in the hall</summary><ul className="mt-2 max-h-72 divide-y divide-[#E7EFEC] overflow-y-auto">{voting.councils.map((c) => <li key={c} className="flex flex-wrap items-center justify-between gap-2 py-1.5"><span>{c}</span>{v.councils.includes(c) ? <span className="text-emerald-800">Has voted</span> : <span className="flex gap-1">{([["for", "In favour"], ["against", "Against"], ["abstain", "Abstention"]] as const).map(([vote, name]) => <Button key={vote} size="sm" variant="outline" disabled={enter.isPending} aria-label={`${name}, ${c}`} onClick={() => enter.mutate({ assembly, id: v.id, council: c, vote })}>{name}</Button>)}</span>}</li>)}</ul></details>}
      {v && !v.open && <div className="flex flex-wrap items-center justify-between gap-2"><p><strong>{v.outcome}.</strong> {v.votes[0]} in favour, {v.votes[1]} against, {v.votes[2]} abstained.</p>{!again && voting.status === "active" && <Button variant="outline" size="sm" onClick={() => setAgain(true)}>Vote again</Button>}</div>}
      {(!v || (again && !v.open)) && (voting.status !== "active" ? <p className="text-[#5D7086]">{voting.status === null ? "You can vote here once the assembly is set up and started" : "You can vote here once the assembly is started"} under <Link href="/admin/nga" className="font-semibold text-[#106E5B] underline underline-offset-2">NGA / SGA</Link>.</p> : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-44 flex-1">Majority<select className={`${selectClass} mt-1`} value={majority} onChange={(e) => setMajority(e.target.value as MajorityType)}>{MAJORITIES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
            <Button className={primary} disabled={open.isPending || !voting.links} onClick={() => open.mutate(at)}>Open the vote</Button>
            <Button variant="outline" aria-expanded={byHand} onClick={() => setByHand(!byHand)}>Enter a count</Button>
          </div>
          <p className="text-[#5D7086]">{voting.links ? `${voting.links} councils can vote with their link. Or count the placards in the hall and enter the numbers.` : "No council has a voting link yet, so only a count from the hall can be entered."}</p>
          {byHand && <form className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); count.mutate({ ...at, ...counted }); }}>
            {BOXES.map(([k, name]) => <label key={k}>{name}<Input type="number" min={0} max={1000} required className="mt-1 bg-white" value={counted[k]} onChange={(e) => setCounted({ ...counted, [k]: Math.max(0, Math.trunc(Number(e.target.value)) || 0) })} /></label>)}
            <Button type="submit" className={primary} disabled={count.isPending}>Save the count</Button>
          </form>}
        </div>))}
    </section>
  );
}
