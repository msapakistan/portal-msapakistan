/** The title pages, team, messages, publication details and back page of MSA-Pakistan's documents. */
import { z } from "zod";
import { hasFullAccess } from "./officialPositions";
import { inOffice } from "./registry";

export const DOCUMENT_KINDS = {
  bylaws: "Constitution and Bylaws", activity: "Term activity reports", ccc: "Reports of the CCC", annual: "Annual reports", regular: "Monthly and quarterly reports", other: "Other publications",
} as const;
export type DocumentKind = keyof typeof DOCUMENT_KINDS;
export const KIND_IDS = Object.keys(DOCUMENT_KINDS) as [DocumentKind, ...DocumentKind[]];
export const PAGE_SETS = {
  full: "All pages: title page, inner title page, publication details, team, messages and back page",
  short: "Title page, publication details and back page",
  none: "No extra pages",
} as const;
export type PageSet = keyof typeof PAGE_SETS;

/** Someone's own words: printed only once that person has agreed to them. */
export const publicationMessage = z.object({
  name: z.string().trim().min(2, "Whose message is it?").max(120), position: z.string().trim().min(2, "Enter the position").max(160), text: z.string().trim().min(20, "Write the message").max(4_000),
  kinds: z.array(z.enum(KIND_IDS)).min(1, "Choose at least one kind of document"), agreed: z.boolean(),
});
export type PublicationMessage = z.infer<typeof publicationMessage>;
export const MAX_MESSAGES = 6;
export const publicationSettings = z.object({
  pages: z.object(Object.fromEntries(KIND_IDS.map((k) => [k, z.enum(["full", "short", "none"])])) as Record<DocumentKind, z.ZodEnum<{ full: "full"; short: "short"; none: "none" }>>),
  disclaimer: z.string().trim().min(20, "Write the disclaimer").max(3_000), copyright: z.string().trim().min(20, "Write the copyright notice").max(2_000), contact: z.string().trim().max(500),
});
export type PublicationSettings = z.infer<typeof publicationSettings>;
export const termPages = z.object({
  /** One line for each: "Editor: Name". */
  credits: z.string().trim().max(2_000), messages: z.array(publicationMessage).max(MAX_MESSAGES),
});
export type TermPages = z.infer<typeof termPages>;

export const PRC_DIVISION = "Public Relations and Communication Division";
export const DEFAULT_SETTINGS: PublicationSettings = {
  pages: { bylaws: "full", activity: "full", ccc: "full", annual: "full", regular: "short", other: "full" },
  disclaimer: [
    `This document is published by MSA-Pakistan through its ${PRC_DIVISION}. It was prepared with care from the records available on the day it was made. Figures and names can change when records are corrected.`,
    "Messages and signed contributions are the words of their authors and do not always state the position of MSA-Pakistan. Nothing in this document is medical or legal advice. The mention of an organization, a product or a service does not mean that MSA-Pakistan endorses it.",
    `If you find a mistake, please tell the ${PRC_DIVISION}, so that it can be corrected in the next edition.`,
  ].join("\n\n"),
  copyright: "All rights reserved. You may share this document free of charge, unchanged and with its source. No part may be changed, sold or published elsewhere without the written permission of MSA-Pakistan. Names, logos and photos belong to their owners and may not be used separately.",
  contact: "msapakistan.org",
};

const day = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a date");
export const ownDocument = z.object({
  title: z.string().trim().min(3, "Write the title").max(120), subtitle: z.string().trim().max(160), kind: z.string().trim().min(2, "Say what it is, such as a guide or toolkit").max(60),
  term: z.string().trim().min(4).max(20), preparedBy: z.string().trim().max(200), on: day, pages: z.enum(["full", "short"]),
});
export type OwnDocument = z.infer<typeof ownDocument>;

export type Team = Array<{ title: string; people: Array<{ name: string; position: string }> }>;
/** Everything drawn before and after a document. */
export type BookPages = {
  set: "full" | "short"; title: string; subtitle: string; kind: string; term: string; on: string; preparedBy: string; draft: boolean;
  team: Team; credits: Array<[string, string]>; messages: Array<{ name: string; position: string; text: string }>;
  disclaimer: string; copyright: string; contact: string; year: string; picture?: Buffer;
};

/** The Vice-President for Public Relations & Communication, the President and the super admin. */
export const mayEditPublications = (u: Parameters<typeof inOffice>[0]): boolean => hasFullAccess(u) || (inOffice(u) && u!.officialPosition === "vpprc");
