import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { Link, useSearch } from "wouter";
import { ACTIVITY_LEVELS, ACTIVITY_MODES, COMMITTEE_IDS, COMMITTEES } from "@shared/activities";
import { MAX_COORDINATORS, NEF_DAYS, NEF_STAGE, nefInput, NRF_STAGE, type NefInput, type NefStage } from "@shared/activityForms";
import { pakistanDay } from "@shared/letterTerms";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Choose, councilsOf, CouncilSelect, inTerm, lcName, termsOf, TermSelect } from "@/components/TermCouncil";
import { control, DecisionDialog, Facts, primary, showDay, showDays, Tag, useFormPath, words } from "@/components/forms/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["nef"]["list"];
type Form = Data["forms"][number];
const PAGE = 50;

/** National Enrollment Form: councils and national officials propose an activity, the VPA answers. */
export default function Nef() {
  const query = trpc.nef.list.useQuery(undefined, { retry: false });
  const params = new URLSearchParams(useSearch());
  const [text, setText] = useState(""), [stage, setStage] = useState<NefStage | "">((params.get("stage") ?? "") as NefStage | ""), [term, setTerm] = useState(""), [council, setCouncil] = useState(""), [most, setMost] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(Number(params.get("open")) || null), [editing, setEditing] = useState<Form | "new" | null>(null);
  const d = query.data, all = d?.forms ?? [];
  const shown = all.filter((f) => (!stage || f.stage === stage) && inTerm(f.term, term) && (!council || f.councils.includes(council)) && `${f.title} ${f.city} ${f.councils.join(" ")}`.toLowerCase().includes(text.trim().toLowerCase()));
  const open = all.find((f) => f.id === openId);
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-0">
      <PageHeader title="National Enrollment Form (NEF)" description={`Propose an activity at least ${NEF_DAYS} days before it starts. The Vice President for Activities answers within ${NEF_DAYS} days.`} action={d?.mayPropose && <Button className={primary} onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" aria-hidden /> New NEF</Button>} />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (
        <>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Search NEFs" placeholder="Search by activity, city or council" className="w-full bg-white sm:w-72" value={text} onChange={(e) => setText(e.target.value)} />
            <Choose label="Status" all="Any status" value={stage} onChange={(v) => setStage(v as NefStage | "")} options={Object.entries(NEF_STAGE)} />
            <TermSelect terms={termsOf(all.map((f) => f.term))} value={term} onChange={setTerm} />
            {d.council === null && <CouncilSelect councils={councilsOf(all.flatMap((f) => f.councils))} value={council} onChange={setCouncil} />}
          </div>
          {!shown.length ? <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{all.length ? "No NEF matches." : "No NEF has been sent yet."}</p> : (
            <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{shown.slice(0, most).map((f) => (
              <li key={f.id}><button type="button" className="flex w-full flex-wrap items-start justify-between gap-3 p-4 text-left text-sm hover:bg-[#F3FAF7]" onClick={() => setOpenId(f.id)}>
                <span className="min-w-0 flex-1 basis-60"><span className="block break-words font-bold text-[#106E5B]">{f.title}</span><span className="block break-words text-[#5D7086]">{[showDays(f.startDate, f.endDate), f.councils.map(lcName).join(", "), f.committee, words(f.level)].filter(Boolean).join(" · ")}</span></span>
                <span className="text-right"><Tag tone={f.stage}>{NEF_STAGE[f.stage]}</Tag>{f.stage === "submitted" && <span className="mt-1 block text-xs text-[#5D7086]">{f.budget && !f.may.budgetReady ? "Budget not approved yet" : `Answer by ${showDay(f.answerBy)}`}</span>}{f.report && <span className="mt-1 block text-xs text-[#5D7086]">NRF: {NRF_STAGE[f.report].toLowerCase()}</span>}</span>
              </button></li>))}</ul>)}
          {shown.length > most && <Button variant="outline" onClick={() => setMost(most + PAGE)}>Show more</Button>}
          <p className="text-sm text-[#5D7086]">{shown.length} of {all.length} shown</p>
        </>
      )}
      {open && !editing && <Details f={open} onEdit={() => setEditing(open)} onClose={() => setOpenId(null)} />}
      {editing && d && <NefForm form={editing === "new" ? null : editing} data={d} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Details({ f, onEdit, onClose }: { f: Form; onEdit: () => void; onClose: () => void }) {
  const utils = trpc.useUtils(), path = useFormPath();
  const [ask, setAsk] = useState<"approved" | "changes" | "rejected" | null>(null), [sure, setSure] = useState(false);
  const done = (words: string) => ({ onSuccess: () => { toast.success(words); setAsk(null); void utils.nef.invalidate(); void utils.nrf.invalidate(); void utils.admin.attention.invalidate(); }, onError: (e: { message: string }) => toast.error(e.message) });
  const decide = trpc.nef.decide.useMutation(done("Saved.")), budget = trpc.nef.approveBudget.useMutation(done("Budget approved.")), withdraw = trpc.nef.withdraw.useMutation({ ...done("Withdrawn."), onSuccess: () => { toast.success("Withdrawn."); void utils.nef.invalidate(); onClose(); } });
  const n = f.details, who = (a: { by: string; at: string } | null | undefined) => (a ? `${a.by}, ${showDay(pakistanDay(new Date(a.at)))}` : "Waiting");
  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle className="break-words pr-6">{f.title}</DialogTitle><DialogDescription>Sent on {showDay(f.sent)}{f.by ? ` by ${f.by}` : ""}</DialogDescription></DialogHeader>
          <div className="flex flex-wrap items-center gap-2"><Tag tone={f.stage}>{NEF_STAGE[f.stage]}</Tag>{f.stage === "submitted" && f.noticeDays !== null && f.noticeDays < NEF_DAYS && <span className="text-sm font-semibold text-amber-800">Sent {Math.max(0, f.noticeDays)} days before the start. The bylaws ask for {NEF_DAYS}.</span>}</div>
          {f.note && <p className="whitespace-pre-wrap break-words rounded-lg bg-[#F0F7F4] p-3 text-sm text-[#1B355E]"><strong>Answer{f.decidedOn ? ` of ${showDay(f.decidedOn)}` : ""}:</strong> {f.note}</p>}
          <Facts items={[["Dates", showDays(f.startDate, f.endDate)], ["Level", words(f.level)], ["Councils", f.councils.map(lcName).join(", ")], ["Standing committee", f.committee ?? ""], ["Place", [f.venue, f.city].filter(Boolean).join(", ")], ["Mode", words(f.mode)], ["Expected participants", f.maxParticipants ?? ""], ["SDGs", f.sdgs.join(", ")], ["Activity coordinators", n?.coordinators.map((c) => [c.name, c.contact].filter(Boolean).join(", ")).join("\n") ?? ""], ["Old activity ID", n?.reference ?? ""], ["Decided by", n?.decidedBy ?? ""]]} />
          <Facts items={[["Description", f.description], ["Objectives", n?.objectives ?? ""]]} />
          {Boolean(f.budget) && <div className="rounded-lg border border-[#D9E4E1] p-3"><Facts items={[["Budget asked", `PKR ${f.budget!.toLocaleString()}`], ["What it is for", n?.budgetUse ?? ""], ["VPF", n ? who(n.vpf) : ""], ["National President", n ? who(n.president) : ""]]} /></div>}
          {f.report && <p className="text-sm text-[#1B355E]">Its report: <strong>{NRF_STAGE[f.report]}</strong>. <Link href={`${path("nrf")}?open=${f.id}`} className="font-semibold text-[#106E5B] underline">Open the NRF</Link></p>}
          {f.stage === "approved" && !f.report && <p className="text-sm text-[#5D7086]">After the activity has ended, it is reported with an NRF.</p>}
          <div className="flex flex-wrap gap-2">
            {f.may.budget && <Button className={primary} disabled={budget.isPending} onClick={() => budget.mutate({ id: f.id })}>Approve budget as {f.may.budget === "vpf" ? "VPF" : "President"}</Button>}
            {f.may.decide && <><Button className={primary} disabled={!f.may.budgetReady} onClick={() => setAsk("approved")}>Approve activity</Button><Button variant="outline" onClick={() => setAsk("changes")}>Ask for changes</Button><Button variant="outline" className="text-red-700" onClick={() => setAsk("rejected")}>Don&apos;t approve</Button></>}
            {f.may.edit && <><Button variant="outline" onClick={onEdit}>{f.stage === "changes" ? "Correct and send again" : "Edit"}</Button><Button variant="ghost" className="text-red-700" disabled={withdraw.isPending} onClick={() => (sure ? withdraw.mutate({ id: f.id }) : setSure(true))}>{sure ? "Withdraw this NEF?" : "Withdraw"}</Button></>}
          </div>
          {f.may.decide && !f.may.budgetReady && <p className="text-sm text-amber-800">The VPF and the National President approve the budget before the activity (bylaws 16.14).</p>}
        </DialogContent>
      </Dialog>
      {ask && <DecisionDialog title={{ approved: "Approve this activity", changes: "Ask for changes", rejected: "Don't approve this activity" }[ask]} hint={ask === "approved" ? "The council can promote the activity once it is approved." : "The council sees what you write."} needsNote={ask !== "approved"} confirm={{ approved: "Approve", changes: "Send back", rejected: "Save" }[ask]} busy={decide.isPending} onClose={() => setAsk(null)} onSave={(note) => decide.mutate({ id: f.id, decision: ask, note })} />}
    </>
  );
}

