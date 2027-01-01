import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

/** Shows page one of a PDF as a picture, so it looks the same on phones and computers. */
export default function LetterPreview({ pdf, busy }: { pdf: string | null; busy: boolean }) {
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
          const page = await (await task.promise).getPage(1);
          const width = Math.min(1600, (holder.current?.clientWidth || 600) * Math.max(2, window.devicePixelRatio || 1));
          const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
          // Drawn off screen and swapped in, so the page doesn't flicker while typing.
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          canvas.className = "block w-full";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", "Preview of the membership letter");
          await page.render({ canvas, viewport }).promise;
          if (live) {
            holder.current?.replaceChildren(canvas);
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
  }, [pdf]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#D9E4E1] bg-white shadow-sm">
      <div ref={holder} className="aspect-[595/842] w-full" />
      {busy && (
        <span className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#1B355E] shadow">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Updating
        </span>
      )}
      {failed && (
        <p className="absolute inset-x-4 top-1/3 rounded-lg bg-white p-4 text-center text-sm text-[#5D7086] shadow">
          The preview can&apos;t be shown in this browser. Use &quot;Download sample&quot; to see the letter.
        </p>
      )}
    </div>
  );
}
