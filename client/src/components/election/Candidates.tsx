import { useState } from "react";
import { toast } from "sonner";
import { CANDIDATE_STATE, CANDIDATURE_FILES, candidatureInput, criteriaFor, MAX_CANDIDATE_FILES, type CandidateState } from "@shared/elections";
import { DecisionDialog, FilePicker, primary, showDay, type Upload } from "@/components/forms/parts";
import { PersonPick, type Person } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { card, CANDIDATE_TONE, Pill, useDone, type Candidate, type ElectionData, type Item } from "./parts";

export const Info = ({ electionId, item, c, onClose, children }: { electionId: number; item: Item; c: Candidate; onClose: () => void; children?: React.ReactNode }) => {
  const utils = trpc.useUtils();
  const open = (key: string) => openDataUrl(() => utils.elections.file.fetch({ electionId, itemId: item.id, candidateId: c.id, key })).catch((e: Error) => toast.error(e.message));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle className="break-words pr-6">{c.name}</DialogTitle><DialogDescription>{item.title}{c.council && `, ${c.council}`}</DialogDescription></DialogHeader>
      <p className="flex flex-wrap items-center gap-2 text-sm text-[#5D7086]"><Pill tone={CANDIDATE_TONE[c.state]}>{CANDIDATE_STATE[c.state]}</Pill></p>
      {c.remarks && <p className="whitespace-pre-wrap break-words rounded-lg bg-[#F0F7F4] p-3 text-sm text-[#1B355E]"><strong>Remarks:</strong> {c.remarks}</p>}
      {([["Motivation letter", c.motivation], ["Plan of action", c.plan]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><h3 className="text-sm font-bold text-[#1B355E]">{k}</h3><p className="whitespace-pre-wrap break-words text-sm text-[#1B355E]">{v}</p></div>)}
      {children && c.files.length > 0 && <ul className="flex flex-wrap gap-2">{c.files.map((f) => <li key={f.key}><Button size="sm" variant="outline" className="h-auto whitespace-normal break-all" onClick={() => void open(f.key)}>{f.name}</Button></li>)}</ul>}
      {children}
    </DialogContent></Dialog>
  );
};

