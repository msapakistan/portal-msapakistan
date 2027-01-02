import { useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2, Upload, UserRound } from "lucide-react";
import { toast } from "sonner";
import { councilShort, type Figures } from "@shared/activityReport";
import { showPartialDate } from "@shared/councilProfile";
import { draftMessage, MAX_HIGHLIGHTS, MAX_LINES, MAX_MESSAGE, MAX_PHOTOS, MESSAGE_POST_IDS, MESSAGE_POSTS, storyFile, termStoryPart, type Highlight, type MessagePost, type PictureInput, type StoryMessage } from "@shared/termStory";
import { Field, primary, selectClass } from "@/components/registry/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Of = { term: string; council: string };
const soft = "text-[#5D7086]", panel = "rounded-xl border border-[#D9E4E1] bg-white";

function Photo({ p, alt, className }: { p: Pick<PictureInput, "key" | "data">; alt: string; className: string }) {
  const saved = trpc.admin.activities.report.picture.useQuery({ key: p.key ?? "" }, { enabled: Boolean(p.key), staleTime: Infinity });
  const src = p.data ?? saved.data;
  return src ? <img src={src} alt={alt} className={`object-cover ${className}`} /> : <div className={`${saved.isLoading ? "animate-pulse" : ""} bg-[#E7EFEC] ${className}`} />;
}

function useDone(after: () => void, words: string) {
  const utils = trpc.useUtils();
  return { onSuccess: async () => { await utils.admin.activities.report.story.invalidate(); toast.success(words); after(); }, onError: (e: { message: string }) => { toast.error(e.message); } };
}

/** The messages and the activities with photos that go into the PDF of a term. */
export function TermStory({ term, council, figures }: Of & { figures: Figures }) {
  const of = { term, council }, query = trpc.admin.activities.report.story.useQuery(of), utils = trpc.useUtils();
  const [post, setPost] = useState<MessagePost | null>(null), [item, setItem] = useState<Highlight | "new" | null>(null), [loading, setLoading] = useState(false);
  const refresh = { onSuccess: () => utils.admin.activities.report.story.invalidate(), onError: (e: { message: string }) => { toast.error(e.message); } };
  const move = trpc.admin.activities.report.moveHighlight.useMutation(refresh), remove = trpc.admin.activities.report.removeHighlight.useMutation(refresh), load = trpc.admin.activities.report.load.useMutation();
  const open = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      const read = storyFile.safeParse(JSON.parse(await file.text()));
      if (!read.success) throw new Error("This is not a report content file.");
      const parts = read.data.reports.map((r) => termStoryPart.parse(r));
      let messages = 0, highlights = 0;
      // One term at a time, because photos are large.
      for (const part of parts) { const done = await load.mutateAsync(part); messages += done.messages; highlights += done.highlights; }
      await utils.admin.activities.report.invalidate();
      toast.success(messages + highlights ? `Added ${highlights} activities and ${messages} draft messages for ${parts.map((p) => p.term).join(", ")}.` : "Everything in this file is already in the reports.");
    } catch (e) { toast.error(e instanceof SyntaxError ? "This is not a report content file." : (e as Error).message.slice(0, 200)); } finally { setLoading(false); }
  };
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-40 animate-pulse rounded-xl bg-white" />;
  return (
    <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#1B355E]">Messages</h2><p className={`text-sm ${soft}`}>A message goes into the PDF after the person has agreed to the words.</p></div>
          <Button asChild variant="outline" size="sm"><label className="cursor-pointer"><Upload className="mr-1 h-4 w-4" aria-hidden />{loading ? "Adding" : "Open content file"}<input type="file" accept=".json,application/json" className="sr-only" disabled={loading} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label></Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">{MESSAGE_POST_IDS.map((id) => <MessageCard key={id} post={id} message={d.messages[id]} holder={d.holders[id].name} onEdit={() => setPost(id)} />)}</div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#1B355E]">Activities with photos</h2><p className={`text-sm ${soft}`}>A few lines and up to two photos for the activities worth showing.</p></div>
          {d.highlights.length > 0 && d.highlights.length < MAX_HIGHLIGHTS && <Button size="sm" className={primary} onClick={() => setItem("new")}><Plus className="mr-1 h-4 w-4" aria-hidden />Add activity</Button>}
        </div>
        {!d.highlights.length && <div className={`${panel} p-8 text-center text-sm ${soft}`}><p>No activity is shown with lines and photos yet.</p><Button size="sm" className={`mt-3 ${primary}`} onClick={() => setItem("new")}><Plus className="mr-1 h-4 w-4" aria-hidden />Add activity</Button></div>}
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{d.highlights.map((h, i) => (
          <li key={h.id} className={`flex min-w-0 flex-col overflow-hidden ${panel}`}>
            {h.photos.length > 0 && <div className="grid auto-cols-fr grid-flow-col gap-px">{h.photos.map((p) => <Photo key={p.key} p={p} alt={p.caption || h.title} className="h-44 w-full" />)}</div>}
            <div className="flex-1 space-y-1 p-4 text-sm"><h3 className="break-words font-bold text-[#1B355E]">{h.title}</h3>{h.line && <p className="text-[#106E5B]">{h.line}</p>}<p className="whitespace-pre-line break-words text-[#23344E]">{h.text}</p></div>
            <div className="flex items-center gap-1 border-t border-[#E7EFEC] p-2">
              <Button size="sm" variant="ghost" onClick={() => setItem(h)}><Pencil className="mr-1 h-4 w-4" aria-hidden />Edit</Button>
              <Button size="icon" variant="ghost" aria-label={`Move ${h.title} earlier`} disabled={!i || move.isPending} onClick={() => move.mutate({ ...of, id: h.id, by: -1 })}><ArrowUp className="h-4 w-4" aria-hidden /></Button>
              <Button size="icon" variant="ghost" aria-label={`Move ${h.title} later`} disabled={i === d.highlights.length - 1 || move.isPending} onClick={() => move.mutate({ ...of, id: h.id, by: 1 })}><ArrowDown className="h-4 w-4" aria-hidden /></Button>
              <Button size="icon" variant="ghost" className="ml-auto text-red-700" aria-label={`Remove ${h.title}`} disabled={remove.isPending} onClick={() => { if (window.confirm(`Remove "${h.title}" and its photos from this report?`)) remove.mutate({ ...of, id: h.id }); }}><Trash2 className="h-4 w-4" aria-hidden /></Button>
            </div>
          </li>))}</ul>
      </section>
      {post && <MessageForm of={of} post={post} message={d.messages[post]} holder={d.holders[post]} figures={figures} onClose={() => setPost(null)} />}
      {item && <HighlightForm of={of} item={item === "new" ? null : item} figures={figures} shown={d.highlights.map((h) => h.title)} onClose={() => setItem(null)} />}
    </>
  );
}

