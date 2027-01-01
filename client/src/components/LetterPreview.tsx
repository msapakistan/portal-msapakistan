import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

/** Shows a PDF as pictures (page one, or every page), so it looks the same on phones and computers. */
export default function LetterPreview({ pdf, busy, label = "membership letter", landscape = false, allPages = false }: { pdf: string | null; busy: boolean; label?: string; landscape?: boolean; allPages?: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pdf) return;
    let live = true;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        const task = pdfjs.getDocument({ data: Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0)) });
        try {
          const file = await task.promise;
          const pages: HTMLCanvasElement[] = [];
          for (let n = 1; n <= (allPages ? Math.min(file.numPages, 12) : 1); n++) {
            const page = await file.getPage(n);
            const width = Math.min(1600, (holder.current?.clientWidth || 600) * Math.max(2, window.devicePixelRatio || 1));
            const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
            // Drawn off screen and swapped in, so the page doesn't flicker while typing.
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            canvas.className = n > 1 ? "block w-full border-t-8 border-[#EEF3F2]" : "block w-full";
            canvas.setAttribute("role", "img");
            canvas.setAttribute("aria-label", `Preview of the ${label}${n > 1 ? `, page ${n}` : ""}`);
            await page.render({ canvas, viewport }).promise;
            pages.push(canvas);
          }
          if (live) {
            holder.current?.replaceChildren(...pages);
            setFailed(false);
          }
        } finally {
          void task.destroy();
        }
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [pdf, label, allPages]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#D9E4E1] bg-white shadow-sm">
      <div ref={holder} className={`w-full ${landscape ? "aspect-[842/595]" : allPages ? "min-h-[24rem]" : "aspect-[595/842]"}`} />
      {busy && (
        <span className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#1B355E] shadow">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Updating
        </span>
      )}
      {failed && (
        <p className="absolute inset-x-4 top-1/3 rounded-lg bg-white p-4 text-center text-sm text-[#5D7086] shadow">
          The preview can&apos;t be shown in this browser. Download it to see it.
        </p>
      )}
    </div>
  );
}
