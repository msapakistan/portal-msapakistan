import { useState } from "react";
import { Download, Images, Pencil, Upload } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { hasWords, MAX_UPLOAD_MB, TOOL_GROUPS, TOOL_IDS, toolkitOf, toolOf, UPLOAD_TYPES, uploadType, type ToolGroup, type ToolId } from "@shared/councilToolkit";
import { KIND_FACTS, WORK_TYPES, type WorkType } from "@shared/councilWork";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../../server/routers";
import { SlidePictures } from "@/components/council/SlidePictures";
import { ToolkitWordsDialog } from "@/components/council/ToolkitWordsDialog";
import { Field, primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { download, readDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Manage = inferRouterOutputs<AppRouter>["councilWork"]["manage"];
type Target = { tool: ToolId | null; types: WorkType[] };
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const namesOf = (types: readonly WorkType[]) => (types.length === WORK_TYPES.length ? "all councils" : types.map((t) => KIND_FACTS[t].name).join(", "));
const inKit = (id: ToolId) => WORK_TYPES.filter((t) => toolkitOf(t).includes(id));

function useChange(done?: () => void) {
  const utils = trpc.useUtils();
  return { onSuccess: () => { void utils.councilWork.manage.invalidate(); void utils.councilWork.home.invalidate(); done?.(); }, onError: (e: { message: string }) => { toast.error(e.message); } };
}

/** The National Office replaces, adds or hides files of the toolkit, for one term at a time. */
export function ToolkitManager() {
  const [open, setOpen] = useState(false), [term, setTerm] = useState<string | null>(null), [target, setTarget] = useState<Target | null>(null), [editing, setEditing] = useState<ToolId | null>(null), [pictures, setPictures] = useState(false);
  const query = trpc.councilWork.manage.useQuery({ term }, { enabled: open }), d = query.data;
  const copy = trpc.councilWork.copy.useMutation(useChange(() => { toast.success("Copied. Check each file before the term starts."); }));
  return (
    <section className={card}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0"><h2 className="text-base font-bold">Edit the toolkit</h2><p className={soft}>Change the words of any letter, form, guide or slide here on the page. You can also upload your own version of a file, add new files, or hide some.</p></div>
        <Button variant={open ? "outline" : "default"} className={`shrink-0 ${open ? "" : primary}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : <><Pencil aria-hidden />Edit toolkit</>}</Button>
      </div>
      {open && query.error && <p role="alert" className="mt-3 text-red-700">{query.error.message}</p>}
      {open && d && (
        <div className="mt-4 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-56"><label htmlFor="toolkit-term" className="font-semibold">Term</label><select id="toolkit-term" className={`${selectClass} mt-1`} value={d.term} onChange={(e) => setTerm(e.target.value)}>{d.terms.map((t) => <option key={t} value={t}>{t}{t === d.now ? " (now)" : t > d.now ? " (next)" : ""}</option>)}</select></div>
            <Button variant="outline" onClick={() => setTarget({ tool: null, types: [...WORK_TYPES] })}><Upload aria-hidden />Add a new file</Button>
            <Button variant="outline" onClick={() => setPictures(true)}><Images aria-hidden />Pictures for slides</Button>
            {d.earlier && <Button variant="outline" disabled={copy.isPending} onClick={() => copy.mutate({ from: d.earlier!, to: d.term })}>Copy changes from {d.earlier}</Button>}
          </div>
          <p className={soft}>{d.term > d.now ? "Councils see these files when the new term starts." : d.term < d.now ? "This term is over. Councils no longer see these files." : "Councils see every change at once."} Your changes stay with their term; a new term starts with the files that the portal makes.</p>
          {(Object.keys(TOOL_GROUPS) as ToolGroup[]).map((g) => <Group key={g} g={g} d={d} replace={setTarget} edit={setEditing} />)}
        </div>
      )}
      {pictures && <SlidePictures council={null} close={() => setPictures(false)} />}
      {editing && d && <ToolkitWordsDialog tool={editing} term={d.term} kinds={inKit(editing)} close={() => setEditing(null)} />}
      {target && d && <UploadDialog target={target} term={d.term} close={() => setTarget(null)} />}
    </section>
  );
}

function Group({ g, d, replace, edit }: { g: ToolGroup; d: Manage; replace: (t: Target) => void; edit: (id: ToolId) => void }) {
  const file = trpc.councilWork.file.useMutation({ onSuccess: ({ name, mime, data }) => download(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), mime, name), onError: (e) => { toast.error(e.message); } });
  const remove = trpc.councilWork.remove.useMutation(useChange()), hide = trpc.councilWork.hide.useMutation(useChange()), busy = remove.isPending || hide.isPending;
  const extras = d.uploads.filter((u) => !u.tool && u.group === g);
  const line = (u: Manage["uploads"][number], back: string) => (
    <p key={u.id} className="flex flex-wrap items-center gap-x-2 break-words text-emerald-800"><span>{u.words ? `Your words for ${namesOf(u.types)}` : `Your file for ${namesOf(u.types)}: ${u.name}`}, {showPartialDate(u.on)}, {u.by}.</span><button type="button" className="font-semibold underline underline-offset-2 disabled:opacity-50" disabled={busy} onClick={() => { if (window.confirm(u.words ? `Go back to the portal's words for "${u.title}"? Your changes are deleted.` : `Remove "${u.name}"? It is deleted from the portal.`)) remove.mutate({ id: u.id, types: u.types }); }}>{back}</button></p>
  );
  return (
    <div>
      <h3 className="font-bold">{TOOL_GROUPS[g]}</h3>
      <ul className="divide-y divide-[#E7EFEC]">
        {TOOL_IDS.filter((id) => toolOf(id).group === g).map((id) => { const kinds = inKit(id), hidden = d.hidden.filter((h) => h.tool === id).map((h) => h.type), all = hidden.length === kinds.length, t = toolOf(id).title; return (
          <li key={id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0"><p className="break-words font-semibold">{t}</p>{kinds.length < WORK_TYPES.length && <p className={soft}>For {namesOf(kinds)}</p>}{toolOf(id).format === "xlsx" && <p className={soft}>Download it, change it in Excel, then press Replace.</p>}{id === "book" && <p className={soft}>Made from the bylaws in force. To change it, replace it with your own PDF.</p>}{hidden.length > 0 && <p className="text-amber-800">Hidden{all ? "" : ` for ${namesOf(hidden)}`}</p>}{d.uploads.filter((u) => u.tool === id).map((u) => line(u, "Use the portal's file again"))}</div>
            <div className="flex shrink-0 flex-wrap gap-2">{hasWords(id) && <Button size="sm" className={primary} aria-label={`Edit the words of ${t}`} onClick={() => edit(id)}><Pencil aria-hidden />Edit</Button>}{toolOf(id).format === "xlsx" && <Button size="sm" variant="outline" disabled={file.isPending} aria-label={`Download ${t}`} onClick={() => file.mutate({ council: null, type: kinds[0], tool: id })}><Download aria-hidden />Download</Button>}<Button size="sm" variant="outline" aria-label={`Upload your version of ${t}`} onClick={() => replace({ tool: id, types: kinds })}><Upload aria-hidden />Replace</Button><Button size="sm" variant="ghost" disabled={busy} aria-label={`${hidden.length ? "Show" : "Hide"} ${t}`} onClick={() => hide.mutate({ term: d.term, types: kinds, tool: id, hide: !hidden.length })}>{hidden.length ? "Show" : "Hide"}</Button></div>
          </li>); })}
        {extras.map((u) => <li key={u.id} className="py-3"><p className="break-words font-semibold">{u.title}</p>{u.text && <p className={`break-words ${soft}`}>{u.text}</p>}{line(u, "Remove")}</li>)}
      </ul>
    </div>
  );
}

function UploadDialog({ target, term, close }: { target: Target; term: string; close: () => void }) {
  const tool = target.tool && toolOf(target.tool), allowed = target.types;
  const [types, setTypes] = useState<WorkType[]>(allowed), [file, setFile] = useState<File | null>(null), [title, setTitle] = useState(""), [text, setText] = useState(""), [group, setGroup] = useState<ToolGroup>("guides"), [reading, setReading] = useState(false);
  const upload = trpc.councilWork.upload.useMutation(useChange(() => { toast.success("Uploaded"); close(); })), ready = file && types.length > 0 && (tool || title.trim().length >= 3);
  const pick = (f: File | null) => {
    if (f && !uploadType(f.name)) { toast.error("Use a PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PNG or JPEG file."); return setFile(null); }
    if (f && f.size > MAX_UPLOAD_MB * 1024 * 1024) { toast.error(`The file must be under ${MAX_UPLOAD_MB} MB.`); return setFile(null); }
    setFile(f);
  };
  const send = async () => {
    if (!file) return;
    setReading(true);
    try { const data = await readDataUrl(file); upload.mutate({ term, types, tool: target.tool, title, text, group, name: file.name, data: data.slice(data.indexOf(",") + 1) }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setReading(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{tool ? `Your version of "${tool.title}"` : "Add a new file"}</DialogTitle><DialogDescription>For the term {term}. Every council you tick gets this file as it is, so write "[College]" where its name belongs.</DialogDescription></DialogHeader>
        <div className="space-y-4 text-sm">
          {!tool && <><Field id="tool-title" label="Title"><Input id="tool-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field id="tool-text" label="What it is for (optional)"><Input id="tool-text" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} /></Field>
            <Field id="tool-group" label="Place in the toolkit"><select id="tool-group" className={selectClass} value={group} onChange={(e) => setGroup(e.target.value as ToolGroup)}>{(Object.keys(TOOL_GROUPS) as ToolGroup[]).filter((g) => g !== "book").map((g) => <option key={g} value={g}>{TOOL_GROUPS[g]}</option>)}</select></Field></>}
          <fieldset><legend className="font-semibold">Who gets it</legend><div className="mt-1 grid gap-1 sm:grid-cols-2">{allowed.map((t) => <label key={t} className="flex items-center gap-2"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))} />{KIND_FACTS[t].name}</label>)}</div></fieldset>
          <Field id="tool-file" label={`File (at most ${MAX_UPLOAD_MB} MB)`}><Input id="tool-file" type="file" accept={Object.keys(UPLOAD_TYPES).map((e) => `.${e}`).join(",") + ",.jpeg"} onChange={(e) => pick(e.target.files?.[0] ?? null)} /></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={close}>Cancel</Button><Button className={primary} disabled={!ready || reading || upload.isPending} onClick={() => void send()}>{reading || upload.isPending ? "Uploading" : "Upload"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
