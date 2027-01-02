/** The toolkit of a council's President or Coordinator: the files that come with the work book, by kind of council. */
import { z } from "zod";
import { WORK_TYPES, type WorkType } from "./councilWork";
import { hasFullAccess } from "./officialPositions";
import { inOffice } from "./registry";

export const TOOL_GROUPS = { book: "The work book", letters: "Letters to fill in", forms: "Forms to print or type in", sheets: "Sheets that calculate for you", slides: "Slides", guides: "Guides and texts" } as const;
export type ToolGroup = keyof typeof TOOL_GROUPS;
export const TOOL_FORMATS = { pdf: "PDF", docx: "Word", xlsx: "Excel", pptx: "PowerPoint", ics: "Calendar" } as const;
export type ToolFormat = keyof typeof TOOL_FORMATS;
type Entry = { group: ToolGroup; format: ToolFormat; title: string; text: string; for?: readonly WorkType[] };

const LC = ["permanent", "temporary", "candidate"] as const, CI = ["coordinator"] as const;
export const TOOLS = {
  book: { group: "book", format: "pdf", title: "Work book", text: "Every rule, deadline and step, with pages to fill in." },

  noc: { group: "letters", format: "docx", title: "No Objection Certificate (NOC)", text: "The sample of the bylaws, for the letterhead of your college." },
  support: { group: "letters", format: "docx", title: "Letter of Support", text: "The sample of the bylaws.", for: LC },
  permission: { group: "letters", format: "docx", title: "Request to hold an activity", text: "Asks the head of your college for permission, a room and equipment." },
  patron: { group: "letters", format: "docx", title: "Invitation to be our patron", text: "For a teacher who supports you." },
  speaker: { group: "letters", format: "docx", title: "Invitation and thank-you to a speaker", text: "One letter before the activity, one after it." },
  status: { group: "letters", format: "docx", title: "Application for the next status", text: "With the proof that the bylaws ask for.", for: ["temporary", "candidate", "coordinator"] },
  team: { group: "letters", format: "docx", title: "Email with your Coordinator's team", text: "Due two weeks after your appointment.", for: CI },
  proxy: { group: "letters", format: "docx", title: "Vote through another Permanent LC", text: "For bylaw changes when you can't attend the NGA.", for: ["permanent"] },
  "call-president": { group: "letters", format: "docx", title: "Call for the next LC President", text: "With the papers and addresses that the bylaws name.", for: LC },
  "call-officials": { group: "letters", format: "docx", title: "Call for officials", text: "For any free post, with what each post does." },
  warning: { group: "letters", format: "docx", title: "Written warning to an inactive official", text: "The step before a removal.", for: LC },

  minutes: { group: "forms", format: "docx", title: "Agenda and minutes of a meeting", text: "Who was there, what was decided, who does it by when." },
  activity: { group: "forms", format: "docx", title: "Activity plan", text: "Goal, programme, tasks, budget and a list to tick, before you send the NEF." },
  attendance: { group: "forms", format: "docx", title: "Attendance list", text: "Keep it for the NRF." },
  feedback: { group: "forms", format: "docx", title: "Feedback form", text: "One page for each participant." },
  photos: { group: "forms", format: "docx", title: "Consent for photos", text: "Before you publish a picture of someone." },
  receipt: { group: "forms", format: "docx", title: "Receipt for a cash fee", text: "Two copies, each with the signatures and the stamp." },
  handover: { group: "forms", format: "docx", title: "Handover report", text: "For the next President or Coordinator." },

  members: { group: "sheets", format: "xlsx", title: "Members and fees", text: "Your list, what was paid, and what you still have to transfer each month." },
  money: { group: "sheets", format: "xlsx", title: "Budget and accounts", text: "Account book, budget against real costs, and the report of every two months." },
  activities: { group: "sheets", format: "xlsx", title: "Activity planner", text: "Works out the last day for each NEF, and lists world health days for ideas." },
  deadlines: { group: "sheets", format: "xlsx", title: "Deadlines of the term", text: "Every date in one list, with who does it." },
  interviews: { group: "sheets", format: "xlsx", title: "Interview scores", text: "Questions, scores of each interviewer, and the ranking." },
  calendar: { group: "sheets", format: "ics", title: "Deadlines for your phone", text: "Open it with Google, Apple or Outlook calendar. It reminds you three days before." },

  manual: { group: "slides", format: "pptx", title: "Introduction Manual", text: "All of MSA-Pakistan on slides, with your council's name, status, cabinet and a code to join." },
  welcome: { group: "slides", format: "pptx", title: "Welcome to MSA-Pakistan", text: "Five minutes for a class visit or an orientation seminar, with words for the speaker." },
  college: { group: "slides", format: "pptx", title: "MSA-Pakistan at our college", text: "For the meeting with the principal and the faculty." },

  answers: { group: "guides", format: "docx", title: "Questions and answers for Coordinators", text: "The Coordinator's Toolkit of the bylaws, question by question.", for: CI },
  drive: { group: "guides", format: "docx", title: "Membership drive, step by step", text: "From asking for a room to the last phone call." },
  posts: { group: "guides", format: "docx", title: "Texts for social media and messages", text: "Ready to copy, for members, activities and calls." },
  host: { group: "guides", format: "docx", title: "Proposal to host the NGA", text: "The business plan that the annexes ask for.", for: LC },
} satisfies Record<string, Entry>;
export type ToolId = keyof typeof TOOLS;
export const TOOL_IDS = Object.keys(TOOLS) as [ToolId, ...ToolId[]];
export const toolOf = (id: ToolId): Entry => TOOLS[id];
/** Word files and slides can be changed on the page itself. */
export const hasWords = (id: ToolId): boolean => ["docx", "pptx"].includes(toolOf(id).format);
export const toolkitTitle = (t: WorkType) => (t === "coordinator" ? "Coordinator Toolkit" : "LC President Toolkit");
export const toolkitOf = (type: WorkType): ToolId[] => TOOL_IDS.filter((id) => !toolOf(id).for || toolOf(id).for!.includes(type));

