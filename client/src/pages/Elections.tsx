import { useState } from "react";
import { Plus } from "lucide-react";
import { Link, useLocation } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { ELECTION_STAGE, ELECTION_TEMPLATES, TEMPLATES_FOR, electionInput, startingDates, type ElectionInput, type ElectionStage, type ElectionTemplate } from "@shared/elections";
import { Details } from "@/components/election/Details";
import { card, Pill, STAGE_TONE, useDone, useElectionPath } from "@/components/election/parts";
import { primary, showDay } from "@/components/forms/parts";
import { PageHeader } from "@/components/PageHeader";
import { Choose, inTerm, termsOf, TermSelect } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";

/** The elections of each NGA and SGA a person can see: to stand, apply to vote, vote, or run them. */
export default function Elections({ inAssembly = false }: { inAssembly?: boolean }) {
  const query = trpc.elections.list.useQuery(undefined, { retry: false, refetchInterval: 20_000 });
  const path = useElectionPath(), [term, setTerm] = useState(""), [stage, setStage] = useState(""), [adding, setAdding] = useState<keyof typeof TEMPLATES_FOR | null>(null);
  const d = query.data, all = d?.elections ?? [], shown = all.filter((e) => inTerm(e.term, term) && (!stage || e.stage === stage));
  const add = d?.runs && path.startsWith("/admin") && <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setAdding("none")}>Urgent online vote</Button>{d.assembly && <Button className={primary} onClick={() => setAdding(d.assembly!.kind)}><Plus className="mr-1 h-4 w-4" aria-hidden /> New election</Button>}</div>;
  // Under the assembly they belong to, newest first.
  const groups = Array.from(new Map(shown.map((e) => [e.assembly?.id ?? 0, e.assembly?.title ?? "Online votes between assemblies"])), ([key, title]) => ({ key, title, rows: shown.filter((e) => (e.assembly?.id ?? 0) === key) }));
  return (
    <div className={inAssembly ? "space-y-4" : "mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-0"}>
      {inAssembly ? <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-[#5D7086]">Voters, candidates, secret ballots and results. Announced results go into the decisions and minutes of the assembly.</p>{add}</div>
        : <PageHeader title="NGA / SGA Elections" description={d?.assembly ? [d.assembly.title, d.assembly.scheduledFor && showDay(d.assembly.scheduledFor), d.assembly.venue].filter(Boolean).join(" · ") : "Apply to vote or to stand, cast your vote, and see the results."} action={add} />}
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {all.length > 0 && <div className="flex flex-wrap gap-2"><TermSelect terms={termsOf(all.map((e) => e.term))} value={term} onChange={setTerm} /><Choose label="Stage" all="Any stage" value={stage} onChange={setStage} options={Object.entries(ELECTION_STAGE).filter(([k]) => d?.runs || k !== "draft") as Array<[string, string]>} /></div>}
      {d && (!shown.length ? <p className={`${card} p-10 text-center text-sm text-[#5D7086]`}>{all.length ? "No election matches." : d.runs ? d.assembly ? "No elections yet. Start one from a template, such as the complete National General Assembly." : "Elections are part of an NGA or SGA. Schedule the assembly first, then start its elections here." : "No election is open now. You get a notice when one opens."}</p> : (
        groups.map((g) => <section key={g.key} className="space-y-2"><h2 className="font-bold text-[#1B355E]">{g.title}</h2><ul className={`divide-y divide-[#E7EFEC] ${card}`}>{g.rows.map((e) => (
          <li key={e.id}><Link href={`${path}/${e.id}`} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm hover:bg-[#F3FAF7]">
            <span className="min-w-0 flex-1 basis-60"><span className="block break-words font-bold text-[#106E5B]">{e.title}</span><span className="block text-[#5D7086]">{[showDay(e.on), e.place, `${e.votes} vote${e.votes === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span></span>
            <span className="flex flex-wrap items-center gap-2">{e.toVote > 0 && <Pill tone="bg-[#138A73] text-white">Vote now</Pill>}<Pill tone={STAGE_TONE[e.stage as ElectionStage]}>{ELECTION_STAGE[e.stage as ElectionStage]}</Pill></span>
          </Link></li>))}</ul></section>)))}
      {adding && d && <NewElection kind={adding} assembly={adding === "none" ? null : d.assembly} onClose={() => setAdding(null)} />}
    </div>
  );
}

type RouterOutputs = inferRouterOutputs<AppRouter>["elections"]["list"];
function NewElection({ kind, assembly, onClose }: { kind: keyof typeof TEMPLATES_FOR; assembly: RouterOutputs["assembly"]; onClose: () => void }) {
  const [, go] = useLocation(), path = useElectionPath();
  const [template, setTemplate] = useState<ElectionTemplate>(TEMPLATES_FOR[kind][0]), [error, setError] = useState("");
  const create = trpc.elections.create.useMutation({ ...useDone()("Election prepared. Members can't see it yet."), onError: (e) => setError(e.message) });
  const nameFor = (t: ElectionTemplate, day: string) => (t === "nga" && assembly ? `Elections of ${assembly.title}` : `${ELECTION_TEMPLATES[t].title} ${day.slice(0, 4)}`);
  const on = assembly?.scheduledFor || new Date(Date.now() + (kind === "none" ? 7 : 42) * 86_400_000).toISOString().slice(0, 10), year = Number(on.slice(0, 4)) + (Number(on.slice(5, 7)) >= 10 ? 1 : 0);
  const [d, setD] = useState<ElectionInput>({ title: nameFor(template, on), term: `${year}-${String((year + 1) % 100).padStart(2, "0")}`, place: assembly?.venue ?? "", on, ...startingDates(on), about: "" });
  const pick = (t: ElectionTemplate) => { setTemplate(t); setD((v) => ({ ...v, title: nameFor(t, v.on) })); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{assembly ? `New election of ${assembly.title}` : "Urgent online vote"}</DialogTitle><DialogDescription>A template brings its votes, majorities and rules. You can change everything before it opens.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const r = electionInput.safeParse(d); if (!r.success) return setError(r.error.issues[0].message); setError(""); create.mutate({ template, details: r.data }, { onSuccess: (x) => go(`${path}/${x.id}`) }); }}>
        <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium text-[#1B355E]">Template</legend>{TEMPLATES_FOR[kind].map((k) => [k, ELECTION_TEMPLATES[k]] as const).map(([k, t]) => <label key={k} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${template === k ? "border-[#138A73] bg-[#E7F4F0]" : "border-[#D9E4E1]"}`}><input type="radio" name="template" className="mt-1 accent-[#106E5B]" checked={template === k} onChange={() => pick(k)} /><span className="min-w-0"><strong className="block text-[#1B355E]">{t.label}</strong><span className="text-xs text-[#5D7086]">{t.hint}</span></span></label>)}</fieldset>
        <Details d={d} onChange={setD} />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={create.isPending}>{create.isPending ? "Preparing…" : "Prepare election"}</Button></div>
      </form>
    </DialogContent></Dialog>
  );
}
