import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { signerContact, type DocumentStatus, type SignerContact, type Standing } from "@shared/registry";
import type { AppRouter } from "../../../../server/routers";
import SignatureEditor from "@/components/SignatureEditor";
import { PicturePick } from "@/components/SignatoryFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

export type Home = inferRouterOutputs<AppRouter>["registry"]["home"];
export type DocumentRow = Home["documents"][number];
export type Person = { id: number; name: string; position: string; /** They let the super admin print their signature in the test period. */ lends?: boolean };
export const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
export const selectClass = "h-9 w-full max-w-full rounded-md border border-input bg-white px-2 text-sm";
export const STATUS_TONE: Record<DocumentStatus, string> = { draft: "bg-slate-200 text-slate-800", signing: "bg-amber-100 text-amber-900", final: "bg-emerald-100 text-emerald-900", cancelled: "bg-red-100 text-red-900" };
export const STANDING_TONE: Record<Standing, string> = { coming: "bg-sky-100 text-sky-900", active: "bg-emerald-100 text-emerald-900", ending: "bg-amber-100 text-amber-900", ended: "bg-slate-200 text-slate-800" };
/** Today in Pakistan, which is what dates on letters go by. */
export const todayHere = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

export function Field({ id, label, children, wide }: { id: string; label: string; children: React.ReactNode; wide?: boolean }) {
  return <div className={`min-w-0 space-y-1 ${wide ? "sm:col-span-2" : ""}`}><Label htmlFor={id}>{label}</Label>{children}</div>;
}

/** Finds one active member or official by name or membership ID. */
export function PersonPick({ id, label, value, onPick, hint }: { id: string; label: string; value: Person | null; onPick: (p: Person | null) => void; hint?: string }) {
  const [text, setText] = useState(""), [asked, setAsked] = useState("");
  useEffect(() => { const t = setTimeout(() => setAsked(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const found = trpc.registry.people.useQuery({ text: asked }, { enabled: !value && asked.length >= 2, retry: false });
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-[#B9CBC6] bg-[#F3F8F6] px-3 py-2 text-sm"><span className="min-w-0 break-words"><strong>{value.name}</strong>{value.position && `, ${value.position}`}</span><Button id={id} type="button" size="sm" variant="ghost" onClick={() => onPick(null)}>Change</Button></div>
      ) : (
        <>
          <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a name or membership ID" autoComplete="off" />
          {found.error && <p role="alert" className="text-xs text-red-700">{found.error.message}</p>}
          {asked.length >= 2 && found.data && (
            <ul className="max-h-48 divide-y divide-[#E7EFEC] overflow-y-auto rounded-md border border-[#D9E4E1] bg-white">
              {found.data.map((p) => <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-[#F3F8F6]" onClick={() => { onPick(p); setText(""); }}><strong>{p.name}</strong><span className="block text-xs text-[#5D7086]">{p.position}</span></button></li>)}
              {!found.data.length && <li className="px-3 py-2 text-sm text-[#5D7086]">No active member or official matches.</li>}
            </ul>
          )}
        </>
      )}
      {hint && <p className="text-xs text-[#5D7086]">{hint}</p>}
    </div>
  );
}

/** The email address and phone number under a person's signature. Only they can change theirs. */
function ContactForm({ now }: { now: SignerContact }) {
  const utils = trpc.useUtils(), [f, setF] = useState(now);
  const save = trpc.registry.saveContact.useMutation({ onSuccess: () => { toast.success("Your contact details were saved."); void utils.registry.invalidate(); }, onError: (e) => toast.error(e.message) });
  return (
    <form className="space-y-3 rounded-lg border border-[#D9E4E1] p-3" onSubmit={(e) => { e.preventDefault(); const ready = signerContact.safeParse(f); if (!ready.success) return void toast.error(ready.error.issues[0].message); save.mutate(ready.data); }}>
      <div><h3 className="text-sm font-bold text-[#1B355E]">Contact details under your signature</h3><p className="text-xs text-[#5D7086]">Everyone who gets the document can read them. Leave a box empty to leave it out.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="own-email" label="Email"><Input id="own-email" type="email" maxLength={190} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field id="own-phone" label="Contact number"><Input id="own-phone" type="tel" maxLength={30} placeholder="+92 300 0000000" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Button className={primary} disabled={save.isPending}>Save contact details</Button>
    </form>
  );
}

/** The signature (and stamp) a person puts on the documents they sign. */
export function SignatureDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const utils = trpc.useUtils();
  const own = trpc.registry.signature.useQuery(undefined, { enabled: open, retry: false });
  const contact = trpc.registry.contact.useQuery(undefined, { enabled: open, retry: false });
  const [stamp, setStamp] = useState<string | null>();
  const [fresh, setFresh] = useState(false);
  const save = trpc.registry.saveSignature.useMutation({
    onSuccess: () => { toast.success("Your signature was saved."); void utils.registry.invalidate(); setFresh(false); setStamp(undefined); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  const lend = trpc.registry.lendSignature.useMutation({ onSuccess: (r) => { toast.success(r.on ? "Allowed." : "Stopped."); void utils.registry.invalidate(); }, onError: (e) => toast.error(e.message) });
  const saved = own.data?.signature ?? null, shownStamp = stamp === undefined ? own.data?.stamp ?? null : stamp;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle className="px-5 sm:px-0">Your signature and contact details</DialogTitle><DialogDescription>It is printed on documents that you sign yourself. Documents you already signed keep the signature they have.</DialogDescription></DialogHeader>
        {own.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-[#F3F8F6]" /> : (
          <div className="space-y-4">
            {contact.data && <ContactForm now={contact.data} />}
            <PicturePick id="own-stamp" label="Stamp of your office (optional)" value={shownStamp} onChange={setStamp} maxSide={600} />
            {saved && !fresh ? (
              <div className="space-y-3"><img src={saved} alt="Your saved signature" className="h-24 max-w-full rounded border border-[#D9E4E1] bg-white object-contain p-2" />
                <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setFresh(true)}>Change signature</Button>{stamp !== undefined && <Button className={primary} disabled={save.isPending} onClick={() => save.mutate({ signature: saved, stamp })}>Save stamp</Button>}</div></div>
            ) : <SignatureEditor submitLabel="Save signature" saving={save.isPending} onCancel={saved ? () => setFresh(false) : onClose} onSave={(signature) => save.mutate({ signature, stamp })} />}
            {saved && own.data?.testPeriod && <label className="flex items-start gap-2 rounded-lg border border-[#B9CBC6] bg-[#F3F8F6] p-3 text-sm text-[#1B355E]"><input type="checkbox" className="mt-1" checked={own.data.lend} disabled={lend.isPending} onChange={(e) => lend.mutate({ on: e.target.checked })} /><span>During the test period, the super admin may put my signature and stamp on documents without asking me each time. Each document says so, I get a notice, and I can stop this at any time.</span></label>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export const readPdf = (file: File) => new Promise<{ name: string; data: string }>((resolve, reject) => {
  if (file.size > 4_000_000) return reject(new Error("The PDF must be under 4 MB."));
  const r = new FileReader();
  r.onload = () => resolve({ name: file.name.slice(0, 120), data: String(r.result).replace(/^data:[^;]*;/, "data:application/pdf;") });
  r.onerror = () => reject(new Error("Could not read that file."));
  r.readAsDataURL(file);
});
