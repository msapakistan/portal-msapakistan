import { useState } from "react";
import { toast } from "sonner";
import { mouStanding, STANDING } from "@shared/registry";
import { SpreadsheetInput } from "@/components/SpreadsheetInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { primary, readPdf, STANDING_TONE, todayHere } from "./parts";

const SAMPLE = [
  ["Partner", "Kind", "Website", "About", "Date", "Starts", "Ends", "Number", "Signed by MSA-Pakistan", "Signed by partner", "File"],
  ["Example Health Trust", "National organization", "https://example.org", "Training and exchange of speakers", "2026-02-10", "2026-02-10", "2027-02-09", "", "Sample Person, National President; Sample Official, Vice President for External Affairs", "Partner Person, Director", "example-mou.pdf"],
];
const plain = (name: string) => name.toLowerCase().replace(/\.pdf$/, "").replace(/[^a-z0-9]+/g, "");

/** Past MOUs in one go: a list, and the signed PDF of each. Only MOUs signed by both sides are taken. */
export function MouImport({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils(), [text, setText] = useState(""), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(""), [failed, setFailed] = useState<string[]>([]);
  const check = trpc.registry.checkMous.useMutation({ onError: (e) => toast.error(e.message) });
  const partner = trpc.registry.savePartner.useMutation(), register = trpc.registry.register.useMutation();
  const rows = (check.data ?? []).map((r) => ({ ...r, pdf: files.find((f) => plain(f.name) === plain(r.file)) ?? null })), ready = rows.filter((r) => r.ready && r.pdf);
  const run = async () => {
    const wrong: string[] = [], made = new Map<string, number>();
    let n = 0;
    for (const r of ready) {
      setBusy(`Adding ${++n} of ${ready.length}…`);
      try {
        const key = r.ready!.partner.name.toLowerCase(), partnerId = r.partnerId ?? made.get(key) ?? (await partner.mutateAsync({ id: null, partner: r.ready!.partner })).id;
        made.set(key, partnerId);
        await register.mutateAsync({ document: { ...r.ready!.document, partnerId }, file: await readPdf(r.pdf!) });
      } catch (e) { wrong.push(`${r.ready!.partner.name}: ${(e as Error).message}`); }
    }
    setBusy("");
    setFailed(wrong);
    void utils.registry.invalidate();
    if (ready.length > wrong.length) toast.success(`${ready.length - wrong.length} MOU${ready.length - wrong.length === 1 ? "" : "s"} added.`);
    if (wrong.length) check.mutate({ text }); else onClose();
  };
  return (
    <section className="space-y-5 rounded-xl border border-[#D9E4E1] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h2 className="text-lg font-bold text-[#1B355E]">Import signed MOUs</h2><p className="text-sm text-[#5D7086]">Only MOUs signed by both parties. A partner that isn&apos;t in the list yet is added.</p></div><Button variant="outline" onClick={onClose}>Back to partnerships</Button></div>
      <SpreadsheetInput label="List of MOUs" sample={{ name: "sample-signed-mous", rows: SAMPLE }} text={text} checking={check.isPending} onText={(t) => { setText(t); check.reset(); }} onCheck={(t) => check.mutate({ text: t })} />
      <div className="space-y-1"><Label htmlFor="mou-files">Signed PDFs, each under 4 MB</Label><Input id="mou-files" type="file" multiple accept="application/pdf" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} /><p className="text-xs text-[#5D7086]">Choose them all together. Their names are matched with the File column.</p></div>
      {rows.length > 0 && <ul className="divide-y divide-[#E7EFEC] rounded-lg border border-[#D9E4E1]">{rows.map((r) => { const why = r.problem ?? (r.pdf ? null : `Choose ${r.file || "its PDF"}`), s = r.ready && mouStanding(r.ready.document, todayHere()); return <li key={r.line} className="flex flex-wrap items-start justify-between gap-2 p-3 text-sm"><span className="min-w-0 break-words"><strong className="text-[#1B355E]">{r.name}</strong><span className={`block ${why ? "text-amber-800" : "text-[#5D7086]"}`}>{why ?? "Ready"}</span></span>{s && <Badge className={STANDING_TONE[s]}>{STANDING[s]}</Badge>}</li>; })}</ul>}
      {failed.length > 0 && <ul role="alert" className="text-sm text-red-700">{failed.map((f) => <li key={f}>{f}</li>)}</ul>}
      {rows.length > 0 && <Button className={primary} disabled={!ready.length || Boolean(busy)} onClick={() => void run()}>{busy || `Import ${ready.length} MOU${ready.length === 1 ? "" : "s"}`}</Button>}
    </section>
  );
}
