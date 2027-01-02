/** The kinds of slides and backgrounds that the portal can draw, in the design of the Introduction Manual. */
export const SLIDE_LAYOUTS = {
  cover: { name: "Full colour, title", boxes: 0, hint: "Each line under the title is a line on the slide." },
  cards: { name: "Boxes", boxes: 8, hint: "" },
  words: { name: "Words in the middle", boxes: 6, hint: "" },
  split: { name: "Words beside a picture", boxes: 6, hint: "" },
  mascot: { name: "Opening of a committee", boxes: 1, hint: "The box is the line below." },
  pair: { name: "Two logos", boxes: 2, hint: "The first box belongs to the picture, the second to MSA-Pakistan." },
  numbers: { name: "Big numbers", boxes: 12, hint: "A box whose title starts with a number is shown large. Provinces go on the map." },
  pillars: { name: "Committees side by side", boxes: 7, hint: "" },
  logos: { name: "Logos", boxes: 24, hint: "A box shows the logo with the same name, or the name itself." },
  covers: { name: "Row of pictures", boxes: 5, hint: "A box shows the picture with the same name." },
  list: { name: "Large lines", boxes: 10, hint: "" },
  path: { name: "Steps in a row", boxes: 5, hint: "The step that says \"We are here\" is marked." },
  team: { name: "Posts and names", boxes: 18, hint: "" },
  contents: { name: "Contents", boxes: 0, hint: "The portal lists the slides that have a name for the contents." },
  credits: { name: "Credits", boxes: 3, hint: "" },
  links: { name: "Links", boxes: 7, hint: "" },
  cloud: { name: "Thank you in many languages", boxes: 24, hint: "" },
  agenda: { name: "Plenary: agenda point", boxes: 0, hint: "" },
  motion: { name: "Plenary: motion", boxes: 12, hint: "Boxes named In favour, Against and Abstention become the count of votes." },
  results: { name: "Plenary: election results", boxes: 4, hint: "Write the votes of a candidate as 49 / 0 / 7: in favour, against, abstention." },
  person: { name: "Plenary: report of an official", boxes: 1, hint: "" },
  maze: { name: "Plenary: motion and debate maze", boxes: 0, hint: "" },
} as const;
export type SlideLayout = keyof typeof SLIDE_LAYOUTS;
export const SLIDE_LAYOUT_IDS = Object.keys(SLIDE_LAYOUTS) as [SlideLayout, ...SlideLayout[]];

export const SLIDE_LOOKS = { white: "White", navy: "Navy and green", teal: "Green", night: "Black", violet: "Red and violet", mist: "Light grey", scome: "SCOME", scoph: "SCOPH", scorp: "SCORP", scora: "SCORA", score: "SCORE", scope: "SCOPE", scowa: "SCOWA", plenary: "Plenary" } as const;
export type SlideLook = keyof typeof SLIDE_LOOKS;
export const SLIDE_LOOK_IDS = Object.keys(SLIDE_LOOKS) as [SlideLook, ...SlideLook[]];

/** `title` is always there; `lead` stands under it. **Two stars** make words bold, [brackets] are for the speaker to fill in. */
export type Slide = {
  title: string; lead?: string; layout?: SlideLayout; look?: SlideLook; cards?: Array<[title: string, text: string]>; across?: 1 | 2 | 3 | 4; numbered?: boolean;
  /** The name of a picture from the list of slide pictures. */
  picture?: string; /** Its name in the contents. */ mark?: string;
  /** What the speaker says. */ notes: string;
};
/** Layouts that show the picture named on the slide. */
export const SHOWS_PICTURE: SlideLayout[] = ["split", "mascot", "pair", "numbers"];
/** Layouts that look for a picture by the title of each box, with the start of its name. */
export const BOX_PICTURES: Partial<Record<SlideLayout, string>> = { logos: "partner", covers: "cover" };

/** The name of a picture: small letters, digits and hyphens. */
export const pictureName = (t: string): string => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
export const pictureType = (base64: string): "png" | "jpg" | null => (base64.startsWith("iVBORw0KGgo") ? "png" : base64.startsWith("/9j/") ? "jpg" : null);
export const MAX_PICTURE_KB = 700, MAX_PICTURES = 120;
/** Pictures that a council may add for its own slides. */
export const MAX_COUNCIL_PICTURES = 20;
