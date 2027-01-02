import { useState } from "react";
import { Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { showPartialDate } from "@shared/councilProfile";
import { PlenarySlidesDialog } from "@/components/council/ToolkitWordsDialog";
import { primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

/** The presentation that runs on the screen of the hall, from roll call to closing. */
export function PlenarySlides() {
  const query = trpc.admin.plenary.slides.list.useQuery(), d = query.data, utils = trpc.useUtils(), mayEdit = useModuleAccess().hasAccess("plenary", "edit");
  const [picked, setPicked] = useState<number | null>(null), [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), id = picked ?? d?.chosen ?? 0, at = d?.assemblies.find((a) => a.id === id);
  const reset = trpc.admin.plenary.slides.save.useMutation({ onSuccess: () => { void utils.admin.plenary.slides.invalidate(); toast.success("These are the portal's slides again."); }, onError: (e) => { toast.error(e.message); } });
  const get = async () => { setBusy(true); try { const f = await utils.admin.plenary.slides.file.fetch({ assembly: id }, { staleTime: 0 }); download(Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)), f.mime, f.name); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  return (
    <section className="space-y-4 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
      <div><h2 className="text-base font-bold">Plenary slides</h2><p className="text-[#5D7086]">The presentation for all five plenaries: agenda points, motions with their votes, reports, elections and closing. The portal fills in the names of officials, the change proposals and the candidates of the final CCC report. What is still open stands in yellow.</p></div>
      {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
      {d && at && <>
        {d.assemblies.length > 1 ? <div className="sm:max-w-md"><label htmlFor="slides-assembly" className="font-semibold">Assembly</label><select id="slides-assembly" className={`${selectClass} mt-1`} value={id} onChange={(e) => setPicked(Number(e.target.value))}>{d.assemblies.map((a) => <option key={a.id} value={a.id}>{a.title}{a.over ? " (over)" : ""}</option>)}</select></div> : <p className="font-semibold">{at.title}</p>}
        {at.changed && <p className="text-emerald-800">Changed by {at.changed.by}, {showPartialDate(at.changed.on)}. New names and proposals no longer come in by themselves.{mayEdit && <> <button type="button" className="font-semibold underline underline-offset-2 disabled:opacity-50" disabled={reset.isPending} onClick={() => { if (window.confirm("Go back to the portal's slides? The changes of the plenary team are deleted.")) reset.mutate({ assembly: id, slides: null }); }}>Use the portal's slides again</button></>}</p>}
        <div className="flex flex-wrap gap-2"><Button className={primary} disabled={busy} onClick={() => void get()}><Download aria-hidden />{busy ? "Preparing" : "Download PowerPoint"}</Button>{mayEdit && <Button variant="outline" onClick={() => setEditing(true)}><Pencil aria-hidden />Edit slides</Button>}</div>
        {editing && <PlenarySlidesDialog assembly={id} close={() => setEditing(false)} />}
      </>}
    </section>
  );
}
