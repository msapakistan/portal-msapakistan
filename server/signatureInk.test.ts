import { DETAILS } from "../shared/cardLayout";
import { describe, expect, it } from "vitest";
import { estimateTilt, extractInk, inkBounds } from "../shared/signatureInk";
import { SEAL, microtext, sealLetters, sealRosette } from "../shared/cardSecurity";

const W = 400, H = 200;

/** Grey-shaded paper with a blue line at `deg` and a closed loop. */
function photo(deg: number) {
  const data = new Uint8ClampedArray(W * H * 4);
  const s = Math.tan((deg * Math.PI) / 180);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const shade = 235 - (x / W) * 80;
      const onLine = x > 60 && x < 340 && Math.abs(y - (100 + (x - 200) * s)) < 3;
      const loop = Math.abs(Math.hypot(x - 200, y - 85) - 25) < 2.5;
      const ink = onLine || loop;
      data[i] = ink ? 25 : shade;
      data[i + 1] = ink ? 40 : shade;
      data[i + 2] = ink ? 120 : shade - 10;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe("signature clean-up", () => {
  it("clears shaded paper, also inside closed loops, and keeps the ink", () => {
    const { alpha, rgb } = extractInk(photo(0), W, H);
    expect(alpha[10 * W + 10]).toBe(0);
    expect(alpha[180 * W + 390]).toBe(0);
    expect(alpha[85 * W + 200]).toBe(0);
    expect(alpha[100 * W + 100]).toBeGreaterThan(0.9);
    expect(rgb[(100 * W + 100) * 3 + 2]).toBeGreaterThan(rgb[(100 * W + 100) * 3]);
    const box = inkBounds(alpha, W, H)!;
    expect(box.x).toBeGreaterThan(55);
    expect(box.w).toBeLessThan(290);
  });

  it("levels a tilted signature and leaves a level one alone", () => {
    const tilted = extractInk(photo(9), W, H).alpha;
    expect(Math.abs(estimateTilt(tilted, W, H) + 9)).toBeLessThanOrEqual(1);
    expect(estimateTilt(extractInk(photo(0), W, H).alpha, W, H)).toBe(0);
  });

  it("leaves a tall, naturally slanted signature alone", () => {
    const alpha = new Float32Array(W * H);
    for (let y = 10; y < 190; y++) for (let x = 0; x < 6; x++) alpha[y * W + 100 + Math.round((190 - y) * 0.8) + x] = 1;
    expect(estimateTilt(alpha, W, H)).toBe(0);
  });

  it("finds nothing on blank paper", () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(240);
    expect(inkBounds(extractInk(data, W, H).alpha, W, H)).toBeNull();
  });
});

describe("card security print", () => {
  it("keeps the seal clear of the member's details", () => {
    expect(SEAL.x + SEAL.r).toBeLessThan(DETAILS.x);
    for (const l of sealLetters()) expect(Math.hypot(l.x - SEAL.x, l.y - SEAL.y)).toBeLessThan(SEAL.r);
    expect(sealRosette()).toHaveLength(3);
  });
  it("repeats whole words only", () => {
    expect(microtext(112, 2.3)).toMatch(/^(MSAPAKISTAN)+$/);
  });
});
