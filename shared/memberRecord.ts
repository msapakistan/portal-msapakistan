/** What the National Office adds to a member's record by hand or by import. */
import { z } from "zod";
import { partialDate, webLink } from "./councilProfile";

export const RECORD_KINDS = { certificate: "Certificate", achievement: "Achievement", position: "Position held" } as const;
export type RecordKind = keyof typeof RECORD_KINDS;

const text = (max: number) => z.string().trim().max(max);
export const recordInput = z.object({
  kind: z.enum(Object.keys(RECORD_KINDS) as [RecordKind, ...RecordKind[]]),
  title: text(255).min(1, "Enter a title"),
  /** Who gave it, or the body the position was in. */
  issuer: text(255),
  on: partialDate.nullable(),
  details: text(1000),
  link: webLink.nullable(),
});
export type RecordInput = z.infer<typeof recordInput>;
export type RecordEntry = RecordInput & { id: number; userId: number; file: { key: string; name: string } | null; addedBy: string; addedAt: string };
