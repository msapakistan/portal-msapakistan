/** The 15 posts of a local council's Executive Board and Team of Officials, and how lists write them. */
import { z } from "zod";

export const COUNCIL_POSTS = {
  president: "President",
  vpi: "Vice President for Internal Affairs",
  vpe: "Vice President for External Affairs",
  vpa: "Vice President for Activities",
  vpcb: "Vice President for Capacity Building",
  vpm: "Vice President for Members",
  vpf: "Vice President for Finances",
  vpprc: "Vice President for Public Relations and Communication",
  lpo: "Local Public Health Officer (SCOPH)",
  lora: "Local Officer, Sexual and Reproductive Health and Rights (SCORA)",
  lome: "Local Officer, Medical Education (SCOME)",
  lorp: "Local Officer, Human Rights and Peace (SCORP)",
  leo: "Local Exchange Officer (SCOPE)",
  lore: "Local Officer, Research Exchange (SCORE)",
  lowa: "Local Officer, Social Welfare and Advocacy (SCOWA)",
} as const;
export type CouncilPost = keyof typeof COUNCIL_POSTS;
export const COUNCIL_POST_IDS = Object.keys(COUNCIL_POSTS) as [CouncilPost, ...CouncilPost[]];
export const councilPost = z.enum(COUNCIL_POST_IDS);

const WORDS: Array<[RegExp, CouncilPost]> = [
  [/scoph|public health/, "lpo"], [/scora|reproductive/, "lora"], [/scome|medical education/, "lome"], [/scorp|human rights/, "lorp"],
  [/scope|professional exchange|local exchange officer/, "leo"], [/score|research exchange/, "lore"], [/scowa|social welfare/, "lowa"],
];
const BOARD: Array<[RegExp, CouncilPost]> = [
  [/internal/, "vpi"], [/external/, "vpe"], [/activit/, "vpa"], [/capacity/, "vpcb"], [/member/, "vpm"], [/financ/, "vpf"], [/public relation|communication/, "vpprc"],
];

/** Which post a written position is, or null. A coordinator holds the place a president has later. */
export function councilPostOf(position: string): CouncilPost | null {
  const p = position.toLowerCase();
  if (/supervising/.test(p)) return null;
  const find = (list: typeof WORDS) => list.find(([word]) => word.test(p))?.[1] ?? null;
  if (/vice|director|\bvp\b/.test(p)) return find(BOARD);
  return find(WORDS) ?? (/president|coordinator/.test(p) ? "president" : null);
}

/** 2026/27 and 2026-27 are one term. */
export const termKey = (term: string): string => term.trim().replace("/", "-");