// ---- The National Office's own files, term by term
/** The VPI looks after the councils (bylaws 11.3); the President and the super admin can do everything. */
export const mayManageToolkit = (u: Parameters<typeof inOffice>[0]): boolean => hasFullAccess(u) || (inOffice(u) && u!.officialPosition === "vpi");
export const UPLOAD_TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", png: "image/png", jpg: "image/jpeg" } as const;
export type UploadType = keyof typeof UPLOAD_TYPES;
export const UPLOAD_NAMES: Record<UploadType | ToolFormat, string> = { ...TOOL_FORMATS, png: "Picture", jpg: "Picture" };
export const MAX_UPLOAD_MB = 4, MAX_EXTRAS = 30;
const MAGIC: Record<UploadType, string> = { pdf: "%PDF", docx: "PK\u0003\u0004", xlsx: "PK\u0003\u0004", pptx: "PK\u0003\u0004", png: "\u0089PNG", jpg: "\u00ff\u00d8\u00ff" };
export const uploadType = (name: string): UploadType | null => { const e = name.toLowerCase().split(".").pop()!.replace("jpeg", "jpg"); return name.includes(".") && Object.hasOwn(UPLOAD_TYPES, e) ? (e as UploadType) : null; };
export const startsLike = (type: UploadType, head: string): boolean => head.startsWith(MAGIC[type]);
/** What one council or kind of council gets: a file that the portal makes, or one of the National Office. */
export type ToolkitFile = { id: string; group: ToolGroup; format: UploadType | ToolFormat; title: string; text: string; /** Who uploaded it, when it is not made by the portal. */ own: { name: string; by: string; on: string } | null; /** When a council changed its words for itself. */ council?: { by: string; on: string } | null };

export const nextTerm = (term: string): string => { const y = Number(term.slice(0, 4)) + 1; return `${y}-${String((y + 1) % 100).padStart(2, "0")}`; };
export const toolTerm = z.string().regex(/^20\d\d-\d\d$/, "Choose the term");
const kinds = z.array(z.enum(WORK_TYPES)).min(1, "Choose at least one kind of council").max(WORK_TYPES.length);
export const uploadInput = z.object({
  term: toolTerm, types: kinds, /** The file it replaces; null adds a new one. */ tool: z.enum(TOOL_IDS).nullable(),
  title: z.string().trim().max(120), text: z.string().trim().max(300), group: z.enum(Object.keys(TOOL_GROUPS) as [ToolGroup, ...ToolGroup[]]),
  name: z.string().trim().min(1).max(160), data: z.string().max(Math.ceil((MAX_UPLOAD_MB * 1024 * 1024 * 4) / 3) + 200, `The file must be under ${MAX_UPLOAD_MB} MB.`).regex(/^[A-Za-z0-9+/]+=*$/, "Could not read that file."),
}).refine((v) => v.tool || v.title.length >= 3, { message: "Give the new file a title", path: ["title"] });
export type UploadInput = z.infer<typeof uploadInput>;
