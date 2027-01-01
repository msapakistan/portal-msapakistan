import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CERTIFICATE_ROLE_IDS, CERTIFICATE_ROLES, CERTIFICATE_STYLES, certificateDesignSchema, type CertificateDesign, type CertificateRole, type CertificateStyle, type Signatory } from "@shared/certificates";
import { COMMITTEE_IDS } from "@shared/activities";
import { canEditLetter } from "@shared/letterAccess";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import LetterPreview from "@/components/LetterPreview";
import { EMPTY_SIGNATORY, PicturePick, SignatoryFields } from "@/components/SignatoryFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

type CommitteeId = (typeof COMMITTEE_IDS)[number];

/** Each term's certificate: who signs it, the wording, and its own artwork if it has any. */
export default function AdminCertificateDesign() {
  const { user, loading } = useAuth();
  const allowed = canEditLetter(user);
  const [termId, setTermId] = useState<number | undefined>();
  const query = trpc.admin.activities.certificates.design.useQuery({ termId }, { enabled: allowed, retry: false, refetchOnWindowFocus: false });
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const d = query.data;
  return (
    <div className="space-y-5 py-6">
      <Link href="/admin/activities" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Activities</Link>
      <div>
        <h1 className="text-2xl font-bold text-[#1B355E]">Certificate design and signatures</h1>
        <p className="max-w-2xl text-sm text-[#5D7086]">A certificate carries the officials of the term in which the activity took place. Changes also apply when an issued certificate is opened again.</p>
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {d && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Term">
            {d.terms.map((t) => <Button key={t.id} size="sm" variant="outline" aria-pressed={t.id === d.termId} className={t.id === d.termId ? "border-[#138A73] bg-[#E7F4F0] hover:bg-[#E7F4F0]" : ""} onClick={() => setTermId(t.id)}>{t.name}{t.ready ? "" : " (not ready)"}</Button>)}
          </div>
          <Editor key={d.termId} termId={d.termId} term={d.terms.find((t) => t.id === d.termId)?.name ?? ""} saved={d.saved} start={{ signatories: d.signers, nga: null, background: null, wording: d.wording, style: d.style }} copied={!d.saved && d.signers.some((s) => s.name)} next={d.next} nextVpm={d.nextVpm} />
        </>
      )}
    </div>
  );
}

