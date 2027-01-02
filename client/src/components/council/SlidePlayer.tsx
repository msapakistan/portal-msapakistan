import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, List, Maximize, Play, X } from "lucide-react";
import { SCENE_H, SCENE_W, type Scene, type SceneForm, type SceneItem, type SceneShow, type SceneWords } from "@shared/slideScene";
import { Button } from "@/components/ui/button";

const LENGTH = { fade: 500, wipe: 600, rise: 700, zoom: 500 } as const;
const URDU = /[\u0600-\u06ff]/;
const rgba = (hex: string, clear = 0) => `rgba(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${1 - clear / 100})`;
function corners(form: SceneForm | undefined, w: number, h: number): string | undefined {
  const s = Math.min(w, h), leaf = Math.min(s / 2, 28);
  return { rect: undefined, round: `${s * 0.09}px`, leaf: `${leaf}px 0`, ellipse: "50%", pill: `${s / 2}px`, arch: `${s / 2}px ${s / 2}px 0 0`, slant: `${s / 2}px 0` }[form ?? "rect"];
}

function Runs({ text, dark }: { text: string; dark: boolean }): ReactNode {
  return text.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\])/).filter(Boolean).map((part, i) => {
    if (part.startsWith("[")) return <mark key={i} style={{ background: "#FFF2CC", color: dark ? "#1B2A3F" : undefined, WebkitTextFillColor: dark ? "#1B2A3F" : "#10294F" }}>{part}</mark>;
    const strong = part.startsWith("**") && part.length > 4, t = strong ? part.slice(2, -2) : part, inside = /^[\w.-]+@[\w.-]+$/.test(t) ? `mailto:${t}` : /^(https?:\/\/)?[a-z0-9.-]+\.(org|com|pk)(\/\S*)?$/i.test(t) ? (t.startsWith("http") ? t : `https://${t}`) : null;
    const words = inside ? <a href={inside} target="_blank" rel="noreferrer" className="underline underline-offset-4" onClick={(e) => e.stopPropagation()}>{t}</a> : t;
    return strong ? <strong key={i} style={{ fontWeight: 800 }}>{words}</strong> : <span key={i}>{words}</span>;
  });
}
function Para({ p, dark }: { p: SceneWords; dark: boolean }) {
  const urdu = /^[\s*]*[\u0600-\u06ff]/.test(p.text);
  const style: CSSProperties = {
    fontSize: (p.size * 4) / 3, lineHeight: (p.line ?? 1) * 1.22, marginBottom: ((p.after ?? 4) * 4) / 3, color: `#${p.colour ?? "10294F"}`, fontWeight: p.font === "head" ? 900 : p.font === "tall" ? 400 : p.bold ? 700 : 400, fontStyle: p.italic ? "italic" : undefined,
    fontFamily: URDU.test(p.text) ? `"Urdu Typesetting", "Noto Nastaliq Urdu", "Montserrat", serif` : p.font === "tall" ? `"Bebas Neue", "Montserrat", sans-serif` : `"Montserrat", sans-serif`, textTransform: p.caps ? "uppercase" : undefined, letterSpacing: p.wide ? (p.wide * 4) / 3 : undefined,
    textAlign: p.align === "ctr" ? "center" : p.align === "r" || urdu ? "right" : "left",
  };
  return p.text.split("\n").map((l, i) => (
    <p key={i} dir={urdu ? "rtl" : undefined} style={{ ...style, ...(p.bullet ? { paddingLeft: 22, position: "relative" } : {}) }}>
      {p.bullet && <span aria-hidden style={{ position: "absolute", left: 2 }}>•</span>}
      {p.grad ? <span style={{ backgroundImage: `linear-gradient(90deg, #${p.grad[0]}, #${p.grad[1]})`, backgroundClip: "text", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", padding: "0 .08em" }}><Runs text={l} dark={dark} /></span> : <Runs text={l} dark={dark} />}
    </p>));
}
function Item({ i, scene, pictures, moving, go }: { i: SceneItem; scene: Scene; pictures: Record<string, string>; moving: boolean; go: (n: number) => void }) {
  const [x, y, w, h] = i.box, style: CSSProperties = { position: "absolute", left: x, top: y, width: w, height: h, borderRadius: corners(i.form, w, h), ...(moving && i.effect ? { animation: `slide-${i.effect} ${LENGTH[i.effect]}ms ease-out ${i.at ?? 0}ms both` } : {}) };
  if (i.kind === "picture") {
    const soft = i.soft && ["right", "bottom"].map((d) => `linear-gradient(to ${d}, transparent, #000 ${i.soft}px, #000 calc(100% - ${i.soft}px), transparent)`).join(", ");
    return <img src={pictures[i.file]} alt={i.name} draggable={false} style={{ ...style, maxWidth: "none", objectFit: i.cover ? "cover" : "fill", opacity: 1 - (i.clear ?? 0) / 100, ...(soft ? { maskImage: soft, WebkitMaskImage: soft, maskComposite: "intersect" } : {}) }} />;
  }
  const [ix, iy] = i.inset ?? [0, 0], words = i.words.map((p, n) => <Para key={n} p={p} dark={scene.dark} />);
  Object.assign(style, { background: i.grad ? `linear-gradient(110deg, #${i.grad[0]}, #${i.grad[1]})` : i.fill ? rgba(i.fill, i.clear) : undefined, border: i.edge ? `1.67px solid #${i.edge}` : undefined, padding: `${iy}px ${ix}px`, display: "flex", flexDirection: "column", justifyContent: i.anchor === "ctr" ? "center" : i.anchor === "b" ? "flex-end" : "flex-start" } satisfies CSSProperties);
  return i.goTo ? <button type="button" style={style} onClick={(e) => { e.stopPropagation(); go(i.goTo! - 1); }}>{words}</button> : <div style={style}>{words}</div>;
}

/** One slide, made as large as the space allows. */
function Stage({ scene, pictures, moving, go, full }: { scene: Scene; pictures: Record<string, string>; moving: boolean; go: (n: number) => void; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), [k, setK] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!, fit = () => setK(Math.min(el.clientWidth / SCENE_W, full ? el.clientHeight / SCENE_H : Infinity));
    fit(); const watch = new ResizeObserver(fit); watch.observe(el); return () => watch.disconnect();
  }, [full]);
  return (
    <div ref={ref} className={`relative w-full overflow-hidden ${full ? "h-full" : "aspect-video"}`}>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: SCENE_W, height: SCENE_H, transform: `translate(-50%, -50%) scale(${k})`, backgroundImage: `url(${pictures[scene.back]})`, backgroundSize: "100% 100%", overflow: "hidden" }}>
        {scene.items.map((i, n) => <Item key={n} i={i} scene={scene} pictures={pictures} moving={moving} go={go} />)}
      </div>
    </div>
  );
}