/** Positions with their candidates: members stand, the CCC decides, and its final report says who contests. */
export function Candidates({ e }: { e: ElectionData }) {
  const done = useDone();
  const [open, setOpen] = useState<{ item: number; c: number } | null>(null), [standing, setStanding] = useState<Item | null>(null), [adding, setAdding] = useState<Item | null>(null), [refuse, setRefuse] = useState(false);
  const review = trpc.elections.reviewCandidate.useMutation(done("Saved.", () => setRefuse(false)));
  const withdraw = trpc.elections.withdrawCandidature.useMutation(done("Withdrawn."));
  const items = e.items.filter((i) => i.kind === "people"), decides = e.ccc && e.stage !== "finished", item = items.find((i) => i.id === open?.item), c = item?.candidates.find((x) => x.id === open?.c);
  const decide = (state: CandidateState, remarks = "") => review.mutate({ electionId: e.id, itemId: item!.id, candidateId: c!.id, state, remarks });
  const sections = Array.from(new Set(items.map((i) => i.section)));
  if (!items.length) return <p className={`${card} p-8 text-center text-sm text-[#5D7086]`}>Nobody is elected here.</p>;
  return (
    <div className="space-y-6">
      {e.assembly && items.some((i) => i.checked) && <p className="rounded-lg bg-[#F0F7F4] p-3 text-sm text-[#1B355E]">{e.finalReport ? "The final CCC report is out. The valid candidates contest the election." : "No nomination is needed. Every candidature goes to the CCC, and the valid candidates of its final report contest the election."}</p>}
      {e.stage === "open" && <p className="text-sm text-[#5D7086]">{e.standing ? `Candidatures are open until ${showDay(e.candidaturesUntil)}.` : `Candidatures closed on ${showDay(e.candidaturesUntil)}.`}</p>}
      {sections.map((s) => <section key={s} className="space-y-3"><h2 className="font-bold text-[#1B355E]">{s}</h2>
        <ul className={`divide-y divide-[#E7EFEC] ${card}`}>{items.filter((i) => i.section === s).map((i) => (
          <li key={i.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="min-w-0 flex-1 basis-56 break-words text-sm font-bold text-[#1B355E]">{i.title}{i.seats > 1 && ` (${i.seats} seats)`}</h3>
              <div className="flex flex-wrap gap-2">
                {e.standing && i.candidatures && e.me.council && !i.candidates.some((x) => x.mine && x.state !== "withdrawn") && <Button size="sm" variant="outline" onClick={() => setStanding(i)}>Stand for this</Button>}
                {decides && <Button size="sm" variant="outline" onClick={() => setAdding(i)}>Add candidate</Button>}
              </div></div>
            {i.candidates.length ? <ul className="flex flex-wrap gap-2">{i.candidates.map((x) => <li key={x.id}><button type="button" className="flex flex-wrap items-center gap-2 rounded-lg border border-[#D9E4E1] px-3 py-2 text-left text-sm hover:bg-[#F3FAF7]" onClick={() => setOpen({ item: i.id, c: x.id })}><span className="min-w-0"><span className="block break-words font-semibold text-[#106E5B]">{x.name}</span>{x.council && x.council !== x.name && <span className="block break-words text-xs text-[#5D7086]">{x.council}</span>}</span>{(e.ccc || x.mine || x.state !== "valid") && <Pill tone={CANDIDATE_TONE[x.state]}>{CANDIDATE_STATE[x.state]}</Pill>}</button></li>)}</ul> : <p className="text-sm text-[#5D7086]">No candidates yet.</p>}
          </li>))}</ul>
      </section>)}
      {item && c && !refuse && <Info electionId={e.id} item={item} c={c} onClose={() => setOpen(null)}>
        <div className="flex flex-wrap gap-2">
          {decides && c.state !== "valid" && !(c.state === "withdrawn" && c.userId) && <Button className={primary} disabled={review.isPending} onClick={() => decide("valid", c.state === "invalid" ? "" : c.remarks)}>Mark as valid</Button>}
          {decides && c.state !== "invalid" && c.state !== "withdrawn" && <Button variant="outline" onClick={() => setRefuse(true)}>Mark as invalid</Button>}
          {decides && c.state !== "withdrawn" && <Button variant="ghost" className="text-red-700" disabled={review.isPending} onClick={() => decide("withdrawn", c.remarks)}>Take off the list</Button>}
          {c.mine && !decides && c.state !== "withdrawn" && <Button variant="ghost" className="text-red-700" disabled={withdraw.isPending} onClick={() => withdraw.mutate({ electionId: e.id, itemId: item.id, candidateId: c.id })}>Withdraw my candidature</Button>}
        </div>
      </Info>}
      {refuse && <DecisionDialog title="Mark as invalid" hint="The candidate sees the reason, and it goes into the CCC report. Name the clause of the bylaws." needsNote confirm="Mark as invalid" busy={review.isPending} onClose={() => setRefuse(false)} onSave={(note) => decide("invalid", note)} />}
      {standing && <Stand electionId={e.id} item={standing} onClose={() => setStanding(null)} />}
      {adding && <Add electionId={e.id} item={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function Stand({ electionId, item, onClose }: { electionId: number; item: Item; onClose: () => void }) {
  const [form, setForm] = useState({ motivation: "", plan: "" }), [files, setFiles] = useState<Upload[]>([]), [error, setError] = useState("");
  const criteria = criteriaFor(item.position);
  const send = trpc.elections.stand.useMutation({ ...useDone()("Your candidature was sent.", onClose), onError: (e) => setError(e.message) });
  const area = (key: "motivation" | "plan", label: string, hint: string) => <div className="space-y-1"><Label htmlFor={`st-${key}`}>{label}</Label><Textarea id={`st-${key}`} rows={6} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /><p className="text-xs text-[#5D7086]">{hint}</p></div>;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle className="break-words pr-6">Stand for {item.title}</DialogTitle><DialogDescription>Your candidature goes to the Constitution Credential Committee (CCC). You contest the election if its final report finds you valid.</DialogDescription></DialogHeader>
      {criteria.length > 0 && <div className="rounded-lg bg-[#F0F7F4] p-4 text-sm text-[#1B355E]"><h3 className="font-bold">What the bylaws ask of a candidate</h3><ul className="mt-1 list-disc space-y-0.5 pl-5">{criteria.map((c) => <li key={c}>{c}</li>)}</ul></div>}
      <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); const r = candidatureInput.safeParse(form); if (!r.success) return setError(r.error.issues[0].message); if (!files.length) return setError("Attach your CV and proof of enrolment."); setError(""); send.mutate({ electionId, itemId: item.id, form: r.data, files }); }}>
        {area("motivation", "Motivation letter", "Everyone sees this once the CCC finds your candidature valid.")}
        {area("plan", "Plan of action", "What you will do, and how. Everyone sees this too.")}
        <FilePicker id="st-files" label="Files for the CCC" hint={`${CANDIDATURE_FILES} Up to ${MAX_CANDIDATE_FILES} PDF, PNG or JPEG files, each under 1.5 MB.`} max={MAX_CANDIDATE_FILES} files={files} onFiles={setFiles} />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={send.isPending}>{send.isPending ? "Sending…" : "Send candidature"}</Button></div>
      </form>
    </DialogContent></Dialog>
  );
}

function Add({ electionId, item, onClose }: { electionId: number; item: Item; onClose: () => void }) {
  const [person, setPerson] = useState<Person | null>(null), [name, setName] = useState(""), [council, setCouncil] = useState("");
  const add = trpc.elections.addCandidate.useMutation(useDone()("Added.", onClose));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <DialogHeader><DialogTitle className="break-words pr-6">Add a candidate</DialogTitle><DialogDescription>{item.title}. {item.checked ? "For a candidature sent another way, such as by email. The CCC still decides on it." : "They go on the ballot."}</DialogDescription></DialogHeader>
      <PersonPick id="ca-person" label="Member or official" value={person} onPick={setPerson} />
      {!person && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="ca-name">Or type a name</Label><Input id="ca-name" value={name} onChange={(e) => setName(e.target.value)} /></div><div className="space-y-1"><Label htmlFor="ca-council">Council</Label><Input id="ca-council" value={council} onChange={(e) => setCouncil(e.target.value)} /></div></div>}
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button className={primary} disabled={add.isPending || (!person && name.trim().length < 2)} onClick={() => add.mutate({ electionId, itemId: item.id, userId: person?.id ?? null, name, council })}>Add</Button></div>
    </DialogContent></Dialog>
  );
}