const blank = (council: string | null): NefInput => ({ title: "", description: "", objectives: "", activityLevel: "local", standingCommittee: null, localCouncils: council ? [council] : [], coordinators: [{ name: "", contact: "" }], startDate: "", endDate: "", venue: "", city: "", mode: "in_person", maxParticipants: null, budget: null, budgetUse: "", sdgs: [] });
function NefForm({ form: f, data, onClose }: { form: Form | null; data: Data; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [d, setD] = useState<NefInput>(() => (f ? { ...blank(null), title: f.title, description: f.description, objectives: f.details?.objectives ?? "", activityLevel: f.level ?? "local", standingCommittee: COMMITTEE_IDS.find((c) => c === f.committee) ?? null, localCouncils: f.councils, coordinators: f.details?.coordinators.length ? f.details.coordinators : [{ name: "", contact: "" }], startDate: f.startDate ?? "", endDate: f.endDate ?? "", venue: f.venue, city: f.city, mode: f.mode, maxParticipants: f.maxParticipants, budget: f.budget, budgetUse: f.details?.budgetUse ?? "", sdgs: f.sdgs } : blank(data.council)));
  const [sdgs, setSdgs] = useState(d.sdgs.join(", ")), [error, setError] = useState("");
  const set = (x: Partial<NefInput>) => setD((v) => ({ ...v, ...x }));
  const save = trpc.nef.save.useMutation({ onSuccess: () => { toast.success("Sent to the Vice President for Activities."); void utils.nef.invalidate(); onClose(); }, onError: (e) => setError(e.message) });
  const days = d.startDate ? Math.floor((Date.parse(d.startDate) - Date.now()) / 86_400_000) + 1 : null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const numbers = sdgs.split(/[,\s]+/).filter(Boolean).map(Number);
    if (numbers.some((n) => !Number.isInteger(n) || n < 1 || n > 17)) return setError("SDGs are numbers from 1 to 17, like 3, 5.");
    const r = nefInput.safeParse({ ...d, sdgs: Array.from(new Set(numbers)) });
    if (!r.success) return setError(r.error.issues[0].message);
    setError("");
    save.mutate({ id: f?.id ?? null, form: r.data });
  };
  const box = (id: string, label: string, el: React.ReactNode, wide = false) => <div className={`min-w-0 space-y-1 ${wide ? "sm:col-span-2" : ""}`}><Label htmlFor={id}>{label}</Label>{el}</div>;
  const line = (key: "title" | "venue" | "city", label: string, wide = false) => box(`n-${key}`, label, <Input id={`n-${key}`} value={d[key]} onChange={(e) => set({ [key]: e.target.value })} />, wide);
  const date = (key: "startDate" | "endDate", label: string) => box(`n-${key}`, label, <Input id={`n-${key}`} type="date" value={d[key]} onChange={(e) => set({ [key]: e.target.value, ...(key === "startDate" && !d.endDate ? { endDate: e.target.value } : {}) })} />);
  const whole = (key: "maxParticipants" | "budget", label: string) => box(`n-${key}`, label, <Input id={`n-${key}`} type="number" min={0} value={d[key] ?? ""} onChange={(e) => set({ [key]: e.target.value === "" ? null : Number(e.target.value) })} />);
  const long = (key: "description" | "objectives" | "budgetUse", label: string, rows: number) => box(`n-${key}`, label, <Textarea id={`n-${key}`} rows={rows} value={d[key]} onChange={(e) => set({ [key]: e.target.value })} />, true);
  const pick = (key: "activityLevel" | "standingCommittee" | "mode", label: string, options: Array<[string, string]>) => box(`n-${key}`, label, <select id={`n-${key}`} className={control} value={d[key] ?? ""} onChange={(e) => set({ [key]: e.target.value || null })}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{f ? "Change this NEF" : "New NEF"}</DialogTitle><DialogDescription>Don&apos;t promote the activity before it is approved.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          {line("title", "Name of the activity", true)}
          {long("description", "What will take place", 4)}
          {long("objectives", "Objectives", 3)}
          {pick("activityLevel", "Level", ACTIVITY_LEVELS.map((l) => [l, words(l)]))}
          {pick("standingCommittee", "Standing committee", [["", "None"], ...COMMITTEE_IDS.map((c): [string, string] => [c, `${c}, ${COMMITTEES[c]}`])])}
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="n-council">Councils taking part</Label>
            {d.localCouncils.length > 0 && <ul className="flex flex-wrap gap-1.5">{d.localCouncils.map((c) => <li key={c} className="inline-flex items-center gap-1 rounded-full bg-[#E7F4F0] py-0.5 pl-2.5 pr-1 text-sm text-[#106E5B]">{lcName(c)}{c === data.council ? <span className="pr-1.5" /> : <button type="button" aria-label={`Remove ${c}`} className="rounded-full p-1 hover:bg-white" onClick={() => set({ localCouncils: d.localCouncils.filter((x) => x !== c) })}><X className="h-3.5 w-3.5" aria-hidden /></button>}</li>)}</ul>}
            <select id="n-council" className={control} value="" onChange={(e) => e.target.value && set({ localCouncils: [...d.localCouncils, e.target.value] })}><option value="">Add a council</option>{councilsOf(data.councils).filter((c) => !d.localCouncils.includes(c)).map((c) => <option key={c} value={c}>{lcName(c)}</option>)}</select></div>
          {date("startDate", "Starts on")}{date("endDate", "Ends on")}
          {days !== null && days < NEF_DAYS && <p className="text-sm font-semibold text-amber-800 sm:col-span-2">This starts in {Math.max(0, days)} days. The bylaws ask for an NEF {NEF_DAYS} days before. You can still send it; the VPA sees this.</p>}
          {line("venue", "Venue")}{line("city", "City")}
          {pick("mode", "Mode", ACTIVITY_MODES.map((m) => [m, words(m)]))}{whole("maxParticipants", "Expected participants")}
          <fieldset className="space-y-2 sm:col-span-2"><legend className="text-sm font-medium text-[#1B355E]">Activity coordinators, at most {MAX_COORDINATORS}</legend>
            {d.coordinators.map((c, i) => <div key={i} className="flex flex-wrap gap-2"><Input aria-label={`Coordinator ${i + 1}, name`} placeholder="Full name" className="min-w-40 flex-1" value={c.name} onChange={(e) => set({ coordinators: d.coordinators.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} /><Input aria-label={`Coordinator ${i + 1}, membership ID or email`} placeholder="Membership ID or email" className="min-w-40 flex-1" value={c.contact} onChange={(e) => set({ coordinators: d.coordinators.map((x, n) => (n === i ? { ...x, contact: e.target.value } : x)) })} />{d.coordinators.length > 1 && <Button type="button" size="icon" variant="ghost" aria-label={`Remove coordinator ${i + 1}`} onClick={() => set({ coordinators: d.coordinators.filter((_, n) => n !== i) })}><X className="h-4 w-4" aria-hidden /></Button>}</div>)}
            {d.coordinators.length < MAX_COORDINATORS && <Button type="button" size="sm" variant="outline" onClick={() => set({ coordinators: [...d.coordinators, { name: "", contact: "" }] })}>Add a coordinator</Button>}</fieldset>
          {whole("budget", "Budget from the national treasury (PKR)")}
          {box("n-sdgs", "SDGs", <Input id="n-sdgs" placeholder="3, 5" value={sdgs} onChange={(e) => setSdgs(e.target.value)} />)}
          {Boolean(d.budget) && long("budgetUse", "What the budget is for", 2)}
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={save.isPending}>{save.isPending ? "Sending…" : "Send NEF"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
