/** Browser helpers for reading, shrinking and downloading files. */

export function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

/** Scales a picture down to what a printed A4 page needs. */
export async function shrinkImage(file: File, maxSide: number, type: "image/png" | "image/jpeg"): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Could not read that picture. Please use PNG, JPEG or WebP."));
      img.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't edit pictures.");
    if (type === "image/jpeg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(type, 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function download(data: BlobPart, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads a file from the portal; the server's own words when it refuses. */
export async function downloadFrom(url: string, name: string): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error((await res.text()).slice(0, 200) || "Could not download that file.");
  download(await res.blob(), res.headers.get("content-type") ?? "application/octet-stream", name);
}

/** The page's security policy refuses fetch() on data URLs, so the bytes are decoded here. */
function blobOf(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(",", 2);
  return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: /^data:([^;]+)/.exec(head)?.[1] });
}

/** Opens a PDF or picture the server sends as a data URL. The tab opens at once, so it isn't blocked as a pop-up. */
export async function openDataUrl(read: () => Promise<string>): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const blob = blobOf(await read());
    if (!tab) return download(blob, blob.type, `document.${blob.type.split("/")[1]}`);
    const url = URL.createObjectURL(blob);
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/** Saves a file the server sends as a data URL under its own name. */
export function downloadDataUrl(dataUrl: string, name: string): void {
  const blob = blobOf(dataUrl);
  download(blob, blob.type, name);
}
