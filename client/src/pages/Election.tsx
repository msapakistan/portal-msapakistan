import { useState } from "react";
import { ArrowLeft, Monitor } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { ELECTION_STAGE, electionInput, NGA_STEPS, OATH, type ElectionInput, type ElectionStage } from "@shared/elections";
import { Candidates } from "@/components/election/Candidates";
import { Details } from "@/components/election/Details";
import { card, Pill, STAGE_TONE, useDone, useElectionPath, type ElectionData } from "@/components/election/parts";
import { Report } from "@/components/election/Report";
import { AllVoters, CouncilVoters, MyVote } from "@/components/election/Voters";
import { Screen, Votes } from "@/components/election/Votes";
import { primary, showDay } from "@/components/forms/parts";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** One election. Everybody votes here; the commission also runs it here. */
export default function Election() {
  const id = Number(useParams<{ id: string }>().id), path = useElectionPath(), params = new URLSearchParams(useSearch()), [, go] = useLocation();
  const query = trpc.elections.get.useQuery({ electionId: id }, { retry: false, enabled: id > 0, refetchInterval: (q) => (q.state.data?.stage === "voting" ? 4_000 : 30_000) });
  const [screen, setScreen] = useState(false), e = query.data, official = path.startsWith("/admin");
  const tabs = e ? ([["votes", "Votes"], ["candidates", "Candidates"], ["report", "CCC report"], ["voters", "Voters"], ["settings", "Settings"]] as const).filter(([k]) => (k === "settings" ? e.runs : k !== "report" || e.ccc || e.items.some((i) => i.checked))) : [];
  const tab = tabs.find(([k]) => k === params.get("tab"))?.[0] ?? (e?.stage === "open" ? "candidates" : "votes");
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-0">
      <Link href={path} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> {e?.assembly ? `${e.assembly.title}: elections` : "Elections"}</Link>
      {query.error && !e && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {e && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><h1 className="break-words text-2xl font-bold text-[#1B355E]">{e.title}</h1><p className="flex flex-wrap items-center gap-2 text-sm text-[#5D7086]"><Pill tone={STAGE_TONE[e.stage]}>{ELECTION_STAGE[e.stage]}</Pill>{[e.assembly?.title ?? "Between assemblies", showDay(e.on), e.place, `term ${e.term}`].filter(Boolean).join(" · ")}</p></div>
            {e.runs && <div className="flex flex-wrap gap-2"><Stage e={e} />{e.stage === "voting" && <Button variant="outline" onClick={() => setScreen(true)}><Monitor className="mr-1.5 h-4 w-4" aria-hidden /> Hall screen</Button>}</div>}
          </div>
          {e.blocked && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You stand in this election, so someone else on the commission has to run it (bylaws, Annex 3.1).</p>}
          {e.about && <p className="whitespace-pre-wrap break-words text-sm text-[#1B355E]">{e.about}</p>}
          <MyVote e={e} />
          <nav aria-label="Parts of the election" className="flex flex-wrap gap-1 border-b border-[#D9E4E1]">{tabs.map(([k, l]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? "border-[#138A73] text-[#106E5B]" : "border-transparent text-[#5D7086] hover:text-[#1B355E]"}`} onClick={() => go(`${path}/${id}?tab=${k}`, { replace: true })}>{l}</button>)}</nav>
          {tab === "votes" && <Votes e={e} />}
          {tab === "candidates" && <Candidates e={e} />}
          {tab === "report" && <Report e={e} />}
          {tab === "voters" && <div className="space-y-6">{e.register && <CouncilVoters key={`${e.register.chosen}-${e.register.voters.join()}`} e={e} />}<AllVoters e={e} /></div>}
          {tab === "settings" && e.runs && <Settings e={e} />}
          {screen && <Screen e={e} onClose={() => setScreen(false)} />}
        </>
      )}
      {!official && e && <p className="text-xs text-[#5D7086]">In a secret ballot the portal keeps who has voted and the number of votes for each answer. It does not keep what you chose.</p>}
    </div>
  );
}

const NEXT: Record<ElectionStage, { to: ElectionStage; label: string; ask: string } | null> = {
  draft: { to: "open", label: "Open applications", ask: "Members see the election now, and every council with more than one vote gets a call for voters. Open it?" },
  open: { to: "voting", label: "Start voting", ask: "The voters become final. Councils that didn't choose are represented by their President or Coordinator. Start voting?" },
  voting: { to: "finished", label: "Finish election", ask: "No more ballots can be opened after this. Finish the election?" },
  finished: null,
};
function Stage({ e }: { e: ElectionData }) {
  const set = trpc.elections.setStage.useMutation(useDone()("Saved.")), next = NEXT[e.stage];
  return next && <Button className={primary} disabled={set.isPending} onClick={() => { if (window.confirm(next.ask)) set.mutate({ electionId: e.id, stage: next.to }); }}>{next.label}</Button>;
}

function Settings({ e }: { e: ElectionData }) {
  const [, go] = useLocation(), path = useElectionPath(), done = useDone();
  const [d, setD] = useState<ElectionInput>({ title: e.title, term: e.term, place: e.place, on: e.on, candidaturesUntil: e.candidaturesUntil, votersUntil: e.votersUntil, about: e.about });
  const save = trpc.elections.update.useMutation(done("Saved.")), stage = trpc.elections.setStage.useMutation(done("Saved.")), remove = trpc.elections.remove.useMutation(done("Removed.", () => go(path))), record = trpc.elections.recordElected.useMutation({ ...done(null), onSuccess: (r) => { toast.success(r.added ? `${r.added} added to National Officials.` : "They are on the list already."); } });
  const back: ElectionStage | null = e.stage === "voting" ? "open" : e.stage === "finished" ? "voting" : e.stage === "open" ? "draft" : null;
  return (
    <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
      {e.stage !== "finished" && <form className={`space-y-4 ${card} p-5`} onSubmit={(x) => { x.preventDefault(); const r = electionInput.safeParse(d); if (!r.success) return void toast.error(r.error.issues[0].message); save.mutate({ electionId: e.id, details: r.data }); }}><h2 className="font-bold text-[#1B355E]">Details</h2><Details d={d} onChange={setD} /><Button type="submit" className={primary} disabled={save.isPending}>Save</Button></form>}
      {e.stage === "finished" && <section className={`space-y-3 ${card} p-5`}><h2 className="font-bold text-[#1B355E]">After the election</h2><p className="text-sm text-[#5D7086]">Put the elected on the list of national officials for {e.term}. Their portal accounts and appointment letters are made separately.</p><Button className={primary} disabled={record.isPending} onClick={() => record.mutate({ electionId: e.id })}>{e.recorded ? "Add again" : "Add to National Officials"}</Button></section>}
      <section className={`space-y-3 ${card} p-5`}><h2 className="font-bold text-[#1B355E]">Steps of an assembly election</h2><dl className="space-y-2 text-sm">{NGA_STEPS.map((s) => <div key={s.when}><dt className="font-semibold text-[#106E5B]">{s.when}</dt><dd className="text-[#1B355E]">{s.what}</dd></div>)}</dl><details className="text-sm"><summary className="cursor-pointer font-semibold text-[#106E5B]">Oath of the elected</summary><p className="mt-2 text-[#1B355E]">{OATH}</p></details></section>
      <section className={`flex flex-wrap gap-2 ${card} p-5`}>{back && <Button variant="outline" disabled={stage.isPending} onClick={() => stage.mutate({ electionId: e.id, stage: back })}>Go back to &quot;{ELECTION_STAGE[back]}&quot;</Button>}<Button variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => { if (window.confirm("Remove this election and its candidatures? This can't be undone.")) remove.mutate({ electionId: e.id }); }}>Remove election</Button></section>
    </div>
  );
}
