/**
 * Finds the ink of a signature in a photo or scan. Works on raw RGBA pixels,
 * so it runs in the browser and in tests.
 */
export type InkResult = {
  /** Ink strength per pixel, 0 (paper) to 1 (ink). */
  alpha: Float32Array;
  /** Pixels with the paper's colour taken out; use together with alpha. */
  rgb: Uint8ClampedArray;
};

/** Paper colour on a coarse grid, so shadows and uneven light are followed. */
function paperGrid(data: Uint8ClampedArray, w: number, h: number) {
  const cell = Math.max(8, Math.round(Math.max(w, h) / 18));
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const raw = new Float32Array(cols * rows * 3);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (let c = 0; c < 3; c++) {
        const hist = new Uint32Array(256);
        let n = 0;
        for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) {
          for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
            hist[data[(y * w + x) * 4 + c]]++;
            n++;
          }
        }
        let left = n * 0.2;
        let v = 255;
        while (v > 0 && (left -= hist[v]) > 0) v--;
        raw[(cy * cols + cx) * 3 + c] = v;
      }
    }
  }
  // A cell full of ink takes its paper colour from the lightest neighbour.
  const out = new Float32Array(raw.length);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (let c = 0; c < 3; c++) {
        const around: number[] = [];
        for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) {
          for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) around.push(raw[(y * cols + x) * 3 + c]);
        }
        around.sort((a, b) => a - b);
        out[(cy * cols + cx) * 3 + c] = around[Math.floor(around.length * 0.7)];
      }
    }
  }
  return (x: number, y: number, c: number) => {
    const gx = Math.min(cols - 1, Math.max(0, x / cell - 0.5));
    const gy = Math.min(rows - 1, Math.max(0, y / cell - 0.5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const x1 = Math.min(cols - 1, x0 + 1), y1 = Math.min(rows - 1, y0 + 1);
    const fx = gx - x0, fy = gy - y0;
    const at = (cx: number, cy: number) => out[(cy * cols + cx) * 3 + c];
    return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
  };
}

/** Remove specks, and anything running off the picture's edge that isn't the signature. */
function cleanUp(alpha: Float32Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  const parts: { pixels: number[]; edge: boolean }[] = [];
  let largest = 0;
  for (let start = 0; start < alpha.length; start++) {
    if (seen[start] || alpha[start] < 0.15) continue;
    const pixels = [start];
    seen[start] = 1;
    let edge = false;
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i];
      const x = p % w, y = (p / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox, ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (!seen[q] && alpha[q] >= 0.15) {
            seen[q] = 1;
            pixels.push(q);
          }
        }
      }
    }
    parts.push({ pixels, edge });
    if (!edge) largest = Math.max(largest, pixels.length);
  }
  if (!largest) return; // everything touches the edge: keep it all
  for (const part of parts) {
    if (part.edge || part.pixels.length < Math.max(8, largest * 0.004)) for (const p of part.pixels) alpha[p] = 0;
  }
}

/** `strength` 0-100: higher clears more (shadows, creases), lower keeps faint ink. */
export function extractInk(data: Uint8ClampedArray, w: number, h: number, strength = 35): InkResult {
  const alpha = new Float32Array(w * h);
  const rgb = new Uint8ClampedArray(w * h * 3);
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear++;
  if (clear > w * h * 0.05) {
    // Already a cut-out: its own transparency is the ink.
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[i * 4 + 3] / 255;
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = data[i * 4 + c];
    }
    return { alpha, rgb };
  }
  const paper = paperGrid(data, w, h);
  const low = 10 + (strength / 100) * 90;
  const drop = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  let inked = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let d = 0;
      for (let c = 0; c < 3; c++) d = Math.max(d, paper(x, y, c) - data[i * 4 + c]);
      drop[i] = d;
      if (d > low) {
        hist[Math.min(255, Math.round(d))]++;
        inked++;
      }
    }
  }
  // Full strength is the ink's own typical darkness, so pencil and pen both come out solid.
  let left = inked * 0.45;
  let solid = 255;
  while (solid > low && (left -= hist[solid]) > 0) solid--;
  const span = Math.max(12, solid - low);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = Math.min(1, Math.max(0, (drop[i] - low) / span));
      alpha[i] = a;
      if (a <= 0) continue;
      const cover = Math.min(1, Math.max(a, drop[i] / Math.max(1, solid)));
      for (let c = 0; c < 3; c++) {
        const bg = paper(x, y, c);
        rgb[i * 3 + c] = (data[i * 4 + c] - bg * (1 - cover)) / cover;
      }
    }
  }
  cleanUp(alpha, w, h);
  return { alpha, rgb };
}

/**
 * Degrees to turn the signature so its writing line is level. Tries small
 * angles and keeps 0 unless another is clearly better. A tall signature, or one
 * that would need the largest turn, is slanted by nature and is left alone.
 */
export function estimateTilt(alpha: Float32Array, w: number, h: number): number {
  const box = inkBounds(alpha, w, h, 0.4);
  if (!box || box.w < box.h * 1.4) return 0;
  const step = Math.max(1, Math.round(Math.max(w, h) / 320));
  const pts: [number, number, number][] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (alpha[y * w + x] > 0.4) pts.push([x / step, y / step, alpha[y * w + x]]);
  if (pts.length < 30) return 0;
  const size = Math.ceil(Math.hypot(w, h) / step) * 2 + 4;
  const score = (deg: number) => {
    const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180);
    const rows = new Float32Array(size);
    for (const [x, y, a] of pts) rows[Math.round(x * s + y * c + size / 2)] += a;
    let sum = 0;
    for (let i = 0; i < rows.length; i++) sum += rows[i] * rows[i];
    return sum;
  };
  const level = score(0);
  let best = 0, bestScore = level;
  for (let d = -20; d <= 20; d++) {
    const v = score(d);
    if (v > bestScore) {
      best = d;
      bestScore = v;
    }
  }
  return bestScore > level * 1.18 && Math.abs(best) < 19 ? best : 0;
}

/** Bounding box of the ink, or null when there is none. */
export function inkBounds(alpha: ArrayLike<number>, w: number, h: number, min = 0.12) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] <= min) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
