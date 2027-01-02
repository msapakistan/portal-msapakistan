import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Loader2, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { mergeRanges, secondsIn, showSeconds, type Ranges } from "@shared/training";

export type PlayerSource = { type: "file"; url: string } | { type: "youtube"; id: string };
/** What both kinds of video can do, so one set of controls serves them. */
type Media = { play: () => void; pause: () => void; seek: (s: number) => void; rate: (r: number) => void; sound: (volume: number, muted: boolean) => void; time: () => number; length: () => number };
type Events = { ready: (m: Media) => void; playing: (on: boolean) => void; waiting: (on: boolean) => void; ended: () => void; failed: (message: string) => void };

type YT = { Player: new (el: HTMLElement, o: Record<string, unknown>) => YTPlayer };
type YTPlayer = { playVideo(): void; pauseVideo(): void; seekTo(s: number, ahead: boolean): void; setPlaybackRate(r: number): void; setVolume(v: number): void; mute(): void; unMute(): void; getCurrentTime(): number; getDuration(): number; destroy(): void };
let api: Promise<YT> | null = null;
/** Loads YouTube's own player script once, and only when a video needs it. */
function youtubeApi(): Promise<YT> {
  return (api ??= new Promise<YT>((resolve, reject) => {
    const w = window as unknown as { YT?: YT; onYouTubeIframeAPIReady?: () => void };
    if (w.YT?.Player) return resolve(w.YT);
    w.onYouTubeIframeAPIReady = () => resolve(w.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { api = null; script.remove(); reject(new Error("YouTube could not be reached. Check your connection.")); };
    document.head.append(script);
  }));
}
const YOUTUBE_ERRORS: Record<number, string> = {
  100: "This video is private or was removed on YouTube.", 101: "YouTube doesn't let this video play here. It may be private, or embedding is turned off.", 150: "YouTube doesn't let this video play here. It may be private, or embedding is turned off.",
};

function YoutubeVideo({ id, start, auto, title, on }: { id: string; start: number; auto: boolean; title: string; on: Events }) {
  const box = useRef<HTMLDivElement>(null), events = useRef(on);
  events.current = on;
  useEffect(() => {
    let player: YTPlayer | null = null, left = false;
    const holder = document.createElement("div");
    box.current!.append(holder);
    youtubeApi().then((yt) => {
      if (left) return;
      player = new yt.Player(holder, {
        host: "https://www.youtube-nocookie.com", videoId: id, width: "100%", height: "100%",
        // Only settings YouTube documents: its own buttons are off, ours are under the video.
        playerVars: { autoplay: auto ? 1 : 0, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, start: Math.floor(start), origin: window.location.origin },
        events: {
          onReady: () => {
            const p = player!;
            box.current?.querySelector("iframe")?.setAttribute("title", title);
            events.current.ready({
              play: () => p.playVideo(), pause: () => p.pauseVideo(), seek: (s) => p.seekTo(s, true), rate: (r) => p.setPlaybackRate(r), time: () => p.getCurrentTime() || 0, length: () => p.getDuration() || 0,
              sound: (v, muted) => { p.setVolume(v * 100); if (muted) p.mute(); else p.unMute(); },
            });
          },
          onStateChange: (e: { data: number }) => {
            events.current.waiting(e.data === 3);
            if (e.data === 1) events.current.playing(true);
            if (e.data === 2) events.current.playing(false);
            if (e.data === 0) events.current.ended();
          },
          onError: (e: { data: number }) => events.current.failed(YOUTUBE_ERRORS[e.data] ?? "YouTube could not play this video."),
        },
      });
    }, (e: Error) => !left && events.current.failed(e.message));
    const element = box.current!;
    return () => { left = true; player?.destroy(); element.replaceChildren(); };
    // The player keeps its place by itself; only another video starts it again.
  }, [id]);
  return <div ref={box} className="h-full w-full [&>iframe]:h-full [&>iframe]:w-full" />;
}

function FileVideo({ url, start, auto, title, on }: { url: string; start: number; auto: boolean; title: string; on: Events }) {
  const el = useRef<HTMLVideoElement>(null);
  return (
    <video
      ref={el} src={url} title={title} playsInline autoPlay={auto} preload="metadata" disablePictureInPicture controlsList="nodownload" className="h-full w-full cursor-pointer bg-black object-contain"
      onContextMenu={(e) => e.preventDefault()} onClick={(e) => (e.currentTarget.paused ? void e.currentTarget.play() : e.currentTarget.pause())}
      onLoadedMetadata={() => {
        const v = el.current!;
        if (start) v.currentTime = start;
        on.ready({
          play: () => void v.play().catch(() => undefined), pause: () => v.pause(), seek: (s) => { v.currentTime = s; }, rate: (r) => { v.playbackRate = r; },
          sound: (volume, muted) => { v.volume = volume; v.muted = muted; }, time: () => v.currentTime, length: () => (Number.isFinite(v.duration) ? v.duration : 0),
        });
      }}
      onPlay={() => on.playing(true)} onPause={() => on.playing(false)} onWaiting={() => on.waiting(true)} onPlaying={() => on.waiting(false)} onEnded={() => on.ended()}
      onError={() => on.failed("This video could not be played. Reload the page, or try another browser.")}
    />
  );
}

const button = "grid h-10 w-9 sm:w-10 shrink-0 place-items-center rounded-md text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7FE0CB] disabled:opacity-40";
/** YouTube's title, suggestions and logo fade about three seconds after a video starts. */
const COVER_AFTER_START = 3_500;
/** If nothing plays by then, the learner has to see YouTube's player: an ad, or a browser that wants a press. */
const COVER_AT_MOST = 12_000;
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * A course video with the portal's own controls, under the picture.
 * YouTube's own title, suggestions and buttons show while its player waits, so
 * its player is on the page only while it plays. Before, between and after, the
 * portal's own screen stands there instead. That screen also covers the start,
 * and the mouse doesn't reach the player while it plays, as both bring them up.
 * To show YouTube's player as it is, set `covered` and `mouseOff` to false.
 * `onPlayed` gets the parts played since its last call, every few seconds.
 */
export function VideoPlayer({ source, title, start = 0, seconds = 0, load = false, onPlayed, onLength }: {
  source: PlayerSource; title: string; start?: number; seconds?: number; /** Finds out the length at once, without playing. */ load?: boolean;
  onPlayed?: (parts: Ranges, position: number) => void; onLength?: (seconds: number) => void;
}) {
  const [stage, setStage] = useState<"idle" | "on" | "ended">(load && !(seconds && source.type === "youtube") ? "on" : "idle");
  const [from, setFrom] = useState(start), [auto, setAuto] = useState(!load);
  const [media, setMedia] = useState<Media | null>(null);
  const [playing, setPlaying] = useState(false), [waiting, setWaiting] = useState(false), [error, setError] = useState("");
  const [now, setNow] = useState(start), [length, setLength] = useState(seconds);
  const [speed, setSpeed] = useState(1), [volume, setVolume] = useState(1), [muted, setMuted] = useState(false), [full, setFull] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const part = useRef<[number, number] | null>(null), parts = useRef<Ranges>([]), report = useRef(onPlayed);
  report.current = onPlayed;
  const live = useRef({ media, speed });
  live.current = { media, speed };

  const [clear, setClear] = useState(false), [stuck, setStuck] = useState(false);
  const uncover = useRef<ReturnType<typeof setTimeout>>(undefined), moved = useRef({ at: 0, time: -1 });
  useEffect(() => {
    if (stage !== "on") return;
    setClear(false); setStuck(false);
    moved.current = { at: Date.now(), time: -1 };
    uncover.current = setTimeout(() => setClear(true), COVER_AT_MOST);
    return () => clearTimeout(uncover.current);
  }, [stage]);

  /** Adds what played since the last look. A jump starts a new part. */
  const look = useCallback(() => {
    const m = live.current.media;
    if (!m) return;
    let t: number;
    // YouTube's player can be gone a moment before the page knows.
    try { t = m.time(); } catch { return; }
    const p = part.current;
    // The time stands still during an ad. Then the mouse must work, to skip it.
    if (t !== moved.current.time) moved.current = { at: Date.now(), time: t };
    setStuck(Date.now() - moved.current.at > 2_500);
    setNow(t);
    if (p && t >= p[1] && t - p[1] <= live.current.speed * 1.2 + 0.8) p[1] = t;
    else { if (p && p[1] > p[0]) parts.current.push(p); part.current = [t, t]; }
  }, []);
  const send = useCallback(() => {
    const p = part.current, t = p?.[1] ?? 0;
    const played = mergeRanges(parts.current, p && p[1] > p[0] ? [p] : [], Infinity);
    parts.current = [];
    part.current = p ? [t, t] : null;
    if (secondsIn(played) > 0) report.current?.(played, t);
  }, []);

  useEffect(() => {
    if (!playing) return;
    look();
    const clock = setInterval(look, 500), post = setInterval(send, 15_000);
    return () => { clearInterval(clock); clearInterval(post); look(); send(); };
  }, [playing, look, send]);
  useEffect(() => {
    const leave = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", leave);
    const changed = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", changed);
    return () => { document.removeEventListener("visibilitychange", leave); document.removeEventListener("fullscreenchange", changed); };
  }, [send]);

  const tube = source.type === "youtube", away = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(away.current), []);
  /** Takes YouTube's player off the page and keeps the place. */
  const park = () => { clearTimeout(away.current); look(); setPlaying(false); setWaiting(false); setMedia(null); setStage("idle"); };

  const on: Events = {
    ready: (m) => {
      setMedia(m);
      m.rate(speed);
      m.sound(volume, muted);
      if (m.length()) { setLength(m.length()); onLength?.(m.length()); if (tube && !auto) park(); }
    },
    playing: (yes) => { if (yes && media && !length) { setLength(media.length()); onLength?.(media.length()); }
      clearTimeout(away.current);
      if (yes && tube && !clear) { clearTimeout(uncover.current); uncover.current = setTimeout(() => setClear(true), COVER_AFTER_START); }
      // A jump can pause YouTube for a moment; only a real pause takes it away.
      if (!yes && tube) away.current = setTimeout(park, 400);
      setPlaying(yes);
    },
    waiting: (yes) => { if (yes) clearTimeout(away.current); setWaiting(yes); },
    // Taking the player away also takes away the suggestions YouTube shows at the end.
    ended: () => { clearTimeout(away.current); look(); if (part.current && length && length - part.current[1] < 3) part.current[1] = length; setPlaying(false); setMedia(null); setStage("ended"); },
    failed: (message) => { clearTimeout(away.current); setError(message); setPlaying(false); setMedia(null); setStage("idle"); },
  };
  const begin = (at: number) => { part.current = null; setError(""); setFrom(at); setAuto(true); setNow(at); setStage("on");
    // The button that was pressed goes away; the keys should still work.
    shell.current?.focus({ preventScroll: true });
  };
  const toggle = () => { if (stage !== "on") return begin(stage === "ended" ? 0 : now); if (!playing) media?.play(); else if (tube) park(); else media?.pause(); };
  const can = length > 0 && !error && (stage === "on" ? media !== null : stage === "idle");
  const seek = (s: number) => {
    if (!can) return;
    const to = Math.min(Math.max(0, s), Math.max(0, length - 0.5));
    if (!media) return setNow(to);
    look();
    media.seek(to);
    if (part.current && part.current[1] > part.current[0]) parts.current.push(part.current);
    part.current = [to, to];
    setNow(to);
  };
  const sound = (v: number, off: boolean) => { setVolume(v); setMuted(off); media?.sound(v, off); };
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : shell.current?.requestFullscreen?.())?.catch(() => undefined);
  const keys = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target instanceof HTMLButtonElement;
    const act = { " ": onButton ? undefined : toggle, k: toggle, ArrowLeft: () => seek(now - 10), ArrowRight: () => seek(now + 10), m: () => sound(volume, !muted), f: fullscreen }[e.key];
    if (act) { e.preventDefault(); act(); }
  };
  const panel = (icon: ReactNode, label: string, act: () => void, under?: string) => (
    <button type="button" onClick={act} className="group flex h-full w-full flex-col items-center justify-center gap-4 bg-[radial-gradient(circle_at_30%_20%,#2A5A7E,#12263F_70%)] p-6 text-center text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#7FE0CB]">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-[#138A73] transition-transform group-hover:scale-105">{icon}</span>
      <span className="max-w-md break-words text-base font-semibold sm:text-lg">{label}</span>
      {under && <span className="text-sm text-white/75">{under}</span>}
    </button>
  );

  const covered = tube && stage === "on" && !clear, mouseOff = tube && playing && !stuck;

  return (
    <div ref={shell} role="group" aria-label={`Video: ${title}`} tabIndex={-1} onKeyDown={keys} className={`flex flex-col overflow-hidden bg-[#0E1D31] outline-none ${full ? "h-screen w-screen" : "rounded-xl"}`}>
      <div className={`relative w-full ${full ? "min-h-0 flex-1" : "aspect-video"}`}>
        {stage === "on" && (source.type === "file" ? <FileVideo key={`${source.url}|${from}`} url={source.url} start={from} auto={auto} title={title} on={on} /> : (
          <div className={`h-full w-full ${mouseOff ? "cursor-pointer [&_iframe]:pointer-events-none" : ""}`} onClick={mouseOff ? toggle : undefined}>
            <YoutubeVideo key={from} id={source.id} start={from} auto={auto} title={title} on={on} />
          </div>
        ))}
        {covered && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[radial-gradient(circle_at_30%_20%,#2A5A7E,#12263F_70%)] p-6 text-center text-white">
            <Loader2 className="h-10 w-10 animate-spin" aria-hidden />
            <span className="max-w-md break-words text-base font-semibold sm:text-lg">{title}</span>
            <span className="text-sm text-white/75">Starting the video</span>
          </div>
        )}
        {stage === "idle" && (error
          ? <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-white"><p className="max-w-md">{error}</p><button type="button" className="rounded-md border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10" onClick={() => begin(now)}>Try again</button></div>
          : panel(<Play className="ml-1 h-7 w-7 fill-current" aria-hidden />, now > 5 ? `Continue at ${showSeconds(now)}` : title, () => begin(now), length ? showSeconds(length) : undefined))}
        {stage === "ended" && panel(<RotateCcw className="h-7 w-7" aria-hidden />, "Watch again", () => begin(0))}
      </div>
      <div className="flex flex-wrap items-center gap-x-1 px-2 pb-1.5 pt-2 text-white">
        <input
          type="range" aria-label="Position in the video" min={0} max={Math.max(1, Math.floor(length))} step={1} value={Math.min(Math.floor(now), Math.floor(length) || 0)} disabled={!can}
          aria-valuetext={`${showSeconds(now)} of ${showSeconds(length)}`} onChange={(e) => seek(Number(e.target.value))}
          className="order-first mx-1 h-5 w-[calc(100%-0.5rem)] basis-full cursor-pointer accent-[#35C2A5] disabled:cursor-default"
        />
        <button type="button" className={button} onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{stage === "on" && !error && (!media || waiting) ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : playing ? <Pause className="h-5 w-5 fill-current" aria-hidden /> : <Play className="h-5 w-5 fill-current" aria-hidden />}</button>
        <button type="button" className={button} disabled={!can} onClick={() => seek(now - 10)} aria-label="Back 10 seconds"><RotateCcw className="h-5 w-5" aria-hidden /></button>
        <button type="button" className={button} disabled={!can} onClick={() => seek(now + 10)} aria-label="Forward 10 seconds"><RotateCw className="h-5 w-5" aria-hidden /></button>
        <span className="px-0.5 text-xs tabular-nums sm:px-1 sm:text-sm">{showSeconds(now)} <span className="text-white/70">/ {showSeconds(length)}</span></span>
        <span className="flex-1" />
        <button type="button" className={button} onClick={() => sound(volume || 1, !muted)} aria-label={muted ? "Turn sound on" : "Mute"} aria-pressed={muted}>{muted || !volume ? <VolumeX className="h-5 w-5" aria-hidden /> : <Volume2 className="h-5 w-5" aria-hidden />}</button>
        <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => sound(Number(e.target.value), Number(e.target.value) === 0)} className="hidden h-5 w-20 cursor-pointer accent-[#35C2A5] sm:block" />
        <select aria-label="Speed" value={speed} onChange={(e) => { const r = Number(e.target.value); setSpeed(r); media?.rate(r); }} className="h-9 rounded-md border w-[3.25rem] border-white/25 bg-[#0E1D31] px-0.5 text-xs sm:w-auto sm:px-1.5 sm:text-sm text-white">{SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}</select>
        <button type="button" className={button} onClick={fullscreen} aria-label={full ? "Leave full screen" : "Full screen"}>{full ? <Minimize className="h-5 w-5" aria-hidden /> : <Maximize className="h-5 w-5" aria-hidden />}</button>
      </div>
    </div>
  );
}
