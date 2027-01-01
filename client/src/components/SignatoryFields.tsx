import { toast } from "sonner";
import type { Signatory } from "@shared/certificates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shrinkImage } from "@/lib/letterFiles";

export const EMPTY_SIGNATORY: Signatory = { name: "", title: "", signature: null, stamp: null };

/** A picture chosen from this device, or the one already saved. */
export function PicturePick({ id, label, value, onChange, maxSide = 900, type = "image/png" }: { id: string; label: string; value: string | null; onChange: (v: string | null) => void; maxSide?: number; type?: "image/png" | "image/jpeg" }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        {value?.startsWith("data:") && <img src={value} alt="" className="h-12 max-w-24 rounded border border-[#D9E4E1] bg-white object-contain p-1" />}
        <Button type="button" size="sm" variant="outline" asChild>
          <label className="cursor-pointer">{value ? "Replace" : "Choose picture"}
            <input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try { onChange(await shrinkImage(file, maxSide, type)); } catch (err) { toast.error((err as Error).message); }
            }} />
          </label>
        </Button>
        {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
        {value?.startsWith("evidence:") && <span className="text-xs text-[#5D7086]">Saved</span>}
      </div>
    </div>
  );
}

export function SignatoryFields({ prefix, value, onChange }: { prefix: string; value: Signatory; onChange: (s: Signatory) => void }) {
  const set = (patch: Partial<Signatory>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor={`${prefix}-name`}>Name</Label><Input id={`${prefix}-name`} value={value.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor={`${prefix}-title`}>Position</Label><Input id={`${prefix}-title`} value={value.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></div>
      <PicturePick id={`${prefix}-signature`} label="Signature" value={value.signature} onChange={(signature) => set({ signature })} />
      <PicturePick id={`${prefix}-stamp`} label="Stamp" value={value.stamp} onChange={(stamp) => set({ stamp })} />
    </div>
  );
}
