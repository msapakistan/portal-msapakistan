/** The words of a Word file or of slides in the toolkit, as the National Office edits them on the portal. */
import { z } from "zod";
import { WORK_TYPES } from "./councilWork";
import { TOOL_IDS, toolTerm } from "./councilToolkit";

/** The portal puts these in for each council; without a council they stay in [brackets] to fill in. */
export const PLACES = { council: "the council's name", college: "the college's name", name: "the President's or Coordinator's name", term: "the term", nga: "the date of the NGA", noc: "the date of the council's NOC" } as const;
export type Place = keyof typeof PLACES;

const line = z.string().max(300), long = z.string().max(6000);
const block = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["text", "head", "note"]), text: long }),
  z.object({ kind: z.enum(["list", "check", "steps"]), items: z.array(z.string().max(2000)).max(100) }),
  z.object({ kind: z.literal("table"), columns: z.array(z.tuple([line, z.number().positive().max(100)])).min(1).max(8), rows: z.array(z.array(z.string().max(2000)).max(8)).max(200).optional(), empty: z.number().int().min(0).max(100).optional(), tall: z.number().min(0).max(700).optional() }),
  z.object({ kind: z.literal("fill"), fields: z.array(line).max(60) }),
  z.object({ kind: z.literal("space"), lines: z.number().int().min(1).max(20) }),
  z.object({ kind: z.literal("page") }),
]);
const title = z.string().trim().min(1, "Every file and slide needs a title").max(200);
export const wordWords = z.object({ title, intro: z.string().max(1000).optional(), plain: z.boolean().optional(), heading: z.boolean().optional(), blocks: z.array(block).min(1, "The file is empty").max(300) });
export const slideWords = z.object({
  title, lead: z.string().max(600).optional(), cover: z.boolean().optional(), across: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(), numbered: z.boolean().optional(),
  cards: z.array(z.tuple([z.string().max(150), z.string().max(400)])).max(8, "A slide has room for 8 boxes").optional(), notes: z.string().max(3000),
});
export const toolWords = z.union([z.object({ word: wordWords }), z.object({ slides: z.array(slideWords).min(1, "Keep at least one slide").max(40) })]);
export type ToolWords = z.infer<typeof toolWords>;
export type WordsBlock = z.infer<typeof block>;
export type WordsSlide = z.infer<typeof slideWords>;

const tool = z.enum(TOOL_IDS), type = z.enum(WORK_TYPES);
export const readWordsInput = z.object({ term: toolTerm, tool, type });
export const previewWordsInput = z.object({ term: toolTerm, tool, type, words: toolWords });
export const saveWordsInput = z.object({ term: toolTerm, tool, types: z.array(type).min(1, "Choose at least one kind of council").max(WORK_TYPES.length), words: toolWords });