function MessageCard({ post, message: m, holder, onEdit }: { post: MessagePost; message?: StoryMessage; holder: string; onEdit: () => void }) {
  const title = `Message from the ${MESSAGE_POSTS[post]}`;
  return (
    <article className={`flex min-w-0 flex-col gap-3 p-4 text-sm ${panel}`}>
      <div className="flex items-start gap-3">
        {m?.photo ? <Photo p={m.photo} alt={m.name} className="h-14 w-14 shrink-0 rounded-lg" /> : <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-[#E7F4F0] text-[#106E5B]"><UserRound className="h-6 w-6" aria-hidden /></div>}
        <div className="min-w-0 flex-1"><h3 className="font-bold text-[#1B355E]">{title}</h3><p className={`break-words ${soft}`}>{m?.name || holder || "No name on the officials list for this term"}</p></div>
        {m?.text && <Badge className={m.agreed ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}>{m.agreed ? "In the PDF" : "Draft"}</Badge>}
      </div>
      {m?.text && <p className="line-clamp-6 whitespace-pre-line break-words text-[#23344E]">{m.text}</p>}
      <div className="mt-auto"><Button size="sm" variant="outline" aria-label={`${m?.text ? "Edit" : "Write"}: ${title}`} onClick={onEdit}><Pencil className="mr-1 h-4 w-4" aria-hidden />{m?.text ? "Edit" : "Write"}</Button></div>
    </article>
  );
}

const fresh = (p: { key: string; name: string; caption: string }): PictureInput => ({ key: p.key, name: p.name, caption: p.caption });
function PhotoPick({ id, label, side, onPick }: { id: string; label: string; side: number; onPick: (p: PictureInput) => void }) {
  const pick = async (f: File | undefined) => { if (f) try { onPick({ data: await shrinkImage(f, side, "image/jpeg"), name: f.name.slice(0, 120), caption: "" }); } catch (e) { toast.error((e as Error).message); } };
  return <Button asChild type="button" size="sm" variant="outline"><label htmlFor={id} className="cursor-pointer"><ImagePlus className="mr-1 h-4 w-4" aria-hidden />{label}<input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label></Button>;
}

function MessageForm({ of, post, message: m, holder, figures, onClose }: { of: Of; post: MessagePost; message?: StoryMessage; holder: { name: string; position: string }; figures: Figures; onClose: () => void }) {
  const [name, setName] = useState(m?.name || holder.name), [position, setPosition] = useState(m?.position || holder.position), [text, setText] = useState(m?.text ?? ""), [photo, setPhoto] = useState<PictureInput | null>(m?.photo ? fresh(m.photo) : null), [agreed, setAgreed] = useState(Boolean(m?.agreed));
  const save = trpc.admin.activities.report.saveMessage.useMutation(useDone(onClose, agreed ? "Saved. The message is in the PDF." : "Saved as a draft."));
  const write = (t: string) => { setText(t); setAgreed(false); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Message from the {MESSAGE_POSTS[post]}</DialogTitle><DialogDescription>Term {of.term}{of.council && `, ${councilShort(of.council)}`}</DialogDescription></DialogHeader>
        <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...of, post, message: { name, position, text, photo, agreed } }); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="msg-name" label="Name"><Input id="msg-name" required maxLength={120} value={name} onChange={(e) => { setName(e.target.value); setAgreed(false); }} /></Field>
            <Field id="msg-position" label="Position"><Input id="msg-position" required maxLength={160} value={position} onChange={(e) => setPosition(e.target.value)} /></Field>
          </div>
          <div className="flex items-center gap-3">
            {photo && <Photo p={photo} alt={name} className="h-16 w-16 rounded-lg" />}
            <PhotoPick id="msg-photo" label={photo ? "Change photo" : "Add photo"} side={600} onPick={setPhoto} />
            {photo && <Button type="button" size="sm" variant="ghost" onClick={() => setPhoto(null)}>Remove photo</Button>}
          </div>
          <Field id="msg-text" label="Message"><Textarea id="msg-text" rows={11} maxLength={MAX_MESSAGE} value={text} onChange={(e) => write(e.target.value)} /></Field>
          {!text.trim() && <Button type="button" size="sm" variant="outline" onClick={() => write(draftMessage(post, figures))}>Start from a draft</Button>}
          <label className="flex items-start gap-2 text-[#1B355E]"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#138A73]" checked={agreed} disabled={!text.trim()} onChange={(e) => setAgreed(e.target.checked)} /><span>{name.trim() || "This person"} has agreed to these words. Put them in the PDF.</span></label>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Close</Button><Button type="submit" className={primary} disabled={save.isPending}>{agreed ? "Save" : "Save draft"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function HighlightForm({ of, item, figures, shown, onClose }: { of: Of; item: Highlight | null; figures: Figures; shown: string[]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [title, setTitle] = useState(item?.title ?? ""), [line, setLine] = useState(item?.line ?? ""), [text, setText] = useState(item?.text ?? ""), [photos, setPhotos] = useState<PictureInput[]>(item?.photos.map(fresh) ?? []);
  const save = trpc.admin.activities.report.saveHighlight.useMutation(useDone(onClose, "Saved. It is in the PDF."));
  const choose = async (id: number) => {
    const r = figures.rows.find((x) => x.id === id);
    if (!r) return;
    setTitle(r.title.slice(0, 200));
    setLine([showPartialDate(r.monthOnly ? r.on!.slice(0, 7) : r.on!), r.councils.length > 3 ? `${r.councils.length} local councils` : r.councils.map(councilShort).join(", ")].filter(Boolean).join(", ").slice(0, 160));
    try { setText(await utils.admin.activities.report.about.fetch({ id })); } catch (e) { toast.error((e as Error).message); }
  };
  const change = (i: number, to: Partial<PictureInput> | null) => setPhotos(to ? photos.map((p, n) => (n === i ? { ...p, ...to } : p)) : photos.filter((_, n) => n !== i));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{item ? "Edit activity" : "Add activity"}</DialogTitle><DialogDescription>It is shown in the PDF of term {of.term}{of.council && `, ${councilShort(of.council)}`}.</DialogDescription></DialogHeader>
        <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...of, id: item?.id ?? null, highlight: { title, line, text, photos } }); }}>
          {!item && <Field id="hl-from" label="Take from the term's activities"><select id="hl-from" className={selectClass} defaultValue="" onChange={(e) => void choose(Number(e.target.value))}><option value="">Choose, or write your own below</option>{figures.rows.filter((r) => !shown.includes(r.title)).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></Field>}
          <Field id="hl-title" label="Activity"><Input id="hl-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field id="hl-line" label="When and where"><Input id="hl-line" maxLength={160} value={line} onChange={(e) => setLine(e.target.value)} /></Field>
          <Field id="hl-text" label="A few lines"><Textarea id="hl-text" rows={6} maxLength={MAX_LINES} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          {photos.map((p, i) => <div key={p.key ?? i} className="flex flex-wrap items-center gap-3"><Photo p={p} alt={p.caption || `Photo ${i + 1}`} className="h-20 w-28 rounded-lg" /><div className="min-w-48 flex-1"><Field id={`hl-cap-${i}`} label={`Caption of photo ${i + 1}`}><Input id={`hl-cap-${i}`} maxLength={160} value={p.caption} onChange={(e) => change(i, { caption: e.target.value })} /></Field></div><Button type="button" size="sm" variant="ghost" onClick={() => change(i, null)}>Remove photo</Button></div>)}
          {photos.length < MAX_PHOTOS && <PhotoPick id="hl-photo" label="Add photo" side={1400} onPick={(p) => setPhotos([...photos, p])} />}
          <p className={soft}>Use photos that the people in them are happy to share, and never one that shows a patient.</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Close</Button><Button type="submit" className={primary} disabled={save.isPending}>Save</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
