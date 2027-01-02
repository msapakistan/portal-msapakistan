/** The words of a Word file or of slides in the toolkit, as the National Office edits them on the portal. */
import { z } from "zod";
import { COUNCIL_POST_IDS, type CouncilPost } from "./councilPosts";
import { SLIDE_LAYOUT_IDS, SLIDE_LOOK_IDS, type Slide } from "./slideDesign";
import { WORK_TYPES } from "./councilWork";
import { TOOL_IDS, toolTerm } from "./councilToolkit";

/** The portal puts these in for each council; without a council they stay in [brackets] to fill in. */
export const PLACES = { council: "the council's name", college: "the college's name", name: "the President's or Coordinator's name", term: "the term", nga: "the date of the NGA", noc: "the date of the council's NOC", status: "the council's status", established: "the day it was established", members: "the number of its members" } as const;
/** {president}, {vpi}, {lome} and so on stand for the officials of the council. */
export type Place = keyof typeof PLACES | CouncilPost;
export const PLACE_IDS = [...Object.keys(PLACES), ...COUNCIL_POST_IDS] as Place[];
/** Puts the values in, and leaves every other word as it is. */
export const putPlaces = (t: string, values: Record<Place, string>): string => t.replace(/\{([a-z]+)\}/g, (all, k: string) => (Object.hasOwn(values, k) ? values[k as Place] : all));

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
  title, lead: z.string().max(1500).optional(), layout: z.enum(SLIDE_LAYOUT_IDS).optional(), look: z.enum(SLIDE_LOOK_IDS).optional(), across: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(), numbered: z.boolean().optional(),
  picture: z.string().regex(/^[a-z0-9-]{1,60}$/, "Choose a picture from the list").optional(), mark: z.string().max(60).optional(),
  cards: z.array(z.tuple([z.string().max(150), z.string().max(900)])).max(24, "A slide has room for 24 boxes").optional(), notes: z.string().max(3000),
}) satisfies z.ZodType<Slide>;
export const slideList = z.array(slideWords).min(1, "Keep at least one slide").max(300, "A file can have 300 slides at most");
export const toolWords = z.union([z.object({ word: wordWords }), z.object({ slides: slideList })]);
export type ToolWords = z.infer<typeof toolWords>;
export type WordsBlock = z.infer<typeof block>;
export type WordsSlide = z.infer<typeof slideWords>;

const tool = z.enum(TOOL_IDS), type = z.enum(WORK_TYPES);
export const readWordsInput = z.object({ term: toolTerm, tool, type });
export const previewWordsInput = z.object({ term: toolTerm, tool, type, words: toolWords });
/** A council's own version; null goes back to the one of the National Office. */
export const ownWordsInput = z.object({ council: z.string().max(60).nullable(), tool });
export const saveOwnWordsInput = ownWordsInput.extend({ words: toolWords.nullable() });
export const previewOwnWordsInput = ownWordsInput.extend({ words: toolWords });
export const saveWordsInput = z.object({ term: toolTerm, tool, types: z.array(type).min(1, "Choose at least one kind of council").max(WORK_TYPES.length), words: toolWords });
