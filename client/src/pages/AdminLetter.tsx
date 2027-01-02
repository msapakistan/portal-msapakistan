import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, CalendarDays, Download, FileDown, FileUp, History, ImagePlus, PenLine, Plus, Save, Trash2, Undo2 } from "lucide-react";
import {
  DEFAULT_LETTER_DESIGN,
  LETTER_COLOURS,
  LETTER_FIELDS,
  LETTER_FONTS,
  LETTER_PARTS,
  letterDesignSchema,
  letterFileSchema,
  type LetterDesign,
  type LetterField,
  type LetterFont,
} from "@shared/letterDesign";
import type { LetterTerm } from "@shared/letterTerms";
import { canEditLetter } from "@shared/letterAccess";
import goldenSeal from "@/assets/msap/golden-seal.png";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import LetterPreview from "@/components/LetterPreview";
import { PageHeader } from "@/components/PageHeader";
import SignatureEditor from "@/components/SignatureEditor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { download, readDataUrl, shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Official = LetterDesign["officials"][number];
const keysOf = <T extends object>(o: T) => Object.keys(o) as Array<keyof T & string>;
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

export default function AdminLetter() {
  const { user, loading } = useAuth();
  if (loading) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  if (!canEditLetter(user)) return <AccessDenied />;
  return <LetterEditor />;
}

