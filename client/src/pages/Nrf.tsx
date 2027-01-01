import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { Link, useLocation, useSearch } from "wouter";
import { MAX_REPORT_FILES, NRF_STAGE, nrfInput, type NrfInput, type NrfStage } from "@shared/activityForms";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Choose, councilsOf, CouncilSelect, inTerm, lcName, termsOf, TermSelect } from "@/components/TermCouncil";
import { DecisionDialog, Facts, FilePicker, primary, showDay, showDays, Tag, useFormPath, words, type Upload } from "@/components/forms/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["nrf"]["list"];
type Report = Data["reports"][number];
type Due = Data["due"][number];
const PAGE = 50;

/** National Report Form: what took place, written after the activity and reviewed by the VPA. */
export default function Nrf() {
  const query = trpc.nrf.list.useQuery(undefined, { retry: false });
  const params = new URLSearchParams(useSearch());
  const [text, setText] = useState(""), [stage, setStage] = useState<NrfStage | "">((params.get("stage") ?? "") as NrfStage | ""), [term, setTerm] = useState(""), [council, setCouncil] = useState(""), [most, setMost] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(Number(params.get("open")) || null), [writing, setWriting] = useState<Due | Report | null>(null);
  const d = query.data;
  const rows = d ? [...d.due.map((a) => ({ ...a, stage: "due" as const, reportId: null, sent: null })), ...d.reports] : [];
  const shown = rows.filter((f) => (!stage || f.stage === stage || (stage === "due" && f.stage === "changes")) && inTerm(f.term, term) && (!council || f.councils.includes(council)) && `${f.title} ${f.councils.join(" ")}`.toLowerCase().includes(text.trim().toLowerCase()));
  const open = d?.reports.find((r) => r.id === openId), due = d?.due.find((a) => a.id === openId);
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-0">
      <PageHeader title="National Report Form (NRF)" description="Report an activity after it has ended, in the same term. Its certificates can be issued once the report is approved." />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (
        <>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Search reports" placeholder="Search by activity or council" className="w-full bg-white sm:w-72" value={text} onChange={(e) => setText(e.target.value)} />
            <Choose label="Status" all="Any status" value={stage} onChange={(v) => setStage(v as NrfStage | "")} options={Object.entries(NRF_STAGE)} />
            <TermSelect terms={termsOf(rows.map((f) => f.term))} value={term} onChange={setTerm} />
            <CouncilSelect councils={councilsOf(rows.flatMap((f) => f.councils))} value={council} onChange={setCouncil} />
          </div>
          {!shown.length ? <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{rows.length ? "No report matches." : "Nothing to report yet. An approved activity appears here once it has ended."}</p> : (
            <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{shown.slice(0, most).map((f) => (
              <li key={f.id}><button type="button" className="flex w-full flex-wrap items-start justify-between gap-3 p-4 text-left text-sm hover:bg-[#F3FAF7]" onClick={() => setOpenId(f.id)}>
                <span className="min-w-0 flex-1 basis-60"><span className="block break-words font-bold text-[#106E5B]">{f.title}</span><span className="block break-words text-[#5D7086]">{[showDays(f.startDate, f.endDate), f.councils.map(lcName).join(", "), f.committee].filter(Boolean).join(" · ")}</span></span>
                <span className="text-right"><Tag tone={f.stage}>{NRF_STAGE[f.stage]}</Tag>{f.sent && <span className="mt-1 block text-xs text-[#5D7086]">Sent on {showDay(f.sent)}</span>}</span>
              </button></li>))}</ul>)}
          {shown.length > most && <Button variant="outline" onClick={() => setMost(most + PAGE)}>Show more</Button>}
          <p className="text-sm text-[#5D7086]">{shown.length} of {rows.length} shown</p>
        </>
      )}
      {open && !writing && <Details r={open} onEdit={() => setWriting(open)} onClose={() => setOpenId(null)} />}
      {due && !writing && <DueDialog a={due} mayReport={d!.mayReport} onWrite={() => setWriting(due)} onClose={() => setOpenId(null)} />}
      {writing && <ReportForm a={writing} old={"content" in writing ? writing : null} onClose={() => { setWriting(null); setOpenId(null); }} />}
    </div>
  );
}

