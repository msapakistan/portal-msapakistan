import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";

// The card's photo frame is 62 x 78 units; both sizes below keep that shape.
const VIEW_W = 248;
const VIEW_H = 312;
const OUT_W = 372;
const OUT_H = 468;
const MAX_ZOOM = 4;

type View = { zoom: number; x: number; y: number; turn: number };
const START: View = { zoom: 1, x: 0, y: 0, turn: 0 };

/**
 * Crop a photo to the card's frame: drag to move, zoom, tilt, or turn it.
 * `source` opens the dialog; the result is a small JPEG data URL.
 */
export default function PhotoCropper({
  source,
  saving,
  onSave,
  onClose,
}: {
  source: File | string | null;
  saving?: boolean;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>(START);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; from: View } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    setImg(null);
    setView(START);
    if (!source) return;
    let live = true;
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    const el = new Image();
    if (/^https?:/.test(url)) el.crossOrigin = "anonymous";
    el.onload = () => live && setImg(el);
    el.onerror = () => {
      if (!live) return;
      toast.error("That file isn't an image we can read. Please use a JPEG or PNG.");
      closeRef.current();
    };
    el.src = url;
    return () => {
      live = false;
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  }, [source]);

  /** Scale at which the turned photo just covers the frame. */
  const cover = (v: View) => {
    if (!img) return 1;
    const a = (v.turn * Math.PI) / 180;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return Math.max((VIEW_W * c + VIEW_H * s) / img.naturalWidth, (VIEW_W * s + VIEW_H * c) / img.naturalHeight);
  };

  /** Keep the frame filled: the photo's edge can't be dragged into view. */
  const settle = (v: View): View => {
    if (!img) return v;
    const a = (v.turn * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const k = cover(v) * v.zoom;
    const roomX = Math.max(0, (img.naturalWidth * k - (VIEW_W * Math.abs(c) + VIEW_H * Math.abs(s))) / 2);
    const roomY = Math.max(0, (img.naturalHeight * k - (VIEW_W * Math.abs(s) + VIEW_H * Math.abs(c))) / 2);
    // Limits apply along the photo's own axes.
    const px = Math.min(roomX, Math.max(-roomX, v.x * c + v.y * s));
    const py = Math.min(roomY, Math.max(-roomY, -v.x * s + v.y * c));
    return { ...v, x: px * c - py * s, y: px * s + py * c };
  };
  const change = (part: Partial<View>) => setView((v) => settle({ ...v, ...part }));

  const draw = (target: HTMLCanvasElement, v: View) => {
    if (!img) return;
    const ctx = target.getContext("2d")!;
    const k = target.width / VIEW_W;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.imageSmoothingQuality = "high";
    ctx.translate(target.width / 2 + v.x * k, target.height / 2 + v.y * k);
    ctx.rotate((v.turn * Math.PI) / 180);
    const size = cover(v) * v.zoom * k;
    ctx.scale(size, size);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  };

  useEffect(() => {
    if (canvas && img) draw(canvas, view);
    // `draw` only reads img and view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, img, view]);

  // React's wheel listener can't stop the page from scrolling.
  useEffect(() => {
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => settle({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(1, v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))) }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, img]);

  const save = () => {
    const out = document.createElement("canvas");
    out.width = OUT_W;
    out.height = OUT_H;
    draw(out, view);
    try {
      let quality = 0.9;
      let dataUrl = out.toDataURL("image/jpeg", quality);
      while (dataUrl.length > 280_000 && quality > 0.4) dataUrl = out.toDataURL("image/jpeg", (quality -= 0.1));
      onSave(dataUrl);
    } catch {
      toast.error("This photo can't be edited here. Please upload the original file again.");
    }
  };

  const tilt = ((((view.turn + 45) % 90) + 90) % 90) - 45;

  return (
    <Dialog open={source !== null} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[#1B355E]">Crop photo</DialogTitle>
          <DialogDescription>Drag the photo so the face sits inside the oval. Scroll or use the slider to zoom.</DialogDescription>
        </DialogHeader>
        <div className="relative mx-auto overflow-hidden rounded-[28px] border-2 border-[#D4AF37] bg-[#E3E8F0]" style={{ width: VIEW_W + 4, height: VIEW_H + 4 }}>
          <canvas
            ref={setCanvas}
            width={VIEW_W * 2}
            height={VIEW_H * 2}
            style={{ width: VIEW_W, height: VIEW_H }}
            className="block cursor-move touch-none focus-visible:outline-2 focus-visible:outline-[#138A73]"
            tabIndex={0}
            role="img"
            aria-label="Photo preview. Use the arrow keys to move the photo."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, from: view };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) setView(settle({ ...d.from, x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y }));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
              if (!step) return;
              e.preventDefault();
              change({ x: view.x + step[0], y: view.y + step[1] });
            }}
          />
          <svg className="pointer-events-none absolute inset-0" width={VIEW_W} height={VIEW_H} aria-hidden>
            <ellipse cx={VIEW_W / 2} cy={VIEW_H * 0.43} rx={VIEW_W * 0.29} ry={VIEW_H * 0.31} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="6 5" opacity={0.9} />
          </svg>
        </div>
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[#1B355E]">
            Zoom
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={(e) => change({ zoom: Number(e.target.value) })} className="mt-1 w-full accent-[#138A73]" />
          </label>
          <label className="block text-xs font-semibold text-[#1B355E]">
            Straighten ({Math.round(tilt)}°)
            <input type="range" min={-20} max={20} step={0.5} value={tilt} onChange={(e) => change({ turn: view.turn - tilt + Number(e.target.value) })} className="mt-1 w-full accent-[#138A73]" />
          </label>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => change({ turn: (view.turn + 90) % 360 })}>
              <RotateCw className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Turn 90°
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setView(START)}>Reset</Button>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={save} disabled={!img || saving} className="bg-[#138A73] text-white hover:bg-[#106E5B]">
            {saving ? "Saving…" : "Save photo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
