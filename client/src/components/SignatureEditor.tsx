import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ImagePlus, Loader2, PenLine } from "lucide-react";
import { toast } from "sonner";
import CardSignaturePad from "./CardSignaturePad";
import { prepareSignature } from "@/lib/signatureBackground";

type Props = {
  onSave: (dataUrl: string) => void;
  onCancel?: () => void;
  saving?: boolean;
  submitLabel?: string;
  /** Start from an existing signature picture instead of a new one. */
  initial?: string;
};

const DEFAULT_STRENGTH = 35;

/**
 * Draw or upload a signature. Either way the paper is removed, the writing is
 * levelled and the empty space trimmed; the preview shows it on the card's
 * line, where it can be adjusted before it is sent.
 */
export default function SignatureEditor({ onSave, onCancel, saving, submitLabel = "Submit for approval", initial }: Props) {
  const [mode, setMode] = useState<"draw" | "upload">(initial ? "upload" : "draw");
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<File | string | null>(initial ?? null);
  const [strength, setStrength] = useState(DEFAULT_STRENGTH);
  const [tilt, setTilt] = useState<number | "auto">("auto");
  const [result, setResult] = useState<{ dataUrl: string; tilt: number } | null>(null);
  const [working, setWorking] = useState(false);

  const start = useCallback((next: File | string | null) => {
    setSource(next);
    setResult(null);
    setStrength(DEFAULT_STRENGTH);
    setTilt("auto");
  }, []);

  useEffect(() => {
    if (!source) return;
    let live = true;
    setWorking(true);
    // Sliders fire quickly; only the last position is worth computing.
    const timer = setTimeout(async () => {
      try {
        const next = await prepareSignature(source, { strength, tilt });
        if (live) setResult(next);
      } catch (error) {
        if (live) {
          setResult(null);
          toast.error(error instanceof Error ? error.message : "Could not read that image.");
        }
      } finally {
        if (live) setWorking(false);
      }
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source, strength, tilt]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      toast.error("Please choose a PNG, JPEG or WebP image.");
      return;
    }
    start(file);
  };

  const tab = (value: "draw" | "upload", label: string, Icon: typeof PenLine) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => {
        setMode(value);
        start(null);
      }}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
        mode === value ? "bg-white text-[#1B355E] shadow-sm" : "text-[#66788D] hover:text-[#1B355E]"
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex rounded-lg border border-[#D9E4E1] bg-[#F6F9F8] p-1">
        {tab("draw", "Draw", PenLine)}
        {tab("upload", "Upload image", ImagePlus)}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = ""; // allow choosing the same file again
        }}
      />

      {source === null && mode === "draw" && <CardSignaturePad onDone={start} onCancel={onCancel} />}

      {source === null && mode === "upload" && (
        <>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#B9CBC6] bg-white text-center transition-colors hover:border-[#138A73] hover:bg-[#F6FBF9]"
          >
            <ImagePlus className="h-6 w-6 text-[#138A73]" aria-hidden />
            <span className="text-xs font-semibold text-[#1B355E]">Choose a signature image</span>
            <span className="max-w-[260px] text-xs leading-4 text-[#66788D]">
              A photo of your signature on plain paper works. The paper is removed and the signature is straightened for you.
            </span>
          </button>
          {onCancel && <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>}
        </>
      )}

      {source !== null && (
        <>
          <div className="relative rounded-xl border border-[#D9E4E1] bg-white px-6 pb-3 pt-4">
            <div className="flex h-24 items-end justify-center">
              {result && <img src={result.dataUrl} alt="Your signature as it will appear" className={`max-h-24 max-w-full object-contain ${working ? "opacity-40" : ""}`} />}
            </div>
            <div className="border-t border-[#1B355E]" />
            <p className="mt-1 text-xs text-[#66788D]">Preview on the card&apos;s line</p>
            {working && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-[#138A73]" aria-label="Working" />}
          </div>
          <label className="block text-xs font-semibold text-[#1B355E]">
            Straighten ({Math.round(result?.tilt ?? 0)}°)
            <input type="range" min={-45} max={45} value={tilt === "auto" ? (result?.tilt ?? 0) : tilt} onChange={(e) => setTilt(Number(e.target.value))} className="mt-1 w-full accent-[#138A73]" />
          </label>
          <label className="block text-xs font-semibold text-[#1B355E]">
            Background removal
            <input type="range" min={0} max={100} value={strength} onChange={(e) => setStrength(Number(e.target.value))} className="mt-1 w-full accent-[#138A73]" />
            <span className="font-normal text-[#66788D]">Raise it to clear shadows, lower it if the ink looks faint.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => (mode === "draw" ? start(null) : fileRef.current?.click())} className="h-9 grow border-[#B9CBC6] text-[#1B355E]">
              {mode === "draw" ? "Draw again" : "Choose another"}
            </Button>
            <Button type="button" size="sm" disabled={!result || working || saving} onClick={() => result && onSave(result.dataUrl)} className="msap-primary-action h-9 shrink-0 grow text-white disabled:opacity-60">
              {saving ? "Saving…" : submitLabel}
            </Button>
            {onCancel && <Button type="button" size="sm" variant="ghost" onClick={onCancel} className="h-9 text-[#66788D]">Cancel</Button>}
          </div>
        </>
      )}
    </div>
  );
}
