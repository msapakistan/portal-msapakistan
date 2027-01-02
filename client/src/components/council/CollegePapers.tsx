/** Letters and papers that a council got from its college: NOC, Letter of Support, appreciation and others. */
import { useState } from "react";
import { ExternalLink, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import { COUNCIL_DOCUMENTS, councilDocumentInput, MAX_PAPER_MB, showPartialDate, type CouncilDocument, type CouncilDocumentType } from "@shared/councilProfile";
import { FilePick } from "@/components/MemberRecord";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Paper = CouncilDocument;
const docTypes = Object.keys(COUNCIL_DOCUMENTS) as CouncilDocumentType[], selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
/** Every page that shows a council's papers, or counts on them. */
function useRefresh() { const utils = trpc.useUtils(); return () => { void utils.councilWork.invalidate(); void utils.admin.councils.invalidate(); void utils.admin.attention.invalidate(); }; }

/** The ways to open one document. */
export function PaperLinks({ council, paper: d }: { council: string; paper: Pick<Paper, "id" | "file" | "link"> }) {
  const utils = trpc.useUtils();
  const open = async () => {
    try { await openDataUrl(() => utils.councilWork.papers.file.fetch({ council, id: d.id })); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <span className="flex flex-wrap gap-x-4">
      {d.file && <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] hover:underline" onClick={() => void open()}><FileText className="h-3.5 w-3.5" aria-hidden /> Open document</button>}
      {d.link && <a href={d.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] hover:underline"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open link</a>}
    </span>
  );
}

/** NOCs and letters with their dates and versions; the newest of each type is marked. */
export function CollegePapers({ council, list, mayAdd, mayChange }: { council: string; list: Paper[]; mayAdd: boolean; mayChange: (d: Paper) => boolean }) {
  const refresh = useRefresh();
  const [editing, setEditing] = useState<Paper | "new" | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const remove = trpc.councilWork.papers.remove.useMutation({ onSuccess: () => { toast.success("Removed."); setSure(null); refresh(); }, onError: (e) => toast.error(e.message) });
  return (
    <>
      {!list.length && !editing && <p className="text-sm text-[#5D7086]">No NOC or letter has been added yet.</p>}
      <div className="space-y-4">
        {docTypes.filter((t) => list.some((d) => d.type === t)).map((t) => (
          <div key={t}>
            <h3 className="mb-1.5 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{COUNCIL_DOCUMENTS[t]}</h3>
            <ul className="space-y-3">
              {list.filter((d) => d.type === t).map((d, i, all) => (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1B355E]">{showPartialDate(d.on)} <span className="ml-1 rounded-full bg-[#EEF3F2] px-2 py-0.5 text-xs">Version {d.version}</span>{i === 0 && all.length > 1 && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">Latest</span>}</p>
                    {(d.title || d.reference) && <p className="break-words text-[#5D7086]">{[d.title, d.reference && `No. ${d.reference}`].filter(Boolean).join(", ")}</p>}
                    <PaperLinks council={council} paper={d} />
                    <p className="text-xs text-[#5D7086]">Added by {d.addedBy}{d.byCouncil ? ", for the council" : ""}</p>
                  </div>
                  {mayChange(d) && (
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(d)}>Edit</Button>
                      <Button size="sm" variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => (sure === d.id ? remove.mutate({ council, id: d.id }) : setSure(d.id))}>{sure === d.id ? "Remove it?" : "Remove"}</Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {editing ? <DocumentForm key={editing === "new" ? "new" : editing.id} council={council} paper={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
        : mayAdd && <Button size="sm" variant="outline" className="mt-4" onClick={() => setEditing("new")}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a document</Button>}
    </>
  );
}

function DocumentForm({ council, paper, onDone }: { council: string; paper: Paper | null; onDone: () => void }) {
  const refresh = useRefresh();
  const [draft, setDraft] = useState({ type: paper?.type ?? ("noc" as CouncilDocumentType), on: paper?.on ?? "", version: paper ? String(paper.version) : "", title: paper?.title ?? "", reference: paper?.reference ?? "", link: paper?.link ?? "" });
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const save = trpc.councilWork.papers.save.useMutation({ onSuccess: () => { toast.success("Saved."); refresh(); onDone(); }, onError: (e) => toast.error(e.message) });
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  const field = (key: "on" | "version" | "title" | "reference" | "link", label: string, placeholder = "") => (
    <div className="space-y-1"><Label htmlFor={`doc-${key}`}>{label}</Label><Input id={`doc-${key}`} value={draft[key]} placeholder={placeholder} inputMode={key === "version" ? "numeric" : undefined} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  return (
    <form className="mt-4 space-y-3 rounded-lg bg-[#F6F9F8] p-4" onSubmit={(e) => {
      e.preventDefault();
      const checked = councilDocumentInput.safeParse({ ...draft, on: draft.on.trim() || null, version: draft.version.trim() ? Number(draft.version) : null, link: draft.link.trim() || null });
      if (!checked.success) return void toast.error(checked.error.issues[0].path[0] === "version" ? "The version is a number, like 2" : checked.error.issues[0].message);
      save.mutate({ council, id: paper?.id ?? null, document: checked.data, file });
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="doc-type">Document</Label><select id="doc-type" className={selectClass} value={draft.type} onChange={(e) => set({ type: e.target.value as CouncilDocumentType })}>{docTypes.map((t) => <option key={t} value={t}>{COUNCIL_DOCUMENTS[t]}</option>)}</select></div>
        {field("on", "Date on the document", "2023-06-20")}
        {field("version", "Version", "Next number")}
        {field("reference", "Letter number")}
      </div>
      {field("title", "Title or note")}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="doc-file">{paper?.file ? "Replace the file" : "File"}</Label><FilePick id="doc-file" file={file} onPick={setFile} maxMb={MAX_PAPER_MB} /></div>
        {field("link", "Or a link, such as Google Drive", "https://")}
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button></div>
    </form>
  );
}

/** National officials find the papers of every council in one list. */
export function AllPapers() {
  const [open, setOpen] = useState(false), [type, setType] = useState(""), [find, setFind] = useState("");
  const query = trpc.councilWork.papers.all.useQuery(undefined, { enabled: open }), all = query.data ?? [], q = find.trim().toLowerCase();
  const rows = all.filter((d) => (!type || d.type === type) && `${d.council} ${d.title} ${d.reference}`.toLowerCase().includes(q));
  return (
    <section className="rounded-xl border border-[#D9E4E1] bg-white p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0"><h2 className="text-base font-bold">Letters and papers of the colleges</h2><p className="text-[#5D7086]">NOCs, Letters of Support, appreciation letters and other papers that the councils uploaded.</p></div>
        <Button variant="outline" className="shrink-0" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Show papers"}</Button>
      </div>
      {open && query.error && <p role="alert" className="mt-3 text-red-700">{query.error.message}</p>}
      {open && query.data && <div className="mt-4 space-y-3">
        <div className="flex flex-wrap gap-2"><Input aria-label="Search papers" placeholder="Search by council or title" className="bg-white sm:w-64" value={find} onChange={(e) => setFind(e.target.value)} /><select aria-label="Kind of document" className={`${selectClass} sm:w-60`} value={type} onChange={(e) => setType(e.target.value)}><option value="">All documents</option>{docTypes.map((t) => <option key={t} value={t}>{COUNCIL_DOCUMENTS[t]}</option>)}</select></div>
        <ul className="divide-y divide-[#E7EFEC]">{rows.slice(0, 200).map((d) => <li key={d.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words font-semibold">{d.council}: {COUNCIL_DOCUMENTS[d.type]}</p><p className="break-words text-[#5D7086]">{[showPartialDate(d.on), d.title, d.reference && `No. ${d.reference}`].filter(Boolean).join(", ")}</p></div><PaperLinks council={d.short} paper={d} /></li>)}</ul>
        {!rows.length && <p className="text-[#5D7086]">{all.length ? "No document matches." : "No council has added a document yet."}</p>}
        {rows.length > 200 && <p className="text-[#5D7086]">The newest 200 of {rows.length} are shown. Search to find older ones.</p>}
      </div>}
    </section>
  );
}