function LetterEditor() {
  const utils = trpc.useUtils();
  const [chosen, setChosen] = useState<number | undefined>();
  const query = trpc.admin.letter.get.useQuery({ termId: chosen }, { refetchOnWindowFocus: false });
  const termId = query.data?.termId;
  const [managing, setManaging] = useState(false);
  const [draft, setDraft] = useState<LetterDesign | null>(null);
  const [preview, setPreview] = useState<{ pdf: string; fits: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const render = trpc.admin.letter.preview.useMutation().mutateAsync;
  const save = trpc.admin.letter.save.useMutation();
  const addAsset = trpc.admin.letter.addAsset.useMutation();
  const exportFile = trpc.admin.letter.exportFile.useMutation();
  const importFile = trpc.admin.letter.importFile.useMutation();

  useEffect(() => {
    if (query.data && !draft) setDraft(query.data.design);
  }, [query.data, draft]);

  const changed = Boolean(draft && query.data && JSON.stringify(draft) !== JSON.stringify(query.data.design));

  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  // Redraw shortly after the last change; an older answer never replaces a newer one.
  useEffect(() => {
    if (!draft || !termId) return;
    const checked = letterDesignSchema.safeParse(draft);
    if (!checked.success) {
      setProblem(checked.error.issues[0].message);
      return;
    }
    if (draft.officials.some((o) => DEFAULT_LETTER_DESIGN.officials.some((d) => d.name === o.name))) {
      setProblem("Enter the names of this term's officials");
    } else {
      setProblem(null);
    }
    let live = true;
    const timer = setTimeout(async () => {
      setDrawing(true);
      try {
        const next = await render({ termId, design: checked.data });
        if (live) setPreview(next);
      } catch (e) {
        if (live) setProblem(messageOf(e));
      } finally {
        if (live) setDrawing(false);
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft, termId, render]);

  if (query.error) {
    return (
      <div className="rounded-xl border border-[#D9E4E1] bg-white p-6 text-sm text-[#5D7086]">
        The letter could not be loaded. <button className="font-semibold text-[#106E5B] underline" onClick={() => query.refetch()}>Try again</button>
      </div>
    );
  }
  if (!draft || !query.data || !termId) return <div className="h-64 animate-pulse rounded-xl bg-white" />;

  const set = (patch: Partial<LetterDesign>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setOfficial = (i: number, patch: Partial<Official>) =>
    setDraft((d) => (d ? { ...d, officials: d.officials.map((o, n) => (n === i ? { ...o, ...patch } : o)) } : d));
  const store = async (kind: "image" | "font", dataUrl: string) => {
    try {
      return (await addAsset.mutateAsync({ kind, dataUrl })).id;
    } catch (e) {
      toast.error(messageOf(e));
      return null;
    }
  };

  const term = query.data.terms.find((t) => t.id === termId)!;
  const saveFirst = () => toast.error("Save or undo your changes to this term first.");
  const openTerm = (id: number, next: LetterDesign | null = null) => {
    setPreview(null);
    setProblem(null);
    setDraft(next);
    setChosen(id);
  };
  // The layout and the position stamps carry over; names and signatures never do.
  const copyFrom = async (id: number) => {
    try {
      const { design } = await utils.admin.letter.get.fetch({ termId: id });
      const blank = DEFAULT_LETTER_DESIGN.officials;
      setDraft({ ...design, term: term.name, officials: design.officials.map((o, i) => ({ ...o, name: blank[Math.min(i, 1)].name, signature: null, signatureSize: 100 })) });
      toast.success("Design copied. Add this term's officials and signatures.");
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  const publish = async () => {
    try {
      const next = await save.mutateAsync({ termId, design: draft });
      utils.admin.letter.get.setData({ termId: chosen }, next);
      void utils.admin.letter.get.invalidate();
      setDraft(next.design);
      toast.success(`Saved. Members who joined in term ${term.name} now get this letter.`);
    } catch (e) {
      toast.error(messageOf(e));
    }
  };
  const backUp = async () => {
    try {
      const file = await exportFile.mutateAsync(draft);
      download(JSON.stringify(file), "application/json", `msap-letter-design-${draft.term}.json`);
      toast.success("Keep this file private: it holds the officials' signatures.");
    } catch (e) {
      toast.error(messageOf(e));
    }
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = letterFileSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw new Error("bad file");
      const owner = query.data.terms.find((t) => t.name === parsed.data.design.term);
      if (owner && owner.id !== termId && changed) return saveFirst();
      const design = await importFile.mutateAsync(parsed.data);
      if (owner && owner.id !== termId) openTerm(owner.id, design);
      else setDraft({ ...design, term: term.name });
      toast.success(owner ? `Design for term ${owner.name} opened. Check the preview, then save it.` : `That file's term isn't in your list, so it was opened for term ${term.name}. Check the officials before saving.`);
    } catch (e) {
      toast.error(e instanceof SyntaxError || messageOf(e) === "bad file" ? "That isn't a letter design file." : messageOf(e));
    }
  };
  const restore = async (id: number) => {
    try {
      setDraft(await utils.admin.letter.version.fetch({ id }));
      toast.success("Earlier version opened. Save it to use it again.");
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  const unsigned = draft.officials.filter((o) => !o.signature).map((o) => o.name || "an official");

  return (
    <div className="space-y-6">
      <PageHeader
        label="Members"
        title="Membership Letter"
        description="Change the officials, signatures, text and design. Nothing changes for members until you save."
      />

      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-[#D9E4E1] bg-white p-5">
        <label className="min-w-56">
          <span className="mb-1 block text-sm font-semibold text-[#1B355E]">Term</span>
          <select aria-label="Term" value={termId} onChange={(e) => (changed ? saveFirst() : openTerm(Number(e.target.value)))} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm">
            {[...query.data.terms].reverse().map((t) => <option key={t.id} value={t.id}>{t.name}{t.saved ? "" : " (no letter yet)"}</option>)}
          </select>
        </label>
        <p className="grow pb-2 text-sm text-[#1B355E]">For members who joined {spanOf(term.from, term.until)}</p>
        <Button variant="outline" onClick={() => (changed ? saveFirst() : setManaging(true))}><CalendarDays className="mr-1.5 h-4 w-4" aria-hidden /> Terms and dates</Button>
      </section>
      <Dialog open={managing} onOpenChange={setManaging}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <TermsForm terms={query.data.terms} onDone={(ids) => {
            setManaging(false);
            if (!ids.includes(termId)) openTerm(ids[ids.length - 1]);
            // Names can have changed, so take the fresh design once it is here.
            void utils.admin.letter.get.invalidate().then(() => ids.includes(termId) && setDraft(null));
          }} />
        </DialogContent>
      </Dialog>

      {!query.data.saved && (
        <Notice>
          Term {term.name} has no letter yet, so its members are told it is being prepared. Open the term&apos;s design file under Versions, or fill in the officials, then press &quot;Save and use&quot;.
          {query.data.terms.some((t) => t.saved) && (
            <span className="mt-2 flex flex-wrap items-center gap-2">
              Copy the design of
              {query.data.terms.filter((t) => t.saved).map((t) => <Button key={t.id} size="sm" variant="outline" onClick={() => copyFrom(t.id)}>{t.name}</Button>)}
            </span>
          )}
        </Notice>
      )}

      <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-[#D9E4E1] bg-white/95 p-3 shadow-sm backdrop-blur">
        <Button onClick={publish} disabled={save.isPending || Boolean(problem) || (!changed && query.data.saved)} className="bg-[#106E5B] text-white hover:bg-[#0E5D4D]">
          <Save className="mr-1.5 h-4 w-4" aria-hidden /> {save.isPending ? "Saving…" : "Save and use"}
        </Button>
        {changed && (
          <Button variant="outline" onClick={() => setDraft(query.data.design)}>
            <Undo2 className="mr-1.5 h-4 w-4" aria-hidden /> Undo changes
          </Button>
        )}
        <span className="grow px-1 text-sm text-[#5D7086]" role="status">
          {problem ?? (changed ? "Not saved yet" : query.data.saved ? "In use" : "Not in use yet. Add the signatures, then save.")}
        </span>
        <Button variant="outline" disabled={!preview} onClick={() => preview && download(Uint8Array.from(atob(preview.pdf), (c) => c.charCodeAt(0)), "application/pdf", "sample-membership-letter.pdf")}>
          <Download className="mr-1.5 h-4 w-4" aria-hidden /> Download sample
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Tabs defaultValue="officials" className="min-w-0">
          <TabsList className="h-auto w-full flex-wrap">
            <TabsTrigger value="officials">Officials</TabsTrigger>
            <TabsTrigger value="text">Text</TabsTrigger>
            <TabsTrigger value="design">Design</TabsTrigger>
            <TabsTrigger value="versions">Versions</TabsTrigger>
          </TabsList>

          <TabsContent value="officials" className="space-y-4">
            {draft.officials.map((o, i) => (
              <OfficialPanel
                key={i}
                official={o}
                index={i}
                count={draft.officials.length}
                onChange={(patch) => setOfficial(i, patch)}
                onRemove={() => set({ officials: draft.officials.filter((_, n) => n !== i) })}
                store={store}
              />
            ))}
            {draft.officials.length < 3 && (
              <Button
                variant="outline"
                onClick={() => set({ officials: [...draft.officials, { name: "New official", title: "Position {term}", email: "", signature: null, stamp: null, signatureSize: 100 }] })}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add an official
              </Button>
            )}
          </TabsContent>

          <TabsContent value="text" className="space-y-4">
            <TextPanels draft={draft} set={set} />
          </TabsContent>

          <TabsContent value="design" className="space-y-4">
            <DesignPanels draft={draft} set={set} store={store} />
          </TabsContent>

          <TabsContent value="versions" className="space-y-4">
            <Panel title="Saved versions" hint="The last 15 of this term are kept. Opening one doesn't change members' letters until you save it.">
              {query.data.versions.length === 0 ? (
                <p className="text-sm text-[#5D7086]">Nothing saved yet.</p>
              ) : (
                <ul className="divide-y divide-[#E7EFEC]">
                  {query.data.versions.map((v, i) => (
                    <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span className="text-sm text-[#1B355E]">
                        <span className="font-semibold">Term {term.name}</span>
                        {i === 0 && <span className="ml-2 rounded-full bg-[#E7F4F0] px-2 py-0.5 text-xs font-bold text-[#106E5B]">In use</span>}
                        <span className="block text-xs text-[#5D7086]">{new Date(v.savedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}, {v.savedBy}</span>
                      </span>
                      <Button size="sm" variant="outline" onClick={() => restore(v.id)}>
                        <History className="mr-1.5 h-4 w-4" aria-hidden /> Open
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Design file" hint="A backup of this design with its signatures and stamps. Keep it private.">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={backUp} disabled={exportFile.isPending || Boolean(problem)}>
                  <FileDown className="mr-1.5 h-4 w-4" aria-hidden /> Save design file
                </Button>
                <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={importFile.isPending}>
                  <FileUp className="mr-1.5 h-4 w-4" aria-hidden /> {importFile.isPending ? "Opening…" : "Open design file"}
                </Button>
                <Button variant="ghost" onClick={() => setDraft({ ...DEFAULT_LETTER_DESIGN, term: term.name })}>Start from the standard design</Button>
                <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Design file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            </Panel>
          </TabsContent>
        </Tabs>

        <div className="min-w-0 space-y-3 xl:sticky xl:top-20 xl:self-start">
          {preview && !preview.fits && (
            <Notice>There is too much text for one page, so it runs into the signatures. Please shorten it.</Notice>
          )}
          {unsigned.length > 0 && <Notice>No signature yet for {unsigned.join(" and ")}.</Notice>}
          <LetterPreview pdf={preview?.pdf ?? null} busy={drawing} />
          <p className="text-xs text-[#5D7086]">Sample member. Each member&apos;s own name, details and QR code are filled in for them.</p>
        </div>
      </div>
    </div>
  );
}

const dayName = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const spanOf = (from: string | null, until: string | null) =>
  from && until ? `from ${dayName(from)} to ${dayName(until)}` : from ? `from ${dayName(from)} onwards` : until ? `up to ${dayName(until)}` : "at any time";

function TermsForm({ terms, onDone }: { terms: Array<LetterTerm & { saved: boolean }>; onDone: (ids: number[]) => void }) {
  const [rows, setRows] = useState(() => terms.map(({ id, name, from, saved }) => ({ id, name, from, saved })));
  const save = trpc.admin.letter.saveTerms.useMutation({ onSuccess: () => { toast.success("Terms saved."); onDone(rows.map((r) => r.id)); }, onError: (e) => toast.error(messageOf(e)) });
  const set = (i: number, patch: Partial<LetterTerm>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(rows.map(({ id, name, from }) => ({ id, name, from }))); }}>
      <DialogHeader>
        <DialogTitle>Terms and dates</DialogTitle>
        <DialogDescription>A member&apos;s letter is signed by the officials of the term they joined in. Each term runs until the day before the next one starts.</DialogDescription>
      </DialogHeader>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.id} className="grid grid-cols-[1fr_1fr_2.25rem] items-center gap-2">
            <Input aria-label={`Name of term ${i + 1}`} value={r.name} maxLength={20} required placeholder="2027-28" onChange={(e) => set(i, { name: e.target.value })} />
            {i === 0
              ? <span className="text-sm text-[#5D7086]">Everyone before the next term</span>
              : <Input aria-label={`First day of term ${r.name || i + 1}`} type="date" required value={r.from ?? ""} onChange={(e) => set(i, { from: e.target.value })} />}
            {i > 0 && !r.saved && (
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove term ${r.name || i + 1}`} onClick={() => setRows(rows.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4 text-red-700" /></Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" onClick={() => setRows([...rows, { id: Math.max(...rows.map((r) => r.id)) + 1, name: "", from: "", saved: false }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a term</Button>
        <Button type="submit" disabled={save.isPending} className="bg-[#106E5B] text-white hover:bg-[#0E5D4D]">{save.isPending ? "Saving…" : "Save terms"}</Button>
      </div>
    </form>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{children}</div>;
}

function Panel({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#D9E4E1] bg-white p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1B355E]">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-[#5D7086]">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-[#1B355E]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[#5D7086]">{hint}</span>}
    </label>
  );
}

function AssetImage({ id, alt }: { id: string; alt: string }) {
  const picture = trpc.admin.letter.asset.useQuery({ id }, { staleTime: Infinity, refetchOnWindowFocus: false });
  return picture.data ? <img src={picture.data} alt={alt} className="max-h-20 max-w-full object-contain" /> : null;
}

function PicturePicker({ label, onPick, children }: { label: string; onPick: (file: File) => void; children?: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => ref.current?.click()}>
        {children ?? <ImagePlus className="mr-1.5 h-4 w-4" aria-hidden />} {label}
      </Button>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={label}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
    </>
  );
}

type Store = (kind: "image" | "font", dataUrl: string) => Promise<string | null>;

function OfficialPanel({ official: o, index, count, onChange, onRemove, store }: {
  official: Official; index: number; count: number; onChange: (patch: Partial<Official>) => void; onRemove: () => void; store: Store;
}) {
  const [signing, setSigning] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveSignature = async (dataUrl: string) => {
    setSaving(true);
    const id = await store("image", dataUrl);
    setSaving(false);
    if (id) {
      onChange({ signature: id, signatureSize: 100 });
      setSigning(false);
    }
  };
  const pickStamp = async (file: File) => {
    try {
      const id = await store("image", await shrinkImage(file, 800, "image/png"));
      if (id) onChange({ stamp: id });
    } catch (e) {
      toast.error(messageOf(e));
    }
  };
  return (
    <Panel
      title={`Official ${index + 1}`}
      action={count > 1 && (
        <Button size="sm" variant="ghost" className="text-red-700" onClick={onRemove}>
          <Trash2 className="mr-1.5 h-4 w-4" aria-hidden /> Remove
        </Button>
      )}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input value={o.name} onChange={(e) => onChange({ name: e.target.value })} /></Field>
        <Field label="Position"><Input value={o.title} onChange={(e) => onChange({ title: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" value={o.email} onChange={(e) => onChange({ email: e.target.value })} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-sm font-semibold text-[#1B355E]">Signature</p>
          <div className="mb-2 flex h-24 items-center justify-center rounded-lg border border-[#D9E4E1] bg-[#FBFCFC] p-2">
            {o.signature ? <AssetImage id={o.signature} alt={`Signature of ${o.name}`} /> : <span className="text-xs text-[#5D7086]">None yet</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSigning(true)}>
              <PenLine className="mr-1.5 h-4 w-4" aria-hidden /> {o.signature ? "Change" : "Add signature"}
            </Button>
            {o.signature && <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ signature: null })}>Remove</Button>}
          </div>
          {o.signature && (
            <label className="mt-3 block text-xs font-semibold text-[#1B355E]">
              Size ({o.signatureSize}%)
              <input type="range" min={50} max={170} step={5} value={o.signatureSize} onChange={(e) => onChange({ signatureSize: Number(e.target.value) })} className="mt-1 w-full accent-[#138A73]" />
            </label>
          )}
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold text-[#1B355E]">Stamp</p>
          <div className="mb-2 flex h-24 items-center justify-center rounded-lg border border-[#D9E4E1] bg-[#FBFCFC] p-2">
            {o.stamp ? <AssetImage id={o.stamp} alt={`Stamp of ${o.title}`} /> : <span className="text-xs text-[#5D7086]">None yet</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <PicturePicker label={o.stamp ? "Change" : "Add stamp"} onPick={pickStamp} />
            {o.stamp && <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ stamp: null })}>Remove</Button>}
          </div>
          <p className="mt-2 text-xs text-[#5D7086]">Use a PNG with no background. The stamp belongs to the position, so it can stay when the person changes.</p>
        </div>
      </div>
      <Dialog open={signing} onOpenChange={setSigning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signature of {o.name}</DialogTitle>
            <DialogDescription>Draw it, or upload a photo of it on plain paper.</DialogDescription>
          </DialogHeader>
          <SignatureEditor onSave={saveSignature} onCancel={() => setSigning(false)} saving={saving} submitLabel="Use this signature" />
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function TextPanels({ draft, set }: { draft: LetterDesign; set: (patch: Partial<LetterDesign>) => void }) {
  const text = (key: "dateLabel" | "referenceLabel" | "referencePrefix" | "opening" | "credentialsHeading" | "sideText" | "qrCaption", label: string, hint?: string) => (
    <Field label={label} hint={hint}><Input value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  const setRow = (i: number, patch: Partial<LetterDesign["rows"][number]>) => set({ rows: draft.rows.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
  const setTerm = (i: number, patch: Partial<LetterDesign["terms"][number]>) => set({ terms: draft.terms.map((t, n) => (n === i ? { ...t, ...patch } : t)) });
  const move = <T,>(list: T[], i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return next;
  };
  const tools = (i: number, count: number, what: string, onMove: (by: number) => void, onRemove: () => void) => (
    <div className="flex shrink-0">
      <Button type="button" size="icon" variant="ghost" disabled={i === 0} aria-label={`Move ${what} up`} onClick={() => onMove(-1)}><ArrowUp className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" disabled={i === count - 1} aria-label={`Move ${what} down`} onClick={() => onMove(1)}><ArrowDown className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${what}`} onClick={onRemove}><Trash2 className="h-4 w-4 text-red-700" /></Button>
    </div>
  );
  return (
    <>
      <p className="rounded-lg bg-[#EEF5F3] px-4 py-3 text-sm text-[#1B355E]">
        Type <code>**words**</code> for bold and <code>[[words]]</code> for bold green. <code>{"{term}"}</code>, <code>{"{name}"}</code> and <code>{"{id}"}</code> are filled in for you.
      </p>
      <Panel title="Top of the letter">
        <Field label="Heading" hint="Up to two lines."><Textarea rows={2} value={draft.heading} onChange={(e) => set({ heading: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("dateLabel", "Date label")}
          {text("referenceLabel", "Reference label")}
          {text("referencePrefix", "Reference starts with", "Followed by the term and the member's number.")}
          {text("sideText", "Side band")}
        </div>
        {text("opening", "Line above the name")}
        <Field label="Statement under the name"><Textarea rows={5} value={draft.statement} onChange={(e) => set({ statement: e.target.value })} /></Field>
      </Panel>

      <Panel title="Member's details">
        {text("credentialsHeading", "Heading")}
        {draft.rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input aria-label={`Label ${i + 1}`} value={r.label} onChange={(e) => setRow(i, { label: e.target.value })} />
            <select aria-label={`Detail ${i + 1}`} value={r.field} onChange={(e) => setRow(i, { field: e.target.value as LetterField })} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm">
              {keysOf(LETTER_FIELDS).map((f) => <option key={f} value={f}>{LETTER_FIELDS[f]}</option>)}
            </select>
            {tools(i, draft.rows.length, `detail ${i + 1}`, (by) => set({ rows: move(draft.rows, i, by) }), () => set({ rows: draft.rows.filter((_, n) => n !== i) }))}
          </div>
        ))}
        {draft.rows.length < 7 && (
          <Button type="button" size="sm" variant="outline" onClick={() => set({ rows: [...draft.rows, { label: "Date of issue:", field: "issued" }] })}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a detail
          </Button>
        )}
        {text("qrCaption", "Text under the QR code")}
      </Panel>

      <Panel title="Terms">
        {draft.terms.map((t, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-[#E7EFEC] p-3">
            <div className="flex items-center gap-2">
              <Input aria-label={`Title of paragraph ${i + 1}`} value={t.title} onChange={(e) => setTerm(i, { title: e.target.value })} className="font-semibold" />
              {tools(i, draft.terms.length, `paragraph ${i + 1}`, (by) => set({ terms: move(draft.terms, i, by) }), () => set({ terms: draft.terms.filter((_, n) => n !== i) }))}
            </div>
            <Textarea aria-label={`Paragraph ${i + 1}`} rows={4} value={t.body} onChange={(e) => setTerm(i, { body: e.target.value })} />
          </div>
        ))}
        {draft.terms.length < 8 && (
          <Button type="button" size="sm" variant="outline" onClick={() => set({ terms: [...draft.terms, { title: "New paragraph:", body: "" }] })}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a paragraph
          </Button>
        )}
      </Panel>

      <Panel title="Bottom strip">
        <Field label="Text at the very bottom" hint="Up to two lines. Leave it empty for none."><Textarea rows={2} value={draft.footer} onChange={(e) => set({ footer: e.target.value })} /></Field>
      </Panel>
    </>
  );
}

function DesignPanels({ draft, set, store }: { draft: LetterDesign; set: (patch: Partial<LetterDesign>) => void; store: Store }) {
  const pickBackground = async (file: File) => {
    try {
      const id = await store("image", await shrinkImage(file, 3508, "image/jpeg"));
      if (id) set({ background: id });
    } catch (e) {
      toast.error(messageOf(e));
    }
  };
  const pickSeal = async (file: File) => {
    try {
      const id = await store("image", await shrinkImage(file, 800, "image/png"));
      if (id) set({ sealImage: id });
    } catch (e) {
      toast.error(messageOf(e));
    }
  };
  const pickFont = async (key: LetterFont, file: File | undefined) => {
    if (!file) return;
    const id = await store("font", await readDataUrl(file));
    if (id) set({ fonts: { ...draft.fonts, [key]: id } });
  };
  return (
    <>
      <Panel title="Colours" action={<Button size="sm" variant="ghost" onClick={() => set({ colours: DEFAULT_LETTER_DESIGN.colours })}>Reset</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {keysOf(LETTER_COLOURS).map((key) => (
            <label key={key} className="flex items-center gap-3 text-sm font-semibold text-[#1B355E]">
              <input type="color" value={draft.colours[key]} onChange={(e) => set({ colours: { ...draft.colours, [key]: e.target.value } })} className="h-9 w-12 cursor-pointer rounded border border-[#D9E4E1] bg-white p-0.5" />
              {LETTER_COLOURS[key]}
            </label>
          ))}
        </div>
      </Panel>
      <Panel title="Show on the letter">
        <div className="grid gap-3 sm:grid-cols-2">
          {keysOf(LETTER_PARTS).map((key) => (
            <label key={key} className="flex items-center gap-3 text-sm text-[#1B355E]">
              <Switch checked={draft.parts[key]} onCheckedChange={(on) => set({ parts: { ...draft.parts, [key]: on } })} />
              {LETTER_PARTS[key]}
            </label>
          ))}
        </div>
      </Panel>
      <Panel title="Golden seal" hint="Shown on the ribbon at the top right.">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center">
            {draft.sealImage ? <AssetImage id={draft.sealImage} alt="Your seal" /> : <img src={goldenSeal} alt="Golden MSA Pakistan seal" className="max-h-20" />}
          </div>
          <div className="flex flex-wrap gap-2">
            <PicturePicker label="Change seal" onPick={pickSeal} />
            {draft.sealImage && <Button type="button" size="sm" variant="ghost" onClick={() => set({ sealImage: null })}>Use the golden seal</Button>}
          </div>
        </div>
        <Field label="Seal at the bottom" hint="Shown when there are one or two officials.">
          <select value={draft.sealStyle} onChange={(e) => set({ sealStyle: e.target.value as LetterDesign["sealStyle"] })} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm">
            <option value="faint">Grey seal in the paper</option>
            <option value="gold">Golden seal here too</option>
          </select>
        </Field>
      </Panel>
      <Panel
        title="A completely new page design"
        hint="Design an A4 page in Canva without any text, signatures or stamps, and download it as PNG. It replaces the paper, frame and side band here. Switch off the parts above that it already has."
      >
        {draft.background && <div className="flex justify-center rounded-lg border border-[#D9E4E1] p-2"><AssetImage id={draft.background} alt="Page design in use" /></div>}
        <div className="flex flex-wrap gap-2">
          <PicturePicker label={draft.background ? "Change page design" : "Upload page design"} onPick={pickBackground} />
          {draft.background && <Button type="button" size="sm" variant="ghost" onClick={() => set({ background: null })}>Remove</Button>}
        </div>
      </Panel>
      <Panel title="Fonts" hint="Only needed if you want your own. Upload TTF or OTF files you have a licence for.">
        {keysOf(LETTER_FONTS).map((key) => (
          <div key={key} className="flex flex-wrap items-center gap-3 text-sm text-[#1B355E]">
            <span className="w-32 font-semibold">{LETTER_FONTS[key]}</span>
            <label className="cursor-pointer rounded-md border border-[#B9CBC6] px-3 py-1.5 text-xs font-semibold focus-within:ring-2 focus-within:ring-[#138A73] hover:bg-[#F6FBF9]">
              {draft.fonts[key] ? "Your font. Change" : "Standard font. Upload"}
              <input type="file" accept=".ttf,.otf" className="sr-only" aria-label={`Font for ${LETTER_FONTS[key]}`} onChange={(e) => { void pickFont(key, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {draft.fonts[key] && <Button type="button" size="sm" variant="ghost" onClick={() => set({ fonts: { ...draft.fonts, [key]: null } })}>Use standard</Button>}
          </div>
        ))}
      </Panel>
    </>
  );
}
