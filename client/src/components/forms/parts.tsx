import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { readDataUrl } from "@/lib/letterFiles";

export const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
export const control = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
export const words = (v: string | null | undefined) => (v ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const showDay = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
export const showDays = (a: string | null, b: string | null) => (a && b && a !== b ? `${showDay(a)} to ${showDay(b)}` : showDay(a) || "No date");
export const TONE = { submitted: "bg-amber-100 text-amber-900", due: "bg-amber-100 text-amber-900", changes: "bg-sky-100 text-sky-900", approved: "bg-emerald-100 text-emerald-900", rejected: "bg-red-100 text-red-900", withdrawn: "bg-slate-200 text-slate-800" } as const;
export const Tag = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[tone]}`}>{children}</span>;
/** Members open these pages at /nef and /nrf, officials under /admin. */
export const useFormPath = () => { const admin = useLocation()[0].startsWith("/admin"); return (form: "nef" | "nrf") => `${admin ? "/admin" : ""}/${form}`; };

export const Facts = ({ items }: { items: Array<[string, React.ReactNode]> }) => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{items.filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs font-bold text-[#5D7086]">{k}</dt><dd className="whitespace-pre-wrap break-words text-sm text-[#1B355E]">{v}</dd></div>)}</dl>
);

/** Asks for the reason or an optional note before a decision is saved. */
export function DecisionDialog({ title, hint, needsNote, confirm, busy, onSave, onClose }: { title: string; hint: string; needsNote: boolean; confirm: string; busy: boolean; onSave: (note: string) => void; onClose: () => void }) {
  const [note, setNote] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{hint}</DialogDescription></DialogHeader>
        <Textarea aria-label="Note" rows={4} value={note} maxLength={3000} placeholder={needsNote ? "Write the reason" : "A note, if you want to add one"} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button className={primary} disabled={busy || (needsNote && !note.trim())} onClick={() => onSave(note.trim())}>{busy ? "Saving…" : confirm}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

export type Upload = { name: string; data: string };
/** Files already kept, and new ones to send with the form. */
export function FilePicker({ id, label, hint, max, kept = [], onKept, files, onFiles }: { id: string; label: string; hint?: string; max: number; kept?: Array<{ key: string; name: string }>; onKept?: (keys: string[]) => void; files: Upload[]; onFiles: (f: Upload[]) => void }) {
  const room = max - kept.length - files.length;
  const add = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (picked.length > room) return void toast.error(`Attach at most ${max} files.`);
    for (const f of picked) {
      if (!["application/pdf", "image/png", "image/jpeg"].includes(f.type)) return void toast.error(`${f.name} is not a PDF, PNG or JPEG file.`);
      if (f.size > 1_500_000) return void toast.error(`${f.name} is over 1.5 MB.`);
    }
    try { const read = await Promise.all(picked.map(async (f) => ({ name: f.name.slice(0, 120), data: await readDataUrl(f) }))); onFiles([...files, ...read]); } catch { toast.error("This file could not be read."); }
  };
  const row = (key: string, name: string, drop: () => void) => <li key={key} className="flex items-center justify-between gap-2 rounded-md bg-[#F0F7F4] px-3 py-1.5 text-sm text-[#1B355E]"><span className="min-w-0 break-all">{name}</span><button type="button" aria-label={`Remove ${name}`} className="rounded-full p-1 hover:bg-white" onClick={drop}><X className="h-4 w-4" aria-hidden /></button></li>;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[#1B355E]">{label}</p>
      {(kept.length > 0 || files.length > 0) && <ul className="space-y-1">{kept.map((f) => row(f.key, f.name, () => onKept?.(kept.filter((x) => x.key !== f.key).map((x) => x.key))))}{files.map((f, i) => row(`new-${i}`, f.name, () => onFiles(files.filter((_, n) => n !== i))))}</ul>}
      {room > 0 && <Button type="button" size="sm" variant="outline" asChild><label htmlFor={id} className="cursor-pointer">Choose files<input id={id} type="file" multiple accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label></Button>}
      {hint && <p className="text-xs text-[#5D7086]">{hint}</p>}
    </div>
  );
}