const NefLink = ({ a }: { a: { id: number; hasNef: boolean } }) => { const path = useFormPath(); return a.hasNef ? <Link href={`${path("nef")}?open=${a.id}`} className="text-sm font-semibold text-[#106E5B] underline">Open its NEF</Link> : <span className="text-sm text-[#5D7086]">This activity has no NEF in the portal.</span>; };

function DueDialog({ a, mayReport, onWrite, onClose }: { a: Due; mayReport: boolean; onWrite: () => void; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <DialogHeader><DialogTitle className="break-words pr-6">{a.title}</DialogTitle><DialogDescription>This activity has ended and has no report yet.</DialogDescription></DialogHeader>
      <Facts items={[["Dates", showDays(a.startDate, a.endDate)], ["Level", words(a.level)], ["Councils", a.councils.map(lcName).join(", ")], ["Standing committee", a.committee ?? ""]]} />
      <NefLink a={a} />
      {mayReport && <div><Button className={primary} onClick={onWrite}>Write the report</Button></div>}
    </DialogContent></Dialog>
  );
}

function Details({ r, onEdit, onClose }: { r: Report; onEdit: () => void; onClose: () => void }) {
  const utils = trpc.useUtils(), admin = useLocation()[0].startsWith("/admin");
  const [ask, setAsk] = useState<"approved" | "changes" | null>(null);
  const review = trpc.nrf.review.useMutation({ onSuccess: () => { toast.success("Saved."); setAsk(null); void utils.nrf.invalidate(); void utils.nef.invalidate(); void utils.admin.attention.invalidate(); }, onError: (e) => toast.error(e.message) });
  const c = r.content;
  const openFile = (key: string) => openDataUrl(() => utils.nrf.file.fetch({ reportId: r.reportId, key })).catch((e: Error) => toast.error(e.message));
  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle className="break-words pr-6">{r.title}</DialogTitle><DialogDescription>{r.sent ? `Sent on ${showDay(r.sent)}` : "Report"}{r.by ? ` by ${r.by}` : ""}</DialogDescription></DialogHeader>
          <div className="flex flex-wrap items-center gap-3"><Tag tone={r.stage}>{NRF_STAGE[r.stage]}</Tag><NefLink a={r} /></div>
          {r.late && <p className="text-sm font-semibold text-amber-800">Reported after the term in which it was proposed. The bylaws (16.13) don&apos;t allow national certificates for it.</p>}
          {r.note && <p className="whitespace-pre-wrap break-words rounded-lg bg-[#F0F7F4] p-3 text-sm text-[#1B355E]"><strong>Review:</strong> {r.note}</p>}
          <Facts items={[["Dates", showDays(r.startDate, r.endDate)], ["Councils", r.councils.map(lcName).join(", ")], ["Participants", c.participants ?? ""], ["Cost (PKR)", c.budgetActual !== null ? `${c.budgetActual.toLocaleString()}${r.budget ? ` of ${r.budget.toLocaleString()} approved` : ""}` : ""], ["Approved by", r.approvedBy ?? ""]]} />
          <dl className="space-y-3">{([["What took place", c.summary], ["Outcomes", c.outcomes], ["Impact", c.impact], ["Feedback", c.feedback], ["Challenges", c.challenges], ["Recommendations", c.recommendations]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs font-bold text-[#5D7086]">{k}</dt><dd className="whitespace-pre-wrap break-words text-sm text-[#1B355E]">{v}</dd></div>)}</dl>
          {c.files.length > 0 && <ul className="flex flex-wrap gap-2">{c.files.map((f) => <li key={f.key}><Button size="sm" variant="outline" className="h-auto whitespace-normal break-all" onClick={() => void openFile(f.key)}>{f.name}</Button></li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            {r.may.review && <><Button className={primary} onClick={() => setAsk("approved")}>Approve report</Button><Button variant="outline" onClick={() => setAsk("changes")}>Ask for changes</Button></>}
            {r.may.edit && <Button variant="outline" onClick={onEdit}>{r.stage === "changes" ? "Correct and send again" : "Edit"}</Button>}
            {r.stage === "approved" && admin && !r.late && <Button variant="outline" asChild><Link href={`/admin/activities/${r.id}/certificates`}>Certificates of this activity</Link></Button>}
          </div>
        </DialogContent>
      </Dialog>
      {ask && <DecisionDialog title={ask === "approved" ? "Approve this report" : "Ask for changes"} hint={ask === "approved" ? "The activity becomes completed, and its certificates can be issued." : "The person who sent it sees what you write."} needsNote={ask === "changes"} confirm={ask === "approved" ? "Approve" : "Send back"} busy={review.isPending} onClose={() => setAsk(null)} onSave={(note) => review.mutate({ reportId: r.reportId, decision: ask, note })} />}
    </>
  );
}

function ReportForm({ a, old, onClose }: { a: { id: number; title: string }; old: Report | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [d, setD] = useState<NrfInput>(() => { const { files, ...c } = old?.content ?? { summary: "", participants: null, outcomes: "", impact: "", feedback: "", challenges: "", recommendations: "", budgetActual: null, files: [] }; return { ...c, keep: files.map((f) => f.key) }; });
  const [files, setFiles] = useState<Upload[]>([]), [error, setError] = useState("");
  const set = (x: Partial<NrfInput>) => setD((v) => ({ ...v, ...x }));
  const save = trpc.nrf.save.useMutation({ onSuccess: () => { toast.success("Report sent."); void utils.nrf.invalidate(); void utils.nef.invalidate(); onClose(); }, onError: (e) => setError(e.message) });
  const long = (key: "summary" | "outcomes" | "impact" | "feedback" | "challenges" | "recommendations", label: string, rows = 2) => <div className="space-y-1 sm:col-span-2"><Label htmlFor={`r-${key}`}>{label}</Label><Textarea id={`r-${key}`} rows={rows} value={d[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>;
  const whole = (key: "participants" | "budgetActual", label: string) => <div className="space-y-1"><Label htmlFor={`r-${key}`}>{label}</Label><Input id={`r-${key}`} type="number" min={0} value={d[key] ?? ""} onChange={(e) => set({ [key]: e.target.value === "" ? null : Number(e.target.value) })} /></div>;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="break-words pr-6">Report: {a.title}</DialogTitle><DialogDescription>The Vice President for Activities reviews it.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const r = nrfInput.safeParse(d); if (!r.success) return setError(r.error.issues[0].message); setError(""); save.mutate({ activityId: a.id, report: r.data, files }); }}>
          {long("summary", "What took place", 5)}
          {whole("participants", "Participants")}{whole("budgetActual", "Money spent (PKR)")}
          {long("outcomes", "Outcomes")}{long("impact", "Impact")}{long("feedback", "Feedback from participants")}{long("challenges", "Challenges")}{long("recommendations", "Recommendations")}
          <div className="sm:col-span-2"><FilePicker id="r-files" label="Photos, attendance list or receipts" hint={`Up to ${MAX_REPORT_FILES} PDF, PNG or JPEG files, each under 1.5 MB.`} max={MAX_REPORT_FILES} kept={(old?.content.files ?? []).filter((f) => d.keep.includes(f.key))} onKept={(keep) => set({ keep })} files={files} onFiles={setFiles} /></div>
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={save.isPending}>{save.isPending ? "Sending…" : "Send report"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
