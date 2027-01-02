/** The President's and VPA's messages and the chosen activities, with photos, in a term's activity report. */
import { z } from "zod";
import { councilShort, type Figures } from "./activityReport";

export const MESSAGE_POSTS = { president: "President", vpa: "Vice President for Activities" } as const;
export const MESSAGE_POST_IDS = ["president", "vpa"] as const;
export type MessagePost = (typeof MESSAGE_POST_IDS)[number];
export const MAX_HIGHLIGHTS = 16, MAX_PHOTOS = 2, MAX_MESSAGE = 4_000, MAX_LINES = 900;

export type Picture = { key: string; name: string; caption: string };
/** A message is somebody's own words, so it only goes into the PDF once that person has agreed to it. */
export type StoryMessage = { name: string; position: string; text: string; photo: Picture | null; agreed: { by: string; at: string } | null };
/** `line` is the small line under the title: when and where. */
export type Highlight = { id: string; title: string; line: string; text: string; photos: Picture[] };
export type TermStory = { messages: Partial<Record<MessagePost, StoryMessage>>; highlights: Highlight[] };

const image = z.string().max(2_000_100, "Each picture must be under 1.5 MB.").regex(/^data:image\/(png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/, "The picture must be a PNG or JPEG file.");
/** A new picture comes with its data, one that stays with its key. */
const picture = z.object({ key: z.string().max(80).optional(), data: image.optional(), name: z.string().trim().max(120), caption: z.string().trim().max(160) }).refine((p) => Boolean(p.key) !== Boolean(p.data), "Choose the picture again.");
export type PictureInput = z.infer<typeof picture>;
export const messageInput = z.object({
  name: z.string().trim().min(2, "Whose message is it?").max(120), position: z.string().trim().min(2, "Enter the position").max(160),
  text: z.string().trim().max(MAX_MESSAGE), photo: picture.nullable(), agreed: z.boolean(),
});
export const highlightInput = z.object({ title: z.string().trim().min(2, "Enter the name of the activity").max(200), line: z.string().trim().max(160), text: z.string().trim().max(MAX_LINES), photos: z.array(picture).max(MAX_PHOTOS) });
export const termStoryPart = z.object({
  term: z.string().trim().min(1).max(20), council: z.string().trim().max(255), introduction: z.string().trim().max(6_000).default(""),
  messages: z.object({ president: messageInput.optional(), vpa: messageInput.optional() }).default({}), highlights: z.array(highlightInput).max(MAX_HIGHLIGHTS),
});
export const STORY_FILE = "msap-activity-report";
export const storyFile = z.object({ kind: z.literal(STORY_FILE), reports: z.array(z.unknown()).min(1).max(40) });

/** A first text from the term's own figures, for the person to change into their own words. */
export function draftMessage(post: MessagePost, f: Figures): string {
  const of = (label: RegExp) => f.tiles.find((t) => label.test(t.label))?.value, who = f.council ? `${councilShort(f.council)} Local Council` : "MSA-Pakistan";
  const held = `${f.rows.length} ${f.rows.length === 1 ? "activity" : "activities"}`, councils = f.council ? "" : of(/local councils/i), people = of(/participants/i);
  const top = f.charts.find((c) => c.id === "committees")?.bars.filter((b) => b.value).slice(0, 3).map((b) => b.label) ?? [];
  const list = top.length > 1 ? `${top.slice(0, -1).join(", ")} and ${top[top.length - 1]}` : top[0];
  if (post === "president") return [
    `Dear members,`,
    `In the term ${f.term}, ${who} held ${held}${councils ? ` with ${councils} local councils taking part` : ""}. Behind each of them are medical students who gave their time next to their studies.`,
    `I thank every member, organising committee and local official who carried this work, and the colleges and partners who supported us.`,
    `This report shows what we did together. I hope it helps the next team to go further.`,
  ].join("\n\n");
  return [
    `Dear members,`,
    `This report brings together the ${held} of the term ${f.term}.${list ? ` Most of them were led by ${list}.` : ""}${people ? ` The activity reports we received count ${people} participants.` : ""}`,
    `Every activity here began as an enrolment form and ended with a report. Thank you to the coordinators and organising committees who did both with care.`,
    `Please keep sending your reports and photos on time, because they are the record of our work.`,
  ].join("\n\n");
}
