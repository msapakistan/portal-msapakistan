import { estimateTilt, extractInk, inkBounds } from "@shared/signatureInk";

/**
 * Turns a photo, scan or drawing of a signature into a clean transparent PNG:
 * paper removed, writing levelled, empty space trimmed. The trim matters: the
 * card scales the picture to its signature row, so spare paper makes the
 * signature small.
 */
const WORK_SIZE = 1000;
const MAX_DATA_URL = 380_000; // the server accepts 400,000 characters

export type SignatureOptions = {
  /** 0-100: higher clears more of the paper, lower keeps faint ink. */
  strength?: number;
  /** Degrees to turn it, or "auto" to level it. */
  tilt?: number | "auto";
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = src;
  });
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't edit images.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

export async function prepareSignature(
  source: File | string,
  options: SignatureOptions = {}
): Promise<{ dataUrl: string; tilt: number }> {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, WORK_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
    const { canvas, ctx } = makeCanvas(img.naturalWidth * scale, img.naturalHeight * scale);
    const w = canvas.width, h = canvas.height;
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const { alpha, rgb } = extractInk(pixels.data, w, h, options.strength);
    if (!inkBounds(alpha, w, h)) throw new Error("No signature found in that image. Try lower background removal, or a clearer photo.");
    for (let i = 0; i < alpha.length; i++) {
      for (let c = 0; c < 3; c++) pixels.data[i * 4 + c] = rgb[i * 3 + c];
      pixels.data[i * 4 + 3] = Math.round(alpha[i] * 255);
    }
    ctx.putImageData(pixels, 0, 0);

    const tilt = options.tilt === undefined || options.tilt === "auto" ? estimateTilt(alpha, w, h) : options.tilt;
    const side = Math.ceil(Math.hypot(w, h));
    const turned = makeCanvas(side, side);
    turned.ctx.translate(side / 2, side / 2);
    turned.ctx.rotate((tilt * Math.PI) / 180);
    turned.ctx.drawImage(canvas, -w / 2, -h / 2);
    const after = turned.ctx.getImageData(0, 0, side, side).data;
    const ink = new Uint8Array(side * side);
    for (let i = 0; i < ink.length; i++) ink[i] = after[i * 4 + 3];
    const box = inkBounds(ink, side, side, 30)!;

    const pad = 4;
    let size = 1;
    for (;;) {
      const out = makeCanvas((box.w + pad * 2) * size, (box.h + pad * 2) * size);
      out.ctx.drawImage(turned.canvas, box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2, 0, 0, out.canvas.width, out.canvas.height);
      const dataUrl = out.canvas.toDataURL("image/png");
      if (dataUrl.length <= MAX_DATA_URL || size < 0.3) return { dataUrl, tilt };
      size *= 0.8;
    }
  } finally {
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}
