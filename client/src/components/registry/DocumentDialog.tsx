import { useEffect, useState } from "react";
import { toast } from "sonner";
import { showPartialDate } from "@shared/councilProfile";
import { behalfLine, DOCUMENT_STATUS, DOCUMENT_TYPES, SIGNED_BY, SIGNER_ROLES } from "@shared/registry";
import LetterPreview from "@/components/LetterPreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { PersonPick, primary, readPdf, SignatureDialog, STATUS_TONE, type Person } from "./parts";

const when = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** One document: its page, who signed, its history, and what this person may do with it. */
export function DocumentDialog({ id, onClose, onEdit }: { id: number; onClose: () => void; onEdit?: (id: number) => void }) {
  const utils = trpc.useUtils();
  const query = trpc.registry.open.useQuery({ id }, { retry: false });
  const pdf = trpc.registry.pdf.useMutation();
  const signature = trpc.registry.signature.useQuery(undefined, { retry: false });
  const [ask, setAsk] = useState<"sendBack" | "cancel" | "invite" | "remove" | "email" | { behalf: number; name: string } | null>(null);
  const [note, setNote] = useState(""), [drawing, setDrawing] = useState(false);
  const d = query.data;
  const version = d && `${d.status}-${d.signers.map((s) => `${s.userId}${s.at}`).join()}-${d.log.length}`;
  useEffect(() => { if (version) pdf.mutate({ id }); }, [id, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (text: string, close = false) => ({
    onSuccess: () => { toast.success(text); setAsk(null); setNote(""); void utils.registry.invalidate(); void utils.partner.invalidate(); if (close) onClose(); },
    onError: (e: { message: string }) => { toast.error(e.message); },
  });
  const sign = trpc.registry.sign.useMutation(done("Signed."));
  const send = trpc.registry.send.useMutation(done("Sent for signing."));
  const sendBack = trpc.registry.sendBack.useMutation(done("Sent back.", true));
  const recall = trpc.registry.recall.useMutation(done("Back to draft."));
  const cancel = trpc.registry.cancel.useMutation(done("Cancelled."));
  const remove = trpc.registry.remove.useMutation(done("Deleted.", true));
  const copy = trpc.registry.attachCopy.useMutation(done("The partner's copy was saved."));
  const getCopy = trpc.registry.pdf.useMutation({ onError: (e) => toast.error(e.message) });
  const signFor = trpc.registry.signFor.useMutation(done("Signed on their behalf."));
  const email = trpc.registry.email.useMutation({ onSuccess: () => { toast.success("Emailed."); setAsk(null); }, onError: (e) => toast.error(e.message), onSettled: () => void utils.registry.invalidate() });
  const busy = [signFor, email, sign, send, sendBack, recall, cancel, remove, copy].some((m) => m.isPending);
  const save = (f: { name: string; data: string }) => download(Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)), "application/pdf", f.name);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{d?.title ?? "Document"}</DialogTitle>
          <DialogDescription>{d ? `${DOCUMENT_TYPES[d.type].label}${d.number ? `, ${d.number}` : ""}` : "Loading…"}</DialogDescription>
        </DialogHeader>
        {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
        {d && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="min-w-0">{pdf.error ? <p role="alert" className="text-sm text-red-700">{pdf.error.message}</p> : <LetterPreview pdf={pdf.data?.data ?? null} busy={pdf.isPending} label="document" allPages />}</div>
            <div className="min-w-0 space-y-4 text-sm text-[#1B355E]">
              <Badge className={STATUS_TONE[d.status]}>{DOCUMENT_STATUS[d.status]}</Badge>
              <dl className="space-y-1">{[["For", d.type === "mou" ? d.partner ?? d.recipient.name : d.recipient.name], ["Date", showPartialDate(d.on)], ["In force", d.from && `${showPartialDate(d.from)}${d.until ? ` to ${showPartialDate(d.until)}` : ", no end date"}`], ["Prepared by", d.by]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-24 shrink-0 text-[#5D7086]">{k}</dt><dd className="min-w-0 break-words font-semibold">{v}</dd></div>)}</dl>
              <div><h3 className="font-bold">Signatures</h3>
                {d.signers.length > 0 && <ul className="mt-1 space-y-1">{d.signers.map((s, i) => <li key={i} className="break-words"><strong>{s.name}</strong>, {s.position}{s.as !== "signer" && ` (${SIGNER_ROLES[s.as].toLowerCase()})`}. <span className="text-[#5D7086]">{s.at ? `${s.behalf ? behalfLine({ name: s.name }) : "Signed"} ${when(s.at)}` : d.uploaded ? "Signed on the document itself" : "Not signed yet"}</span>{s.signFor && <Button size="sm" variant="outline" className="mt-1 block h-auto whitespace-normal py-1 text-left" onClick={() => setAsk({ behalf: s.userId!, name: s.name })}>Sign on behalf of {s.name}</Button>}</li>)}</ul>}
                {d.status === "draft" && <p className="mt-1 text-[#5D7086]">When sent, it must be signed by: {d.chosen.length ? d.chosen.map((p) => p.name).join(", ") : SIGNED_BY[DOCUMENT_TYPES[d.type].signs]}.</p>}
              </div>
              {ask === "invite" ? <Invite id={d.id} signers={d.signers} onDone={() => setAsk(null)} /> : ask === "remove" ? (
                <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3"><p>{d.status === "final" || d.status === "cancelled" ? "Delete it with its signed PDF? Its QR code will no longer be found. This can't be undone." : "Delete this document? This can't be undone."}</p><div className="flex gap-2"><Button size="sm" variant="destructive" disabled={busy} onClick={() => remove.mutate({ ids: [id] })}>Delete</Button><Button size="sm" variant="ghost" onClick={() => setAsk(null)}>Keep it</Button></div></div>
              ) : ask === "email" ? (
                <form className="space-y-2 rounded-xl border border-[#D9E4E1] p-3" onSubmit={(e) => { e.preventDefault(); email.mutate({ id, to: note.trim() }); }}><Label htmlFor="doc-mail">Send the signed PDF to</Label><Input id="doc-mail" type="email" required value={note} onChange={(e) => setNote(e.target.value)} /><p className="text-xs text-[#5D7086]">It goes out in the name of the official who signed, who gets a copy and any reply.</p><div className="flex gap-2"><Button type="submit" size="sm" className={primary} disabled={busy}>{email.isPending ? "Sending…" : "Send"}</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setAsk(null); setNote(""); }}>Close</Button></div></form>
              ) : ask && typeof ask === "object" ? (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3"><p>The document will say: <strong>{behalfLine({ name: ask.name })}</strong>. It is also kept in its history and in the audit log. Their own signature and stamp are printed only if they allowed it.</p><div className="flex gap-2"><Button size="sm" className={primary} disabled={busy} onClick={() => signFor.mutate({ id, userId: ask.behalf })}>Sign on their behalf</Button><Button size="sm" variant="ghost" onClick={() => setAsk(null)}>Close</Button></div></div>
              ) : ask ? (
                <form className="space-y-2 rounded-xl border border-[#D9E4E1] p-3" onSubmit={(e) => { e.preventDefault(); if (ask === "cancel") cancel.mutate({ id, reason: note }); else sendBack.mutate({ id, note }); }}>
                  <Label htmlFor="doc-note">{ask === "cancel" ? "Why is it cancelled? People who scan its code will see that it is cancelled." : "What should be changed? All signatures on it will be cleared."}</Label>
                  <Textarea id="doc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} required minLength={3} />
                  <div className="flex gap-2"><Button type="submit" size="sm" disabled={busy} className={primary}>{ask === "cancel" ? "Cancel the document" : "Send back"}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setAsk(null)}>Keep as it is</Button></div>
                </form>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {d.may.sign && (signature.data ? <Button className={primary} disabled={busy || pdf.isPending} onClick={() => sign.mutate({ ids: [id] })}>Sign this document</Button> : <Button className={primary} onClick={() => setDrawing(true)}>Add your signature to sign</Button>)}
                  {d.may.sign && <Button variant="outline" onClick={() => setAsk("sendBack")}>Ask for changes</Button>}
                  {d.may.edit && <Button className={primary} disabled={busy} onClick={() => send.mutate({ ids: [id] })}>Send for signing</Button>}
                  {d.may.edit && onEdit && <Button variant="outline" onClick={() => onEdit(id)}>Edit</Button>}
                  {d.may.invite && <Button variant="outline" onClick={() => setAsk("invite")}>Invite signatories</Button>}
                  {(d.hasFile || d.may.recall) && pdf.data && <Button variant="outline" onClick={() => save(pdf.data)}>Download PDF</Button>}
                  {d.may.email && <Button variant="outline" onClick={() => { setNote(d.mailTo); setAsk("email"); }}>{d.mails.some((m) => !m.why) ? "Email it again" : "Send by email"}</Button>}
                  {d.hasCopy && <Button variant="outline" disabled={getCopy.isPending} onClick={async () => save(await getCopy.mutateAsync({ id, copy: true }))}>Copy signed by the partner</Button>}
                  {d.may.copy && <Button variant="outline" asChild><label className="cursor-pointer">{d.hasCopy ? "Replace the partner's copy" : "Add the copy signed by the partner"}<input type="file" accept="application/pdf" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { copy.mutate({ id, file: await readPdf(f) }); } catch (err) { toast.error((err as Error).message); } }} /></label></Button>}
                  {d.may.recall && <Button variant="outline" disabled={busy} onClick={() => recall.mutate({ id })}>Take back to draft</Button>}
                  {d.may.cancel && <Button variant="ghost" className="text-red-700" onClick={() => setAsk("cancel")}>Cancel document</Button>}
                  {d.may.remove && <Button variant="ghost" className="text-red-700" onClick={() => setAsk("remove")}>Delete</Button>}
                </div>
              )}
              {d.log.length > 0 && <details open><summary className="cursor-pointer font-bold">History</summary><ol className="mt-1 space-y-1 text-[#5D7086]">{[...d.log].reverse().map((l, i) => <li key={i} className="break-words">{when(l.at)}, {l.by}: {l.what}</li>)}</ol></details>}
            </div>
          </div>
        )}
        <SignatureDialog open={drawing} onClose={() => setDrawing(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Invite({ id, signers, onDone }: { id: number; signers: Array<{ userId: number | null; name: string; position: string; as: string }>; onDone: () => void }) {
  const utils = trpc.useUtils();
  const from = (as: string) => signers.filter((s) => s.as === as && s.userId).map((s): Person => ({ id: s.userId!, name: s.name, position: s.position }));
  const [invited, setInvited] = useState(() => from("invited")), [contact, setContact] = useState<Person | null>(() => from("contact")[0] ?? null);
  const save = trpc.registry.invite.useMutation({ onSuccess: () => { toast.success("Signatories saved."); void utils.registry.invalidate(); onDone(); }, onError: (e) => toast.error(e.message) });
  return (
    <div className="space-y-3 rounded-xl border border-[#D9E4E1] p-3">
      {invited.map((p) => <div key={p.id} className="flex items-center justify-between gap-2"><span className="min-w-0 break-words"><strong>{p.name}</strong>, {p.position}</span><Button size="sm" variant="ghost" onClick={() => setInvited(invited.filter((x) => x.id !== p.id))}>Remove</Button></div>)}
      {invited.length < 8 && <PersonPick id="invite" label="Invite someone to sign" value={null} onPick={(p) => p && !invited.some((x) => x.id === p.id) && setInvited([...invited, p])} />}
      <PersonPick id="contact" label="Contact person" value={contact} onPick={setContact} hint="Any active member or official. They have to sign too." />
      <div className="flex gap-2"><Button size="sm" className={primary} disabled={save.isPending} onClick={() => save.mutate({ id, invited: invited.map((p) => p.id), contactId: contact?.id ?? null })}>Save signatories</Button><Button size="sm" variant="ghost" onClick={onDone}>Close</Button></div>
    </div>
  );
}