function Editor({ termId, term, saved, start, copied, next, nextVpm }: { next: string | null; nextVpm: Signatory; termId: number; term: string; saved: CertificateDesign | null; start: CertificateDesign; copied: boolean }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<CertificateDesign>(saved ?? start);
  const [role, setRole] = useState<CertificateRole>("participant");
  const [committee, setCommittee] = useState<CommitteeId | "">("SCOPH");
  const style = draft.style ?? "classic";
  const [pdf, setPdf] = useState<string | null>(null);
  const sample = trpc.admin.activities.certificates.sample.useMutation({ onSuccess: setPdf });
  const save = trpc.admin.activities.certificates.saveDesign.useMutation({
    onSuccess: () => { toast.success(`Saved for ${term}.`); void utils.admin.activities.certificates.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const checked = certificateDesignSchema.safeParse(draft);
  useEffect(() => {
    if (!checked.success) return;
    const design = checked.data;
    const timer = setTimeout(() => sample.mutate({ termId, design, role, committee: committee || null }), 500);
    return () => clearTimeout(timer);
  }, [draft, role, committee, termId]);
  const setSigner = (i: number, s: CertificateDesign["signatories"][number]) => setDraft((d) => ({ ...d, signatories: d.signatories.map((x, n) => (n === i ? s : x)) }));
  const box = "space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5";
  return (
    <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!checked.success) return void toast.error(checked.error.issues[0].message); save.mutate({ termId, design: checked.data }); }}>
        {copied && <p className="rounded-lg bg-[#E7F4F0] p-3 text-sm text-[#1B355E]">These names come from the list of national officials for {term}. Add their signatures, then save.</p>}
        <section className={box}>
          <h2 className="font-bold text-[#1B355E]">Design</h2>
          <div className="space-y-2" role="radiogroup" aria-label="Design">
            {(Object.keys(CERTIFICATE_STYLES) as CertificateStyle[]).map((s) => (
              <label key={s} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-semibold text-[#1B355E] ${style === s ? "border-[#138A73] bg-[#E7F4F0]" : "border-[#D9E4E1]"}`}>
                <input type="radio" name="certificate-style" className="accent-[#106E5B]" checked={style === s} onChange={() => setDraft((d) => ({ ...d, style: s }))} /> {CERTIFICATE_STYLES[s]}
              </label>
            ))}
          </div>
          <p className="text-xs text-[#5D7086]">The committee designs take the colour and name of the activity's standing committee.</p>
        </section>
        <section className={box}>
          <h2 className="font-bold text-[#1B355E]">Signatories</h2>
          {draft.signatories.map((s, i) => (
            <div key={i} className="space-y-2 border-b border-[#E7EFEC] pb-4 last:border-0 last:pb-0">
              <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-[#106E5B]">Signatory {i + 1}</h3>
                {draft.signatories.length > 1 && <Button type="button" size="icon" variant="ghost" aria-label={`Remove signatory ${i + 1}`} onClick={() => setDraft((d) => ({ ...d, signatories: d.signatories.filter((_, n) => n !== i) }))}><Trash2 className="h-4 w-4 text-red-700" /></Button>}</div>
              <SignatoryFields prefix={`signer-${i}`} value={s} onChange={(v) => setSigner(i, v)} />
            </div>
          ))}
          {draft.signatories.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setDraft((d) => ({ ...d, signatories: [...d.signatories, EMPTY_SIGNATORY] }))}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a signatory</Button>}
          <p className="text-xs text-[#5D7086]">Activity certificates are signed by the President and the Vice President for Activities.</p>
        </section>
        <section className={box}>
          <h2 className="font-bold text-[#1B355E]">National General Assembly</h2>
          <p className="text-sm text-[#5D7086]">Certificates of activities marked as part of the NGA are signed by the next Vice President for Members{next ? `, of ${next}` : ""}.</p>
          {draft.nga ? <><SignatoryFields prefix="nga" value={draft.nga} onChange={(nga) => setDraft((d) => ({ ...d, nga }))} /><Button type="button" size="sm" variant="ghost" onClick={() => setDraft((d) => ({ ...d, nga: null }))}>Remove</Button></>
            : <Button type="button" size="sm" variant="outline" onClick={() => setDraft((d) => ({ ...d, nga: nextVpm }))}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add the next VPM</Button>}
        </section>
        <section className={box}>
          <h2 className="font-bold text-[#1B355E]">Wording</h2>
          {CERTIFICATE_ROLE_IDS.map((r) => (
            <div key={r} className="grid gap-3 sm:grid-cols-2">
              {(["line", "opening"] as const).map((k) => (
                <div key={k} className="space-y-1"><Label htmlFor={`${r}-${k}`}>{CERTIFICATE_ROLES[r]}: {k === "line" ? "under “Certificate”" : "sentence starts"}</Label>
                  <Input id={`${r}-${k}`} value={draft.wording[r][k]} onChange={(e) => setDraft((d) => ({ ...d, wording: { ...d.wording, [r]: { ...d.wording[r], [k]: e.target.value } } }))} /></div>
              ))}
            </div>
          ))}
        </section>
        <section className={box}>
          <h2 className="font-bold text-[#1B355E]">Artwork</h2>
          <PicturePick id="cert-background" label="Own background for this term (A4, landscape)" value={draft.background} maxSide={2400} type="image/jpeg" onChange={(background) => setDraft((d) => ({ ...d, background }))} />
          <p className="text-xs text-[#5D7086]">Leave it empty for the standard design. Use a picture without any text on it.</p>
        </section>
        <div className="flex justify-end"><Button type="submit" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : `Save for ${term}`}</Button></div>
      </form>
      <div className="space-y-3 xl:sticky xl:top-20">
        <div className="flex flex-wrap gap-2">{CERTIFICATE_ROLE_IDS.map((r) => <Button key={r} size="sm" variant="outline" aria-pressed={role === r} className={role === r ? "border-[#138A73] bg-[#E7F4F0] hover:bg-[#E7F4F0]" : ""} onClick={() => setRole(r)}>{CERTIFICATE_ROLES[r]}</Button>)}
          <select aria-label="Committee on the preview" className="h-8 rounded-md border border-input bg-white px-2 text-sm" value={committee} onChange={(e) => setCommittee(e.target.value as CommitteeId | "")}>
            {COMMITTEE_IDS.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value="">No committee</option>
          </select></div>
        <LetterPreview pdf={pdf} busy={sample.isPending} label="certificate" landscape />
        {!checked.success && <p className="text-sm text-amber-800">{checked.error.issues[0].message} to see the preview.</p>}
        {sample.error && <p role="alert" className="text-sm text-red-700">{sample.error.message}</p>}
      </div>
    </div>
  );
}
