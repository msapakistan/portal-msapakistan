import { useState } from "react";
import { toast } from "sonner";
import { MSAP_COLOURS } from "@shared/plenaryDeck";
import type { EditData } from "@/components/council/plenaryShow";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";

const MOST = { logo: 1.5, back: 2 } as const, NAMES = { logo: "Logo of the assembly", back: "Background picture" } as const;
/** The logo, colours and background of one NGA or SGA. */
export function PlenaryBrand({ assembly, title, brand, close }: { assembly: number; title: string; brand: EditData["brand"]; close: () => void }) {
  const utils = trpc.useUtils(), [main, setMain] = useState(`#${brand?.main ?? MSAP_COLOURS.main}`), [second, setSecond] = useState(`#${brand?.second ?? MSAP_COLOURS.second}`), [files, setFiles] = useState<{ logo?: string | null; back?: string | null }>({});
  const save = trpc.plenarySlides.brand.useMutation({ onSuccess: () => { void utils.plenarySlides.invalidate(); toast.success("Saved. All slides have the new look."); close(); }, onError: (e) => { toast.error(e.message); } });
  const take = (what: "logo" | "back", f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) { toast.error("Choose a PNG or JPG picture."); return; }
    if (f.size > MOST[what] * 1_000_000) { toast.error(`The picture can be ${MOST[what]} MB at most.`); return; }
    const r = new FileReader();
    r.onload = () => setFiles((x) => ({ ...x, [what]: String(r.result).split(",")[1] }));
    r.onerror = () => { toast.error("This picture could not be read."); };
    r.readAsDataURL(f);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto text-sm text-[#1B355E]">
        <DialogHeader><DialogTitle>Logo and colours</DialogTitle><DialogDescription>Only for {title}. The logo of MSA-Pakistan stays at the foot of each slide.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="font-semibold">Main colour<input type="color" className="mt-1 block h-10 w-full cursor-pointer rounded border border-[#D9E4E1]" value={main} onChange={(e) => setMain(e.target.value)} /></label>
          <label className="font-semibold">Second colour<input type="color" className="mt-1 block h-10 w-full cursor-pointer rounded border border-[#D9E4E1]" value={second} onChange={(e) => setSecond(e.target.value)} /></label>
        </div>
        <p className="text-[#5D7086]">A light colour is made darker on the slides, so that the words stay readable.</p>
        {(["logo", "back"] as const).map((what) => { const has = files[what] === undefined ? brand?.[what] : Boolean(files[what]), data = files[what]; return (
          <div key={what} className="space-y-1"><label htmlFor={`brand-${what}`} className="font-semibold">{NAMES[what]}</label><p className="text-[#5D7086]">{what === "logo" ? "PNG without a background looks best, 1.5 MB at most." : "For the white slides, 1920 by 1080, PNG or JPG, 2 MB at most. Keep it light."}</p>
            {data && <img src={`data:image/${data.startsWith("iVBOR") ? "png" : "jpeg"};base64,${data}`} alt={NAMES[what]} className="h-20 rounded border border-[#D9E4E1] object-contain p-1" />}
            <div className="flex flex-wrap items-center gap-2"><input id={`brand-${what}`} type="file" accept="image/png,image/jpeg" className="max-w-full" onChange={(e) => take(what, e.target.files?.[0])} />{has && <><span className="text-emerald-800">{data ? "Ready to save" : "In use"}</span><Button variant="ghost" size="sm" className="text-red-700" onClick={() => setFiles({ ...files, [what]: null })}>Remove</Button></>}</div></div>); })}
        <DialogFooter className="flex-wrap gap-2">
          {brand && <Button variant="ghost" disabled={save.isPending} onClick={() => { if (window.confirm("Go back to the look of MSA-Pakistan? The logo and background of this assembly are deleted.")) save.mutate({ assembly, brand: null }); }}>Use the look of MSA-Pakistan</Button>}
          <Button className={primary} disabled={save.isPending} onClick={() => save.mutate({ assembly, brand: { main: main.slice(1), second: second.slice(1), ...files } })}>{save.isPending ? "Saving" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