/** Plays slides in the portal: with arrow keys, a click or a swipe, in the page or over the whole screen. */
export function SlidePlayer({ show, at, setAt, children }: { show: SceneShow; at: number; setAt: (n: number) => void; children?: ReactNode }) {
  const last = show.scenes.length - 1, now = Math.min(at, last), scene = show.scenes[now], [full, setFull] = useState(false), [list, setList] = useState(false), touch = useRef<number | null>(null), swiped = useRef(false);
  // A slide comes in with its effects when it opens, not when somebody saves a change to it.
  const [entry, setEntry] = useState({ at: now, scene }), moving = entry.scene === scene;
  if (entry.at !== now) setEntry({ at: now, scene });
  const go = useCallback((n: number) => setAt(Math.max(0, Math.min(last, n))), [last, setAt]);
  const close = useCallback(() => { setFull(false); if (document.fullscreenElement) void document.exitFullscreen(); }, []);
  const present = () => { setFull(true); void document.documentElement.requestFullscreen?.().catch(() => undefined); };
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && (e.target as HTMLElement).closest?.("button, a")) return;
      const to = { ArrowRight: now + 1, ArrowDown: now + 1, PageDown: now + 1, " ": now + 1, Enter: now + 1, ArrowLeft: now - 1, ArrowUp: now - 1, PageUp: now - 1, Backspace: now - 1, Home: 0, End: last }[e.key];
      if (e.key === "Escape") close(); else if (to !== undefined) { e.preventDefault(); go(to); }
    };
    const left = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener("keydown", key); document.addEventListener("fullscreenchange", left);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("fullscreenchange", left); };
  }, [full, now, last, go, close]);
  // The buttons would cover the foot of the slide, so they are only there while the mouse moves or after a touch.
  const [awake, setAwake] = useState(true), asleep = useRef(0);
  const wake = useCallback(() => { setAwake(true); window.clearTimeout(asleep.current); asleep.current = window.setTimeout(() => setAwake(false), 2500); }, []);
  useEffect(() => { if (full) wake(); return () => window.clearTimeout(asleep.current); }, [full, wake]);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => { touch.current = e.touches[0].clientX; swiped.current = false; },
    onTouchEnd: (e: React.TouchEvent) => { const by = touch.current === null ? 0 : e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(by) > 50) { swiped.current = true; go(now + (by < 0 ? 1 : -1)); } },
  };
  const count = <span className="tabular-nums" aria-live="polite">{now + 1} of {last + 1}</span>;
  return (
    <div className="space-y-3">
      <div role="group" aria-roledescription="slide" aria-label={`Slide ${now + 1}: ${scene.title}`} tabIndex={0} className="overflow-hidden rounded-lg border border-[#D9E4E1] outline-none focus-visible:ring-2 focus-visible:ring-[#138A73]" {...swipe}
        onKeyDown={(e) => { if (full || e.target !== e.currentTarget) return; if (e.key === "ArrowRight") go(now + 1); else if (e.key === "ArrowLeft") go(now - 1); }}>
        {!full && <Stage key={now} scene={scene} pictures={show.pictures} moving={moving} go={go} />}
        {full && <div className="aspect-video" />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button className="bg-[#106E5B] text-white hover:bg-[#0C5A4A]" onClick={present}><Play aria-hidden />Present</Button>
        <Button variant="outline" size="icon" aria-label="Slide before" disabled={now === 0} onClick={() => go(now - 1)}><ChevronLeft aria-hidden /></Button>{count}<Button variant="outline" size="icon" aria-label="Next slide" disabled={now === last} onClick={() => go(now + 1)}><ChevronRight aria-hidden /></Button>
        <Button variant="outline" aria-expanded={list} onClick={() => setList(!list)}><List aria-hidden />All slides</Button>
        {children}
      </div>
      {list && <ol className="max-h-72 overflow-y-auto rounded-lg border border-[#D9E4E1] p-1">{show.scenes.map((s, n) => <li key={n}><button type="button" aria-current={n === now} className={`w-full rounded px-2 py-1.5 text-left hover:bg-[#E7F4F0] ${n === now ? "bg-[#E7F4F0] font-semibold" : ""}`} onClick={() => go(n)}>{n + 1}. {s.title}</button></li>)}</ol>}
      {scene.notes && <div className="rounded-lg bg-[#F3F8F6] px-3 py-2"><p className="font-semibold">What the speaker says</p><p className="whitespace-pre-line text-[#5D7086]">{scene.notes}</p></div>}
      {full && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`Slide ${now + 1}: ${scene.title}`} tabIndex={-1} ref={(el) => { if (el && !el.contains(document.activeElement)) el.focus(); }} className={`fixed inset-0 z-[70] bg-black outline-none ${awake ? "" : "cursor-none"}`} onMouseMove={wake} {...swipe} onTouchStart={(e) => { wake(); swipe.onTouchStart(e); }} onClick={() => { if (swiped.current) { swiped.current = false; return; } go(now + 1); }}>
          <Stage key={now} scene={scene} pictures={show.pictures} moving={moving} go={go} full />
          <div className={`absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-sm text-white transition-opacity focus-within:opacity-100 ${awake ? "" : "opacity-0"}`} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="rounded-full p-2 disabled:opacity-40" aria-label="Slide before" disabled={now === 0} onClick={() => go(now - 1)}><ChevronLeft className="h-5 w-5" aria-hidden /></button>{count}<button type="button" className="rounded-full p-2 disabled:opacity-40" aria-label="Next slide" disabled={now === last} onClick={() => go(now + 1)}><ChevronRight className="h-5 w-5" aria-hidden /></button>
            <button type="button" className="hidden rounded-full p-2 sm:block" aria-label="Fill the whole screen" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}><Maximize className="h-5 w-5" aria-hidden /></button>
            <button type="button" className="rounded-full p-2" aria-label="Stop presenting" onClick={close}><X className="h-5 w-5" aria-hidden /></button>
          </div>
        </div>, document.body)}
    </div>
  );
}
