import { useState } from "react";
import { FileText, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { cccReportInput, REPORT_KIND, type CccReportInput, type ReportKind } from "@shared/elections";
import { control, primary } from "@/components/forms/parts";
import { PersonPick, type Person } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { card, useDone, type ElectionData } from "./parts";

const moment = (d: string) => new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });

/** The CCC writes its report here. Releasing the final one decides who contests the election. */
export function Report({ e }: { e: ElectionData }) {
  const query = trpc.elections.report.useQuery({ electionId: e.id }, { retry: false, refetchOnWindowFocus: false }), utils = trpc.useUtils(), d = query.data;
  const open = (n: number) => openDataUrl(() => utils.elections.reportFile.fetch({ electionId: e.id, n })).catch((x: Error) => toast.error(x.message));
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  return (
    <div className="space-y-5">
      <section className={`space-y-3 ${card} p-5`}><h2 className="font-bold text-[#1B355E]">Released reports</h2>
        {d.releases.length ? <ul className="divide-y divide-[#E7EFEC]">{d.releases.map((r) => <li key={r.n} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0"><strong className="text-[#1B355E]">{REPORT_KIND[r.kind]}</strong><span className="block text-[#5D7086]">{moment(r.at)}, {r.by}</span></span><Button size="sm" variant="outline" onClick={() => void open(r.n)}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> Open PDF</Button></li>)}</ul>
          : <p className="text-sm text-[#5D7086]">The Constitution Credential Committee has not released a report yet.</p>}
        <p className="text-sm text-[#1B355E]">Only the candidates found valid in the final report contest the election.</p>
      </section>
      {d.draft && <Editor key={e.id} e={e} start={d.draft} motions={d.motions} waiting={d.waiting} changed={d.changed} locked={!d.edits} />}
    </div>
  );
}

function Editor({ e, start, motions, waiting, changed, locked }: { e: ElectionData; start: CccReportInput; motions: Array<{ id: number; section: string; title: string }>; waiting: number; changed: boolean; locked: boolean }) {
  const [d, setD] = useState(start), [saved, setSaved] = useState(JSON.stringify(start)), [name, setName] = useState(""), [person, setPerson] = useState<Person | null>(null), [role, setRole] = useState("");
  const done = useDone(), utils = trpc.useUtils(), set = (x: Partial<CccReportInput>) => setD((v) => ({ ...v, ...x }));
  const save = trpc.elections.saveReport.useMutation(done("Saved.")), release = trpc.elections.releaseReport.useMutation(done("Report released."));
  const dirty = JSON.stringify(d) !== saved;
  const keep = async () => { const r = cccReportInput.safeParse(d); if (!r.success) { toast.error(r.error.issues[0].message); return false; } try { await save.mutateAsync({ electionId: e.id, report: r.data }); setSaved(JSON.stringify(d)); return true; } catch { return false; } };
  const preview = async () => { if (dirty && !(await keep())) return; await openDataUrl(() => utils.elections.previewReport.fetch({ electionId: e.id, kind: waiting ? "preliminary" : "final" }, { staleTime: 0 })).catch((x: Error) => toast.error(x.message)); };
  const send = async (kind: ReportKind) => {
    if (!window.confirm(kind === "final" ? "Every candidate is told the decision, and only the valid ones contest the election. Release the final report?" : "Candidates see their result so far. Release the preliminary report?")) return;
    if (!dirty || (await keep())) release.mutate({ electionId: e.id, kind });
  };
  const motion = (id: number) => d.motions.find((m) => m.itemId === id) ?? { itemId: id, state: "" as const, remarks: "" };
  const setMotion = (id: number, x: Partial<CccReportInput["motions"][number]>) => set({ motions: [...d.motions.filter((m) => m.itemId !== id), { ...motion(id), ...x }] });
  const area = (key: "foreword" | "observations" | "interpretations" | "conclusion", label: string, hint: string, rows = 5) => <div className="space-y-1"><Label htmlFor={`r-${key}`}>{label}</Label><Textarea id={`r-${key}`} rows={rows} value={d[key]} onChange={(x) => set({ [key]: x.target.value })} />{hint && <p className="text-xs text-[#5D7086]">{hint}</p>}</div>;
  const busy = save.isPending || release.isPending;
  return (
    <fieldset disabled={locked} className={`min-w-0 space-y-6 ${card} p-5`}>
      <legend className="sr-only">Report of the CCC</legend>
      <div><h2 className="font-bold text-[#1B355E]">Write the report</h2><p className="text-sm text-[#5D7086]">The tables of candidatures and of every council&apos;s voting rights fill themselves in from this election.</p></div>
      <p className={`rounded-lg p-3 text-sm ${waiting ? "bg-amber-50 text-amber-900" : "bg-[#F0F7F4] text-[#1B355E]"}`}>{waiting ? `${waiting} candidature${waiting === 1 ? " is" : "s are"} still to be decided, in the Candidates tab.` : "Every candidature has been decided."}{changed && " Something changed after the final report. Release it again to make the change count."}</p>
      <section className="space-y-3"><h3 className="text-sm font-bold text-[#1B355E]">Members of the committee</h3><p className="text-xs text-[#5D7086]">A member chosen from the portal can open the candidatures and decide on them too.</p>
        <ul className="flex flex-wrap gap-2">{d.committee.map((m, n) => <li key={`${m.name}-${n}`} className="flex items-center gap-1 rounded-lg border border-[#D9E4E1] py-1 pl-3 pr-1 text-sm text-[#1B355E]"><span className="min-w-0 break-words">{[m.name, m.role].filter(Boolean).join(", ")}</span><Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remove ${m.name}`} onClick={() => set({ committee: d.committee.filter((_, i) => i !== n) })}><X className="h-4 w-4" /></Button></li>)}</ul>
        {e.runs && <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><div className="min-w-0"><PersonPick id="r-person" label="Member or official" value={person} onPick={setPerson} />{!person && <Input className="mt-2" aria-label="Or type a name" placeholder="Or type a name" value={name} onChange={(x) => setName(x.target.value)} />}</div><div className="space-y-1"><Label htmlFor="r-role">Role or position</Label><Input id="r-role" value={role} onChange={(x) => setRole(x.target.value)} /></div><Button type="button" variant="outline" disabled={!person && name.trim().length < 2} onClick={() => { set({ committee: [...d.committee, { userId: person?.id ?? null, name: person?.name ?? name.trim(), role: role.trim() }] }); setPerson(null); setName(""); setRole(""); }}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add</Button></div>}
      </section>
      {area("foreword", "Foreword", "")}
      {motions.length > 0 && <section className="space-y-3"><h3 className="text-sm font-bold text-[#1B355E]">Applications and proposals</h3>{motions.map((m) => <div key={m.id} className="grid gap-2 border-t border-[#E7EFEC] pt-3 sm:grid-cols-[1fr_9rem]"><p className="min-w-0 break-words text-sm text-[#1B355E]"><strong>{m.title}</strong><span className="block text-xs text-[#5D7086]">{m.section}</span></p><select aria-label={`Result: ${m.title}`} className={control} value={motion(m.id).state} onChange={(x) => setMotion(m.id, { state: x.target.value as "" })}><option value="">Not decided</option><option value="valid">Valid</option><option value="invalid">Invalid</option></select><Textarea aria-label={`Remarks: ${m.title}`} placeholder="Remarks, with the clause of the bylaws" rows={2} className="sm:col-span-2" value={motion(m.id).remarks} onChange={(x) => setMotion(m.id, { remarks: x.target.value })} /></div>)}</section>}
      {area("observations", "Observations and recommendations", "One line for each. Leave it empty to keep it out of the report.")}
      {area("interpretations", "Interpretations of the bylaws", "Points the committee had to interpret, with the clause.", 4)}
      {area("conclusion", "Conclusion", "", 4)}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className={primary} disabled={busy || !dirty} onClick={() => void keep()}>{dirty ? "Save" : "Saved"}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void preview()}>Preview PDF</Button>
        {!e.finalReport && <Button type="button" variant="outline" disabled={busy} onClick={() => void send("preliminary")}>Release preliminary report</Button>}
        <Button type="button" className={primary} disabled={busy || waiting > 0} onClick={() => void send("final")}>{e.finalReport ? "Release final report again" : "Release final report"}</Button>
      </div>
    </fieldset>
  );
}
