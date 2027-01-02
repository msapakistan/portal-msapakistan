import { useEffect, useState } from "react";
import { Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { showPartialDate } from "@shared/councilProfile";
import { PlenarySlideDialog, PlenarySlidesDialog } from "@/components/council/ToolkitWordsDialog";
import { PlenaryTeam } from "@/components/council/PlenaryTeam";
import { SlidePlayer } from "@/components/council/SlidePlayer";
import { selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

/** The presentation that runs on the screen of the hall, from roll call to closing, and the team that works with it. */
export function PlenarySlides() {
  const query = trpc.plenarySlides.list.useQuery(), d = query.data, [picked, setPicked] = useState<number | null>(null), id = d?.assemblies.some((a) => a.id === picked) ? picked! : d?.chosen ?? 0, a = d?.assemblies.find((x) => x.id === id);
  return (
    <section className="space-y-4 rounded-xl border border-[#D9E4E1] bg-white p-4 text-sm text-[#1B355E] sm:p-5">
      <div><h2 className="text-base font-bold">{a?.title ?? "Plenary presentation"}</h2><p className="text-[#5D7086]">All five plenaries: agenda points, motions with their votes, reports, elections and closing. What is still open stands in yellow.</p></div>
      {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
      {!d && !query.error && <div className="aspect-video animate-pulse rounded-lg bg-[#F3F8F6]" />}
      {d && !a && <p>These slides are for the plenary team. Ask the Chair or Vice Chair for access.</p>}
      {d && a && <>
        {d.assemblies.length > 1 && <div className="sm:max-w-md"><label htmlFor="slides-assembly" className="font-semibold">Assembly</label><select id="slides-assembly" className={`${selectClass} mt-1`} value={id} onChange={(e) => setPicked(Number(e.target.value))}>{d.assemblies.map((x) => <option key={x.id} value={x.id}>{x.title}{x.over ? " (over)" : ""}</option>)}</select></div>}
        <Show key={id} id={id} a={a} />
        <PlenaryTeam key={`team${id}`} assembly={id} leads={a.leads} names={a.names} />
      </>}
    </section>
  );
}

type Row = { level: string; changed: { by: string; on: string; version: number } | null };
function Show({ id, a }: { id: number; a: Row }) {
  const utils = trpc.useUtils(), [at, setAt] = useState(0), [editing, setEditing] = useState<"all" | number | null>(null), [busy, setBusy] = useState(false), mayEdit = a.level === "edit";
  const show = trpc.plenarySlides.show.useQuery({ assembly: id }, { staleTime: Infinity, refetchOnWindowFocus: false }), shown = show.data?.version, { refetch } = show;
  // Screens in the hall follow within a few seconds when someone on the team saves.
  const version = trpc.plenarySlides.version.useQuery({ assembly: id }, { refetchInterval: 5000, refetchIntervalInBackground: true, retry: false }).data;
  useEffect(() => { if (version !== undefined && shown !== undefined && version !== shown) { void refetch(); void utils.plenarySlides.list.invalidate(); } }, [version, shown, refetch, utils]);
  const reset = trpc.plenarySlides.save.useMutation({ onSuccess: () => { void utils.plenarySlides.invalidate(); toast.success("These are the portal's slides again."); }, onError: (e) => { toast.error(e.message); } });
  const get = async () => { setBusy(true); try { const f = await utils.plenarySlides.file.fetch({ assembly: id }, { staleTime: 0 }); download(Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)), f.mime, f.name); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  if (show.error) return <p role="alert" className="text-red-700">{show.error.message}</p>;
  if (!show.data) return <div className="aspect-video animate-pulse rounded-lg bg-[#F3F8F6]" />;
  const now = Math.min(at, show.data.scenes.length - 1);
  return (
    <>
      <SlidePlayer show={show.data} at={now} setAt={setAt}>
        {mayEdit && <><Button variant="outline" onClick={() => setEditing(now)}><Pencil aria-hidden />Edit this slide</Button><Button variant="outline" onClick={() => setEditing("all")}>Edit all slides</Button></>}
        <Button variant="outline" disabled={busy} onClick={() => void get()}><Download aria-hidden />{busy ? "Preparing" : "PowerPoint"}</Button>
      </SlidePlayer>
      {a.changed ? <p className="text-emerald-800">Changed by {a.changed.by}, {showPartialDate(a.changed.on)}. New names and proposals no longer come in by themselves.{mayEdit && <> <button type="button" className="font-semibold underline underline-offset-2 disabled:opacity-50" disabled={reset.isPending} onClick={() => { if (window.confirm("Go back to the portal's slides? The changes of the plenary team are deleted.")) reset.mutate({ assembly: id, slides: null, version: a.changed!.version }); }}>Use the portal's slides again</button></>}</p>
        : <p className="text-[#5D7086]">The portal fills in the names of officials, the change proposals and the candidates of the final CCC report until someone changes a slide.</p>}
      {editing === "all" && <PlenarySlidesDialog assembly={id} close={() => setEditing(null)} />}
      {typeof editing === "number" && <PlenarySlideDialog assembly={id} index={editing} close={() => setEditing(null)} />}
    </>
  );
}
