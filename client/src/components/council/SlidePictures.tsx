import { useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MAX_COUNCIL_PICTURES, MAX_PICTURE_KB, MAX_PICTURES } from "@shared/slideDesign";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readDataUrl, shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

const fits = (url: string) => (url.length - url.indexOf(",") - 1) * 0.75 <= MAX_PICTURE_KB * 1024;
/** Small files go as they are; a large one is made smaller first. */
async function prepare(file: File): Promise<string> {
  const png = file.type === "image/png";
  if (png || file.type === "image/jpeg") { const url = await readDataUrl(file); if (fits(url)) return url; }
  for (const [side, type] of [...(png ? [[1000, "image/png"], [600, "image/png"]] as const : []), [1600, "image/jpeg"], [1000, "image/jpeg"]] as const) { const url = await shrinkImage(file, side, type); if (fits(url)) return url; }
  throw new Error(`${file.name} is too large.`);
}

/** Photos and logos for slides. Without a council they are for the slides of every council. */
export function SlidePictures({ council, close }: { council: string | null; close: () => void }) {
  const query = trpc.councilWork.pictures.list.useQuery({ council }), utils = trpc.useUtils(), list = query.data ?? [], [going, setGoing] = useState<string | null>(null), max = council ? MAX_COUNCIL_PICTURES : MAX_PICTURES;
  const add = trpc.councilWork.pictures.add.useMutation(), refresh = () => { void utils.councilWork.pictures.invalidate(); void utils.councilWork.words.invalidate(); void utils.councilWork.own.words.invalidate(); };
  const remove = trpc.councilWork.pictures.remove.useMutation({ onSuccess: refresh, onError: (e) => { toast.error(e.message); } });
  const send = async (files: File[]) => {
    const wrong: string[] = [];
    for (const [i, f] of Array.from(files.entries())) {
      setGoing(`${i + 1} of ${files.length}`);
      try { const url = await prepare(f); await add.mutateAsync({ council, name: f.name.replace(/\.\w+$/, ""), data: url.slice(url.indexOf(",") + 1) }); } catch (e) { wrong.push(`${f.name}: ${(e as Error).message}`); }
    }
    setGoing(null); refresh();
    if (wrong.length) toast.error(wrong.slice(0, 4).join("\n")); else toast.success(files.length === 1 ? "Picture added" : `${files.length} pictures added`);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !going && close()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <DialogHeader><DialogTitle>Pictures for slides</DialogTitle><DialogDescription>{council ? "For your council's own slides." : "For the slides of every council and the plenary."} PNG or JPEG. The name of the file becomes the name of the picture; a picture with the same name takes the place of the old one.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-3 text-sm"><Button asChild className={primary}><label className="cursor-pointer focus-within:ring-2"><ImagePlus aria-hidden />{going ? `Adding ${going}` : "Add pictures"}<input type="file" multiple accept="image/png,image/jpeg" className="sr-only" disabled={Boolean(going)} onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) void send(files); }} /></label></Button><span className="text-[#5D7086]">{list.length} of {max}</span></div>
        {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
        {query.data && !list.length && <p className="text-sm text-[#5D7086]">No pictures yet. Slides show a coloured shape or the name until you add them.</p>}
        <ul className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto text-sm sm:grid-cols-4">{list.map((p) => (
          <li key={p.name} className="rounded-lg border border-[#D9E4E1] p-2"><Thumb council={council} name={p.name} /><div className="mt-1 flex items-start justify-between gap-1"><span className="min-w-0 break-words text-[#1B355E]">{p.name}</span><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-700" disabled={remove.isPending} aria-label={`Delete ${p.name}`} onClick={() => { if (window.confirm(`Delete the picture "${p.name}"? Slides that use it show a coloured shape instead.`)) remove.mutate({ council, name: p.name }); }}><Trash2 aria-hidden /></Button></div></li>))}</ul>
      </DialogContent>
    </Dialog>
  );
}

function Thumb({ council, name }: { council: string | null; name: string }) {
  const { data } = trpc.councilWork.pictures.show.useQuery({ council, name }, { staleTime: 300_000 });
  return <div className="flex h-24 items-center justify-center rounded bg-[#8CA0B3]">{data && <img src={data.src} alt={name} className="max-h-24 max-w-full object-contain" />}</div>;
}
