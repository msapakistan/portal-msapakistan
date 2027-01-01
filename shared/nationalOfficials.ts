/** Who held which national post in each term. A record, not portal accounts. */
import { z } from "zod";

export const NATIONAL_GROUPS = ["Executive Board", "Team of Officials", "Supervising Council", "Other"] as const;
export type NationalGroup = (typeof NATIONAL_GROUPS)[number];

const text = (max: number) => z.string().trim().max(max);
export const nationalOfficialInput = z.object({
  term: text(20).min(1, "Enter the term, like 2025-26").transform((t) => t.replace("/", "-")),
  group: z.enum(NATIONAL_GROUPS),
  name: text(255).min(1, "Enter the name"),
  position: text(150).min(1, "Enter the position"),
  /** The official's local council or college, when known. */
  council: text(255),
  note: text(500),
  /** The last day in office, when that came before the end of the term. */
  until: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).optional(),
});
export type NationalOfficialInput = z.infer<typeof nationalOfficialInput>;
export type NationalOfficial = NationalOfficialInput & { id: number };
