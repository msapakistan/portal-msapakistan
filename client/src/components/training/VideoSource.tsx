import { useEffect, useRef, useState } from "react";
import { Loader2, Upload, Youtube } from "lucide-react";
import { toast } from "sonner";
import { MAX_VIDEO_BYTES, showSeconds, VIDEO_PART_BYTES, type LessonOf, type VideoSource as Source } from "@shared/training";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { VideoPlayer } from "./VideoPlayer";

const megabytes = (n: number) => `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;

/** Sends a file in parts, and goes on where it stopped when one is lost. */
async function sendParts(id: string, file: File, signal: AbortSignal, onSent: (bytes: number) => void): Promise<void> {
  let from = 0, failed = 0;
  while (from < file.size) {
    signal.throwIfAborted();
    try {
      const res = await fetch(`/api/training-video/${id}?from=${from}`, { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body: file.slice(from, from + VIDEO_PART_BYTES), signal });
      if (res.ok || res.status === 409) {
        const { size } = (await res.json()) as { size: number | null };
        if (res.ok) failed = 0;
        else if (++failed > 8) throw new Error("The upload was interrupted. Please try again.");
        if (size === null) await new Promise((r) => setTimeout(r, 1_500));
        else from = size;
        onSent(from);
        continue;
      }
      if (res.status < 500) throw Object.assign(new Error((await res.text()).slice(0, 200) || "The upload was refused."), { final: true });
      throw new Error("The server could not save this part.");
    } catch (e) {
      if (signal.aborted || (e as { final?: boolean }).final || ++failed > 8) throw e;
      await new Promise((r) => setTimeout(r, Math.min(15_000, 1_000 * 2 ** failed)));
    }
  }
}

/** Chooses a lesson's video: a file kept by the portal, or a YouTube video. */
export function VideoSource({ lesson, onChange }: { lesson: LessonOf<"video">; onChange: (patch: { source?: Source | null; seconds?: number }) => void }) {
  const [changing, setChanging] = useState(false), [link, setLink] = useState("");
  const [sent, setSent] = useState<{ name: string; done: number; size: number } | null>(null);
  const stop = useRef<AbortController | null>(null), picker = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const onError = (e: { message: string }) => void toast.error(e.message);
  const start = trpc.admin.training.startVideo.useMutation(), finish = trpc.admin.training.finishVideo.useMutation();
  const check = trpc.admin.training.checkYoutube.useMutation({ onSuccess: (v) => { change.current({ source: { type: "youtube", id: v.id }, seconds: 0 }); setLink(""); setChanging(false); }, onError });
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!sent) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [Boolean(sent)]);

  const upload = async (file: File) => {
    if (!/\.(mp4|m4v|webm|mov)$/i.test(file.name)) return void toast.error("Choose an MP4 or WebM video.");
    if (file.size > MAX_VIDEO_BYTES) return void toast.error("This video is larger than 2 GB. Export it at 720p and try again.");
    const control = (stop.current = new AbortController());
    setSent({ name: file.name, done: 0, size: file.size });
    try {
      const { id } = await start.mutateAsync({ size: file.size });
      await sendParts(id, file, control.signal, (done) => setSent({ name: file.name, done, size: file.size }));
      await finish.mutateAsync({ id, size: file.size });
      change.current({ source: { type: "file", id, name: file.name.slice(0, 200), size: file.size }, seconds: 0 });
      setChanging(false);
    } catch (e) {
      if (!control.signal.aborted) onError(e as Error);
    }
    if (!control.signal.aborted) setSent(null);
  };
  const cancel = () => { stop.current?.abort(); setSent(null); };
  const s = lesson.source;
  const length = (seconds: number) => { const n = Math.round(seconds); if (n > 0 && n !== lesson.seconds) change.current({ seconds: n }); };

  if (sent) return (
    <div className="space-y-2 rounded-lg border border-[#D9E4E1] p-4 text-sm" role="status">
      <p className="break-words font-semibold text-[#1B355E]">Uploading {sent.name}</p>
      <div className="h-2 overflow-hidden rounded-full bg-[#DDE9E5]"><div className="h-full bg-[#138A73] transition-[width]" style={{ width: `${(sent.done / sent.size) * 100}%` }} /></div>
      <div className="flex items-center justify-between gap-3 text-[#5D7086]"><span>{megabytes(sent.done)} of {megabytes(sent.size)}. Keep this lesson open until it is done.</span><Button type="button" size="sm" variant="ghost" onClick={cancel}>Cancel</Button></div>
    </div>
  );
  if (s && !changing) return (
    <div className="space-y-2">
      <div className="max-w-2xl"><VideoPlayer key={s.id} load source={s.type === "file" ? { type: "file", url: `/api/training-video/${s.id}` } : s} title={lesson.title || "Video"} seconds={lesson.seconds} onLength={length} /></div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#5D7086]">
        <span className="break-all">{s.type === "file" ? `${s.name}, ${megabytes(s.size)}` : `YouTube video ${s.id}`}{lesson.seconds ? `, ${showSeconds(lesson.seconds)}` : ""}</span>
        {!lesson.seconds && <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Reading its length. Press play if this takes long.</span>}
        <Button type="button" size="sm" variant="outline" onClick={() => setChanging(true)}>Change video</Button>
      </div>
      {s.type === "youtube" && <p className="max-w-2xl rounded-lg bg-[#FFF4E5] p-3 text-sm text-[#2B3F57]">While it plays, YouTube shows the video's title for a moment and its logo in the corner, and may show an advert. YouTube doesn't let a website remove these. Upload the file instead to have none of them.</p>}
    </div>
  );
  return (
    <div className="grid max-w-3xl gap-4 md:grid-cols-2">
      <div className="space-y-2 rounded-lg border border-[#138A73] bg-[#F3FAF7] p-4">
        <p className="flex items-center gap-2 font-semibold text-[#1B355E]"><Upload className="h-4 w-4" aria-hidden /> Upload the video</p>
        <p className="text-sm text-[#2B3F57]">Plays only in the portal: no adverts and no link to YouTube. MP4 or WebM, up to 2 GB.</p>
        <input ref={picker} type="file" accept="video/mp4,video/webm,.mp4,.m4v,.webm,.mov" className="sr-only" aria-label="Video file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        <Button type="button" className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => picker.current?.click()}>Choose a file</Button>
      </div>
      <div className="space-y-2 rounded-lg border border-[#D9E4E1] p-4">
        <p className="flex items-center gap-2 font-semibold text-[#1B355E]"><Youtube className="h-4 w-4" aria-hidden /> Use a YouTube video</p>
        <p className="text-sm text-[#2B3F57]">It must be Unlisted or Public. Private videos can't play outside YouTube.</p>
        <Label htmlFor="yt-link" className="sr-only">YouTube link</Label>
        <div className="flex gap-2"><Input id="yt-link" placeholder="https://youtu.be/…" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (link.trim()) check.mutate({ link }); } }} /><Button type="button" variant="outline" disabled={!link.trim() || check.isPending} onClick={() => check.mutate({ link })}>{check.isPending ? "Checking…" : "Use"}</Button></div>
      </div>
      {s && <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setChanging(false)}>Keep the present video</Button>}
    </div>
  );
}
