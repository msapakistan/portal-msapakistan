/** What is in each file of the toolkit. Rules come from the bylaws in force and carry their paragraph; everything else is a suggestion. */
import { NEF_DAYS } from "@shared/activityForms";
import { COUNCIL_POST_IDS, COUNCIL_POSTS, POST_DUTIES } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { headOf, KIND_FACTS, MIN_MEMBERS, MIN_POSTS, FIRST_DAY, ONCE, regularWork, TERM_ACTIVITIES, type WorkType } from "@shared/councilWork";
import { addDays } from "@shared/departures";
import { col, day, FIRST_ROW, type Cell, type SheetPage, type WordBlock, type WordFile } from "../services/officeFiles";
import type { Slide } from "@shared/slideDesign";
import { introManual } from "./introManual";
import type { ToolId } from "@shared/councilToolkit";

export type ToolContext = { type: WorkType; term: string; on: string; nga: string | null; council: { name: string; institute: string; head: string; holders: Record<string, string>; /** The date of the NOC, as text. */ noc?: string | null; status?: string; /** As text. */ established?: string | null; members?: number | null } | null; /** A paragraph of the annexes. */ clause: (id: string) => string };

const text = (t: string): WordBlock => ({ kind: "text", text: t }), head = (t: string): WordBlock => ({ kind: "head", text: t }), note = (t: string): WordBlock => ({ kind: "note", text: t });
const list = (...items: string[]): WordBlock => ({ kind: "list", items }), check = (...items: string[]): WordBlock => ({ kind: "check", items }), steps = (...items: string[]): WordBlock => ({ kind: "steps", items });
const fill = (...fields: string[]): WordBlock => ({ kind: "fill", fields }), page: WordBlock = { kind: "page" };
const table = (columns: Array<[string, number]>, rows: string[][], empty = 0, tall = 0): WordBlock => ({ kind: "table", columns, rows, empty, tall });
const COMMITTEES = ["SCOPH", "SCORA", "SCOME", "SCORP", "SCOPE", "SCORE", "SCOWA", "Capacity Building", "Other"];
const FIELDS: Array<[string, string]> = [["Public health", "SCOPH"], ["Sexual and reproductive health", "SCORA"], ["Medical education", "SCOME"], ["Human rights and peace", "SCORP"], ["Professional exchange", "SCOPE"], ["Research exchange", "SCORE"], ["Social welfare and advocacy", "SCOWA"]];
const FEE = 1000;

/** The names that every file uses; without a council they stay in brackets. */
export const names = (c: ToolContext) => {
  const ci = c.type === "coordinator";
  const council = c.council?.name ?? (ci ? "MSA-Pakistan [College]" : "MSA-Pakistan [College] LC");
  return { ci, council, college: c.council?.institute ?? "[Name of the college]", head: c.council?.head || "[Your name]", post: ci ? "Coordinator" : "President" };
};
const signed = (c: ToolContext): WordBlock[] => { const n = names(c); return [text("Yours sincerely,"), { kind: "space", lines: 2 }, text(`${n.head}\n${n.post}, ${n.council}`)]; };
const letter = (c: ToolContext, title: string, to: string, ...paragraphs: string[]): WordFile => ({ title, heading: false, blocks: [text("[Date]"), text(to), text(`Subject: ${title}`), ...paragraphs.map(text), ...signed(c)] });
const college = "The Principal\n[Name of the college]";

export const WORD: Partial<Record<ToolId, (c: ToolContext) => WordFile>> = {
  noc: (c) => ({ title: "No Objection Certificate", plain: true, heading: false, blocks: [text(filled(c, c.clause("A2.12").split("\n").filter((l) => !/^\[Your Institute's Letterhead\]$|^Dated: /.test(l.trim())).join("\n\n")))] }),
  support: (c) => ({ title: "Letter of Support", plain: true, heading: false, blocks: [text(filled(c, joined(c.clause("A2.13"))))] }),
  permission: (c) => letter(c, "Permission for an activity", c.council ? `The Principal\n${c.council.institute}` : college, "Respected Sir or Madam,", `The students of ${names(c).council} would like to hold the activity "[name of the activity]" at our college on [date], from [time] to [time], in [place]. We expect about [number] participants.`, "Its purpose is [purpose in one sentence]. [Name and post of a teacher] supports us.", "We ask for your permission, and for the use of [room, sound system, projector]. We will leave the room as we found it, and report to you afterwards.", "You can reach me at [phone] or [email] for any question."),
  patron: (c) => letter(c, "Invitation to be our patron", "[Title and name]\n[Department]", "Respected [Sir or Madam],", `${names(c).council} is part of the Medical Students' Association of Pakistan, an independent, non-partisan and not-for-profit association of students in the health professions.`, "You have supported the students of our college, and we would be honoured if you became our patron. A patron advises us, helps us to speak with the administration, and joins our main activities when time allows. It is a voluntary role without financial duties.", "May we visit you for ten minutes to tell you more? [Two or three possible times]"),
  speaker: (c) => ({ title: "Invitation and thank-you to a speaker", heading: false, blocks: [
    ...letter(c, "Invitation to speak", "[Title and name]\n[Post and institute]", "Respected [Sir or Madam],", `${names(c).council} invites you to speak at "[name of the activity]" on [date] at [time] in [place].`, "We would like to hear you on [topic], for about [number] minutes, followed by questions. Our audience is [number] students of [years or fields].", "Please tell us by [date] whether you can come, and what you need, such as a projector. [Name, phone] will meet you at [place].").blocks, page,
    ...letter(c, "Thank you", "[Title and name]\n[Post and institute]", "Respected [Sir or Madam],", `Thank you for speaking at "[name of the activity]" on [date]. [Number] students took part, and many told us that [what they valued most].`, "We hope to welcome you again.").blocks] }),
  status: (c) => statusLetter(c),
  team: (c) => ({ title: "Coordinator's team", intro: "Copy this into an email. It is due two weeks after the announcement of your appointment (Annex 2.9).", blocks: [
    table([["", 2], ["", 8]], [["To", "vpi@msapakistan.org"], ["Copy", "ebto@msapakistan.org"], ["Subject", `Coordinator's team, ${names(c).college}`]]),
    text("Assalam-o-Alaikum,"), text(`I was appointed Coordinator of ${names(c).college} on [date]. This is my team:`),
    table([["Name", 3], ["Year of study", 1.6], ["Phone", 2], ["Email", 3]], [["[Name]", "[Year]", "[Phone]", "[Email]"], ["[Name]", "[Year]", "[Phone]", "[Email]"]]),
    text("Both are active on WhatsApp, have a good internet connection and use email regularly."), text(`${names(c).head}\nCoordinator, ${names(c).college}`)] }),
  proxy: (c) => letter(c, "Vote through another Permanent LC", "The President of MSA-Pakistan [other College] LC\nThe Secretary General of MSA-Pakistan", "Assalam-o-Alaikum,", `${names(c).council} can't attend the National General Assembly on ${c.nga ? showPartialDate(c.nga) : "[date]"}. Under bylaws 8.7.14 we authorise MSA-Pakistan [other College] LC to cast our vote on changes to the Constitution and Bylaws.`, "Both councils hold voting rights. We ask the Secretary General to confirm that this letter has arrived."),
  "call-president": (c) => ({ title: "Call for the next LC President", intro: `${names(c).council}, term [term]`, blocks: [
    text(`${names(c).council} invites applications for the post of LC President for the term [term].`),
    head("What the President does"), list("Leads the council and keeps it growing", "Sees that every report and fee is on time", "Recruits the local officials and works with them", "Speaks for the council, and leads its delegation at the NGA"),
    head("How to apply"), text(`Send these papers by [date] to [official email of the LC President], with copy to ebto@msapakistan.org and vpi@msapakistan.org:`), steps("CV", "Motivation letter", "Plan of action for the term"),
    head("What happens then"), text("The interviews are held by the Executive Board and the Supervising Council of MSA-Pakistan, together with the present LC President. You get the date by email."),
    note("Bylaws 7.6.2 and 7.6.3. Share the call on all social media of the council. The Executive Board sends the dates for your council."), text(`Questions: [name, phone]`)] }),
  "call-officials": (c) => ({ title: `Call for officials of ${names(c).council}`, intro: `Term ${c.term}. Keep only the posts that are free.`, blocks: [
    text(names(c).ci ? `We are building the first cabinet of ${names(c).college}, and we look for students who want to start something new.` : `${names(c).council} looks for motivated members for these posts:`),
    table([["Post", 3.4], ["What you do", 6]], COUNCIL_POST_IDS.slice(1).map((p) => [COUNCIL_POSTS[p], POST_DUTIES[p]])),
    head("How to apply"), text("Send these papers by [date] to [your official email], with copy to ebto@msapakistan.org and vpi@msapakistan.org:"), steps("CV", "Motivation letter", "Plan of action"),
    text("We invite you to an interview with the national official of the same post. Nobody needs experience; tell us what you want to learn."), note("Bylaws 7.6.5 to 7.6.11.")] }),
  warning: (c) => letter(c, "Written warning", "[Name of the official]\n[Post]", "Dear [name],", `You hold the post of [post] in ${names(c).council}. Since [date] you have not taken part in its work: [examples with dates].`, "Under bylaws 7.6.12 an official who is not active for one month without a valid reason can be removed from the post. Please explain your situation in writing by [date, at least seven days from now].", "If something keeps you from your work, tell me. We would rather find a solution together."),

  minutes: (c) => ({ title: "Agenda and minutes", intro: names(c).council, blocks: [
    fill("Date and time", "Place or link", "Led by", "Minutes by", "Present", "Absent, with reason"),
    head("Agenda"), steps("Tasks from the last meeting", "Members and fees", "Activities: NEFs to send, NRFs still open", "Money", "Deadlines of the next four weeks", "[Other topics]"),
    head("What was discussed"), table([["Topic", 3], ["Main points", 7]], [], 5, 42),
    head("Decisions and tasks"), table([["Decision or task", 5.4], ["Who", 2], ["By when", 1.6]], [], 7, 24),
    fill("Next meeting", "Minutes sent to everyone on")] }),
  activity: (c) => ({ title: "Activity plan", intro: `${names(c).council}. Fill this in first; then the National Enrollment Form (NEF) on the portal takes only minutes.`, blocks: [
    fill("Name of the activity", "Standing committee", "Date and time", "Place", "Activity coordinators (at most 3)", "Who it is for, and how many", "Partners"),
    head("Goal"), table([["What should be different afterwards?", 5], ["How will you measure it?", 5]], [], 1, 60),
    head("Programme"), table([["Time", 1.4], ["What", 5], ["Who", 2.6]], [], 7, 22),
    head("Tasks"), table([["Task", 5], ["Who", 2.4], ["By when", 1.6], ["Done", 1]], [["Permission of the college"], ["Room, sound and equipment"], ["Speakers invited and confirmed"], [`NEF sent, at least ${NEF_DAYS} days before (bylaws 16.3)`], ["Posters with the official logo, after the approval"], ["Registration, attendance list and feedback form"], ["Photos, with consent"], ["Receipts collected"], ["NRF sent, with photos and numbers"], ["Thank-you letters"]], 3, 20),
    head("Budget in PKR"), table([["What", 4], ["Planned", 1.6], ["Spent", 1.6], ["Receipt", 1.4]], [], 6, 20),
    head("What could go wrong"), table([["Risk", 4.5], ["What we do about it", 5.5]], [], 3, 30),
    note("Wait for the approval before you promote the activity (bylaws 16.4). Money is paid only for an approved NEF with an approved budget (bylaws 15.1.18).")] }),
  attendance: (c) => ({ title: "Attendance list", intro: names(c).council, blocks: [
    fill("Activity", "Date and place"), table([["No.", 0.8], ["Full name", 3.4], ["Membership ID, if you have one", 2.8], ["Year or field", 1.8], ["Signature", 2.2]], Array.from({ length: 40 }, (_, i) => [String(i + 1)]), 0, 22),
    text("This list proves who took part. We use it for the report of this activity and for certificates, and do not pass it on.")] }),
  feedback: (c) => ({ title: "Your feedback", intro: `${names(c).council}. You don't need to write your name.`, blocks: [
    fill("Activity", "Date"),
    table([["Please tick one box in each line", 5], ["Very good", 1.1], ["Good", 1.1], ["Fair", 1.1], ["Poor", 1.1]], ["The topic", "The speakers or trainers", "What I learned", "The organisation", "Time and place", "The activity as a whole"].map((t) => [t, "☐", "☐", "☐", "☐"]), 0, 26),
    head("What was the most useful part?"), table([["", 1]], [], 1, 62), head("What should we do better?"), table([["", 1]], [], 1, 62),
    head("Would you come again?"), text("☐ Yes     ☐ Maybe     ☐ No"), head("Which topic would you like next?"), table([["", 1]], [], 1, 40)] }),
  photos: (c) => ({ title: "Consent for photos and videos", intro: names(c).council, blocks: [
    fill("Activity", "Date and place"),
    text("We take photos and videos at this activity. We may use them in our reports and on the websites and social media of MSA-Pakistan and of this council."),
    text("You decide freely. If you say no, you can take part all the same. You can change your mind later by writing to [official email]; we then remove the picture from our own pages."),
    table([["Full name", 3.4], ["Yes", 0.8], ["No", 0.8], ["Phone or email", 2.8], ["Signature", 2.2]], Array.from({ length: 16 }, () => ["", "☐", "☐"]), 0, 24),
    note("Never photograph patients without the written consent of the patient and the permission of the hospital. For anyone under 18, a parent or guardian signs.")] }),
  receipt: (c) => ({ title: "Receipt for a cash fee", heading: false, blocks: ["Copy for the member", "Copy for the council"].flatMap((copy, i): WordBlock[] => [
    ...(i ? [{ kind: "space", lines: 1 } as WordBlock] : []), head(`Receipt for a membership fee. ${copy}`), text(names(c).council),
    fill("Receipt number", "Date", "Received from", "CNIC or membership ID", `Amount in PKR (the fee is ${FEE.toLocaleString("en-US")})`, "Amount in words"),
    table([[names(c).ci ? "Signature of the Coordinator" : "Signature of the LC President", 1], [names(c).ci ? "Signature of the person who keeps the money" : "Signature of the local VPF", 1], ["Stamp", 1]], [], 1, 54)]).concat(note(names(c).ci ? "Write the same number on both copies. Transfer the money by the 10th of the next month (Annex 1.14)." : "The LC President and the local VPF both sign and stamp (bylaws 6.19). Transfer the money by the 10th of the next month (Annex 1.14).")) }),
  handover: (c) => ({ title: "Handover report", intro: `${names(c).council}, term ${c.term}`, blocks: [
    fill("Handed over by", "Taken over by", "Date"),
    head("Where we stand"), table([["Point", 3.4], ["Today", 5]], ["Number of members", "Posts filled", "Activities held this term", "Money in the account, in PKR", "Money still to transfer or to be paid", "Status of the council, and since when", "NOC: date, and where it is kept"].map((t) => [t]), 0, 22),
    head("Open work"), table([["Work", 5], ["Deadline", 1.8], ["Who continues", 2.4]], [], 7, 22),
    head("What was handed over"), check("Work book and handover report", "Email account and social media; the passwords were changed together", "Membership list and receipts", "Account book, with the balance counted by both", "NOC and other papers of the college", "Open reports, NEFs and NRFs", "Contacts at the college, patrons and partners", "Equipment, banners and stamps"),
    head("What worked, and should stay"), table([["", 1]], [], 1, 70), head("What I would do differently"), table([["", 1]], [], 1, 70), head("People who helped us"), table([["Name", 3], ["Post", 3], ["Phone", 2]], [], 5, 22),
    note("Never write passwords in this report."), table([["Signature of the old " + names(c).post, 1], ["Signature of the new " + names(c).post, 1]], [], 1, 50)] }),

  answers: (c) => ({ title: "Questions and answers for Coordinators", intro: "The Coordinator's Toolkit of the bylaws (Annex 2.11). Only the layout is ours.", blocks: Array.from({ length: 33 }, (_, i) => c.clause(`A2.11.${i + 1}`)).filter(Boolean).flatMap((t) => {
    const at = t.search(/\n|(?<=\?) /), q = at < 0 ? t : t.slice(0, at), lines = at < 0 ? [] : t.slice(at + 1).split("\n");
    const out: WordBlock[] = [], points: string[] = [], end = () => { if (points.length) out.push(list(...points.splice(0))); };
    for (const l of lines) { const p = l.match(/^[a-z]\. ?(.+)/); if (p) points.push(p[1]); else { end(); if (l.trim()) out.push(text(l.replace(/\\$/, ""))); } }
    end();
    // Two paragraphs have no question mark: their first words are the heading.
    return q.length > 130 ? [head(q.slice(0, q.indexOf(" All ")) || q.slice(0, 60)), text(q.slice(Math.max(0, q.indexOf(" All ")) + 1)), ...out] : [head(q), ...out];
  }) }),
  drive: (c) => ({ title: "Membership drive, step by step", intro: `${names(c).council}. The rules carry their paragraph; the rest is our suggestion.`, blocks: [
    head("Three weeks before"), check("Choose two days when most classes are on campus.", "Ask the college for permission and a room (see the letter in this toolkit).", ...(names(c).ci ? [] : ["Put the drive and the orientation seminar in the calendar of events (bylaws 7.8.2)."]), "Share out the classes: two people for each year of study."),
    head("One week before"), check("Practise the slides \"Welcome to MSA-Pakistan\". They take five minutes.", "Post the text from \"Texts for social media and messages\".", "Ask class representatives for five minutes at the start or end of a lecture.", "Test the Membership Form on your own phone."),
    head("On the day"), check("Show what members do, not what the association is called.", "Let a member tell one story of their own.", "Promise nothing that you can't keep: no guaranteed exchange, post or certificate.", "Share the link to the Membership Form, and stay to help.", "Write down who is interested: name, year, phone.", "Give a receipt for every cash fee, with both signatures."),
    head("The week after"), check("Call or message everyone who was interested.", "Invite the new members to the next activity within two weeks.", "Transfer the fees by the 10th of the next month (Annex 1.14).", "Count: classes visited, interested, joined. Write it in the work book."),
    page, head("Answers to common questions"), table([["Question", 3.6], ["Answer", 6.4]], [
      ["What does it cost?", `PKR ${FEE.toLocaleString("en-US")} (bylaws 6.16).`],
      ["Who can join?", "Students of medicine and dentistry at a college that the PMDC recognises. Students of physiotherapy, nursing and pharmacy join as Observer Members (bylaws 6.2 to 6.10)."],
      ["What do I get?", "You take part in activities and training, can apply for opportunities, and get a membership letter and card."],
      ["I have no time.", "You choose what you join. One activity a term is a good start."],
      ["Is it political?", "No. MSA-Pakistan is independent and non-partisan (Constitution 2.1)."]])] }),
  posts: (c) => { const n = names(c); return { title: "Texts for social media and messages", intro: "Change what is marked. Use only the official LC/CI logo, and have designs approved by the VPPRC before you share them (bylaws 14.1, 14.2.1).", blocks: [
    head("Join us"), text(`You study to treat people. Would you also like to work for the health of a whole community?\n\n${n.council} is open for new members. Join our activities, learn beyond the classroom, and meet students from all over Pakistan.\n\nFee: PKR ${FEE.toLocaleString("en-US")}\nForm: [link]\nQuestions: [name, phone]`),
    head("Message to a class group"), text(`Assalam-o-Alaikum! Tomorrow at [time] we visit your class for five minutes to show what ${n.council} does. After that you can join with this form: [link]. Questions? Write to me. [Name]`),
    head("Reminder to someone who was interested"), text(`Hi [name], you left your number when we visited your class. Our next activity is [activity] on [date], and you are welcome to come. If you want to join before, here is the form: [link]. Shall I help you with it?`),
    head("Announcing an activity (only after the approval)"), text(`[Name of the activity]\n\n[One sentence: what people will learn or do.]\n\nDate: [date and time]\nPlace: [place]\nFor: [who]\nRegister: [link] by [date]`),
    head("After an activity"), text(`Thank you! [Number] students took part in [activity] on [date]. Together we [result in one sentence]. Thanks to [speakers, college, team].\n\nNext: [next activity, date]`),
    head("Call for officials"), text(`${n.council} looks for a new [post]. You [main task in one sentence].\n\nSend your CV, motivation letter and plan of action by [date] to [email], with copy to ebto@msapakistan.org and vpi@msapakistan.org. Questions: [name, phone]`),
    head("Welcome to a new member"), text(`Welcome to MSA-Pakistan, [name]! Your letter and card are on the portal. Our next meeting is on [date] in [place], and [name] will look after you there.`),
    head("Before you post"), check("The activity is approved.", "Names, date and place are correct.", "Everyone in the photo agreed, and no patient can be recognised.", "The logo is the official one.")] }; },
  host: (c) => ({ title: "Proposal to host the NGA", intro: `${names(c).council}. Use the Demand Document of the Executive Board for the numbers (Annex 6.4).`, blocks: [
    note("The call opens one month before the NGA. Send the proposal and business plan to the Executive Board at least two weeks before the NGA (Annex 6.2). The Executive Board decides (Annex 6.1, 6.3)."),
    fill("Host council", "College and city", "Proposed dates", "Head of the organizing team, phone", "Permission of the college, from whom"),
    head("Why us"), table([["", 1]], [], 1, 80),
    head("Place"), table([["What is needed", 4], ["What we offer", 4], ["Cost in PKR", 1.8]], ["Auditorium for the plenary", "Rooms for sessions, spacious, with chairs that can be moved", "Conference room", "Rooms for workshops before the NGA", "Stationery", "Places to stay, and for how many"].map((t) => [t]), 0, 30),
    head("Transport and events"), table([["What is needed", 4], ["Our plan", 4], ["Cost in PKR", 1.8]], ["To and from the places to stay", "To and from the social events", "Social dinner, day 1", "Fun event, day 2", "Farewell, day 3", "Activities fair, with the national VPA"].map((t) => [t]), 0, 28),
    head("The team"), table([["Task", 3], ["Who", 3], ["National official who supervises", 3.4]], [["Registration", "", "VPM"], ["Treasury", "", "VPF"], ["Public relations and invitation package", "", "VPPRC"], ["Merchandise", "", "Executive Board"], ["Rooms and transport", "", ""], ["Safety and first aid", "", ""]], 0, 22),
    head("Registration fees in PKR"), table([["Group", 5], ["Fee", 2], ["Expected number", 2]], ["General members", "Organizing committee", "Executive Board and Supervising Council", "Team of Officials", "Plenary team", "Alumni", "Guests"].map((t) => [t]), 0, 20),
    head("Budget in PKR"), table([["Income", 4], ["Amount", 1.6], ["Expense", 4], ["Amount", 1.6]], [["Registration fees", "", "Rooms and equipment"], ["Support of the college", "", "Food"], ["Sponsors, through the Executive Board", "", "Places to stay"], ["", "", "Transport"], ["", "", "Printing and stationery"], ["Total", "", "Total"]], 0, 22),
    head("What could be difficult, and our answer"), table([["Difficulty", 4.5], ["What we do", 5.5]], [], 5, 30), text("Annex 6.5 to 6.7.")] }),
};

/** The names of a council in the samples of the bylaws. */
function filled(c: ToolContext, t: string): string {
  return c.council ? t.replace(/\[(?:Your )?(?:Institute Name(?: here)?|Medical School Name)\]/g, c.council.institute) : t;
}
/** The sample letter breaks some sentences over two lines. */
const joined = (t: string) => t.split("\n").filter((l) => !/^SAMPLE |^\(NOC\)$/.test(l.trim())).reduce<string[]>((out, l) => { const last = out[out.length - 1]; if (last && last.length > 40 && !/[.,:]$/.test(last.trim())) out[out.length - 1] = `${last.trim()} ${l.trim()}`; else if (last && /emphasize that$/.test(last.trim())) out[out.length - 1] = `${last.trim()} ${l.trim()}`; else out.push(l); return out; }, []).join("\n\n");

function statusLetter(c: ToolContext): WordFile {
  const n = names(c), next = { coordinator: "Candidate LC", candidate: "Temporary LC", temporary: "Permanent LC", permanent: "" }[c.type];
  const proof: Record<WorkType, string[][]> = {
    coordinator: [["Coordinator Institute for at least one month", "Since [date]"], [`At least ${MIN_MEMBERS} registered members`, "[Number] members, list attached"], ["NOC signed by the head of the college", `Dated ${c.council?.noc ?? "[date]"}, attached`], [`At least 70% of the cabinet: ${MIN_POSTS} of ${COUNCIL_POST_IDS.length} posts`, "[Number] posts filled, list attached"]],
    candidate: [["Our part in MSA-Pakistan so far", "[Activities, meetings, NGA]"], ["Members, and the years they come from", "[Number] members of [years]"], ["Activities, trainings and exchanges", "[Number], list attached"], ["Fees and reports", "[All transferred and handed in until date]"], ["Work with other councils", "[Examples]"], ["Papers", "NOC, list of members, list of officials"]],
    temporary: [["One year as a Temporary LC", "Since [date of the NGA]"], ["Membership reports handed in on time", "[Dates of the reports]"], ["Financially sustainable", "[Balance, income and expenses; accounts attached]"], [`At least ${TERM_ACTIVITIES} activities, planned and held`, "[Number], list attached"], ["A team that can be replaced every year", "[Who takes over, from which years]"], ["Deadlines of Annexes 1 and 2 kept", "[Yes, or what was late and why]"]],
    permanent: [],
  };
  const rule = { coordinator: "Bylaws 7.2.1", candidate: "Bylaws 7.2.2 and 7.4.2. Due two weeks before the NGA (Annex 1.5)", temporary: "Bylaws 7.2.3. Due two weeks before the NGA (Annex 1.5)", permanent: "" }[c.type];
  return { title: `Application for ${next} status`, heading: false, blocks: [
    text("[Date]"), text("The Vice-President for Internal Affairs\nMSA-Pakistan, vpi@msapakistan.org"), text(`Subject: Application of ${n.council} for the status of ${next}`), text("Assalam-o-Alaikum,"),
    text(`${n.council}, now a ${KIND_FACTS[c.type].name}, applies for the status of ${next}. This is how we meet what the bylaws ask for:`), table([["Point", 4.4], ["Our proof", 5.6]], proof[c.type]),
    text(c.type === "coordinator" ? "We ask the Executive Board to approve our application." : "We ask the Executive Board to present our application at the National General Assembly. We are ready to answer questions in the plenary."),
    ...signed(c), note(rule + ". Delete this line before you send the letter.")] };
}

// ---------------------------------------------------------------- Sheets
const from = FIRST_ROW;
const monthsOf = (term: string) => Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(Number(term.slice(0, 4)), 9 + i, 1)).toISOString().slice(0, 10));
const HEALTH_DAYS: Array<[string, string, string]> = [["10-10", "World Mental Health Day", "SCOPH"], ["11-14", "World Diabetes Day", "SCOPH"], ["12-01", "World AIDS Day", "SCORA"], ["12-10", "Human Rights Day", "SCORP"], ["02-04", "World Cancer Day", "SCOPH"], ["03-08", "International Women's Day", "SCORA"], ["03-24", "World Tuberculosis Day", "SCOPH"], ["04-07", "World Health Day", "SCOPH"], ["04-25", "World Malaria Day", "SCOPH"], ["05-12", "International Nurses Day", "SCOME"], ["05-31", "World No Tobacco Day", "SCOPH"], ["06-14", "World Blood Donor Day", "SCOWA"], ["06-20", "World Refugee Day", "SCORP"], ["07-28", "World Hepatitis Day", "SCOPH"], ["08-19", "World Humanitarian Day", "SCORP"], ["09-10", "World Suicide Prevention Day", "SCOPH"], ["09-17", "World Patient Safety Day", "SCOME"], ["09-29", "World Heart Day", "SCOPH"]];

/** Every dated piece of work of the term, for the sheet and the calendar. */
export function deadlines(c: ToolContext): Array<{ id: string; day: string; title: string; who: string; how: string; rule: string }> {
  const ci = c.type === "coordinator", who = (id: string) => (ci ? "Coordinator" : id === "fees" || id === "money" ? "VPF" : id === "calendar" ? "VPI and VPA" : id === "members" ? "VPM, then President" : "President");
  const out = regularWork(c.type, c.term).map((r) => ({ id: r.id, day: r.due, title: r.title, who: who(r.id.split(":")[0]), how: r.how, rule: r.rule }));
  const name = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  monthsOf(c.term).forEach((m, i, all) => { if (i % 2 === 0) { const two = i ? [all[i - 2], all[i - 1]] : [`${m.slice(0, 4)}-08-01`, `${m.slice(0, 4)}-09-01`]; out.push({ id: `members:${m.slice(0, 7)}`, day: `${m.slice(0, 7)}-07`, title: `Hand in the membership report of ${name(two[0])} and ${name(two[1])}`, who: who("members"), how: "On the portal, under Reports. Every member as active, alumni or banned.", rule: "Bylaws 6.18, Annex 1.15" }); } });
  if (c.nga) {
    for (const t of ONCE) if (t.for.includes(c.type) && t.before !== undefined) out.push({ id: `${t.id}:${c.term}`, day: addDays(c.nga, -t.before), title: t.title, who: who(t.id), how: t.how, rule: t.rule });
    out.push({ id: `annual:${c.term}`, day: addDays(c.nga, -14), title: "Hand in the annual report", who: who("annual"), how: "On the portal, under Reports. Without it on time the council loses its vote at the NGA.", rule: "Annex 1.12 and 2.6" });
  }
  // The portal and the toolkit ask for nothing that was due before January 2027.
  return out.filter((d) => d.day >= FIRST_DAY).sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

export const SHEETS: Partial<Record<ToolId, (c: ToolContext) => SheetPage[]>> = {
  members: (c) => {
    const n = 300, end = from + n - 1, months = monthsOf(c.term), M = (k: string) => `Members!$${k}$${from}:$${k}$${end}`;
    return [
      { name: "Members", title: `Members of ${names(c).council}`, note: "One line for each member. The portal stays the official list; this one helps you with the fees. It holds personal details, so share it only with the officials who need it.", empty: n,
        columns: [{ label: "Full name", width: 28 }, { label: "Membership ID", width: 22 }, { label: "Field", width: 14, list: ["MBBS", "BDS", "DPT", "Nursing", "Pharmacy", "Other"] }, { label: "Year of study", width: 10, list: ["1st", "2nd", "3rd", "4th", "Final", "House job", "Graduate"] }, { label: "Phone", width: 16 }, { label: "Email", width: 28 }, { label: "Status", width: 12, list: ["Active", "Alumni", "Banned"] }, { label: "Fee paid on", width: 14, format: "date" }, { label: "Amount, PKR", width: 12, format: "money" }, { label: "How", width: 12, list: ["Cash", "Bank", "Online"] }, { label: "Receipt number", width: 14 }, { label: "Note", width: 24 }], rows: [] },
      { name: "Fees", title: "Fees to transfer, month by month", note: "Type only the white cells. A line turns red when a month is over its deadline and money is still with you. The green cells count from the sheet Members.",
        columns: [{ label: "Month", width: 16, format: "text", auto: true }, { label: "New payments", width: 12, format: "count", auto: true }, { label: "Received, PKR", width: 14, format: "money", auto: true }, { label: "Transfer by", width: 14, format: "date", auto: true }, { label: "Transferred, PKR", width: 16, format: "money" }, { label: "Transferred on", width: 15, format: "date" }, { label: "Bank receipt number", width: 20 }, { label: "Still with you, PKR", width: 16, format: "money", auto: true }], alarm: `AND($H${from}>0,$D${from}<TODAY())`,
        rows: [...months.map((m, i): Cell[] => { const r = from + i, a = day(m), b = day(months[i + 1] ?? `${Number(c.term.slice(0, 4)) + 1}-10-01`); return [new Date(m).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), { f: `COUNTIFS(${M("H")},">=${a}",${M("H")},"<${b}")`, v: 0 }, { f: `SUMIFS(${M("I")},${M("H")},">=${a}",${M("H")},"<${b}")`, v: 0 }, b + 9, null, null, null, { f: `C${r}-E${r}`, v: 0 }]; }),
          ["Whole term", { f: `SUM(B${from}:B${from + 11})`, v: 0 }, { f: `SUM(C${from}:C${from + 11})`, v: 0 }, null, { f: `SUM(E${from}:E${from + 11})`, v: 0 }, null, null, { f: `SUM(H${from}:H${from + 11})`, v: 0 }]] },
      { name: "Numbers", title: "Numbers for your reports", note: "These count by themselves from the sheet Members.", columns: [{ label: "What", width: 40, auto: true }, { label: "Number", width: 14, format: "count", auto: true }],
        rows: [...(["Active", "Alumni", "Banned"] as const).map((s): Cell[] => [`${s} members`, { f: `COUNTIF(${M("G")},"${s}")`, v: 0 }]), ...(["MBBS", "BDS", "DPT", "Nursing", "Pharmacy"] as const).map((s): Cell[] => [`${s} students, active`, { f: `COUNTIFS(${M("C")},"${s}",${M("G")},"Active")`, v: 0 }]), [`Still missing for ${MIN_MEMBERS} active members`, { f: `MAX(0,${MIN_MEMBERS}-B${from})`, v: MIN_MEMBERS }]] },
    ];
  },
  money: (c) => {
    const n = 400, end = from + n - 1, A = (k: string) => `Accounts!$${k}$${from}:$${k}$${end}`, INCOME = ["Membership fees", "Support of the college", "Money from MSA-Pakistan", "Event tickets", "Donations", "Other income"], COSTS = ["Fees transferred", "Activities", "Printing and design", "Travel", "Food and drinks", "Equipment", "NGA", "Other costs"];
    const months = monthsOf(c.term), start = `${Number(c.term.slice(0, 4)) + 1}-10-01`;
    return [
      { name: "Accounts", title: `Account book of ${names(c).council}`, note: "Write every payment on the day it happens, in PKR. Choose what it was for, so that the other sheets can add it up. Keep a receipt for each line.", empty: n,
        columns: [{ label: "Date", width: 13, format: "date" }, { label: "What for", width: 34 }, { label: "Category", width: 24, list: [...INCOME, ...COSTS] }, { label: "In", width: 12, format: "money" }, { label: "Out", width: 12, format: "money" }, { label: "Balance", width: 13, format: "money", auto: true }, { label: "Cash or bank", width: 12, list: ["Cash", "Bank"] }, { label: "Receipt number", width: 15 }, { label: "Activity", width: 24 }], rows: [["", "Balance at the start of the term", "", null, null, { f: `D${from}-E${from}`, v: 0 }]],
        fill: (r) => r > end ? [] : [null, null, null, null, null, { f: `IF(AND(D${r}="",E${r}=""),"",SUM(D$${from}:D${r})-SUM(E$${from}:E${r}))`, v: "" }] },
      { name: "Budget", title: `Budget ${c.term}`, note: "Type what you plan. The real numbers come from the account book.", columns: [{ label: "Category", width: 30, auto: true }, { label: "Kind", width: 12, auto: true }, { label: "Planned, PKR", width: 16, format: "money" }, { label: "Real, PKR", width: 16, format: "money", auto: true }, { label: "Left, PKR", width: 16, format: "money", auto: true }], alarm: `AND($B${from}="Out",$C${from}>0,$D${from}>$C${from})`,
        rows: [...INCOME.map((t): [string, string] => [t, "In"]), ...COSTS.map((t): [string, string] => [t, "Out"])].map(([t, k], i): Cell[] => { const r = from + i; return [t, k, null, { f: `SUMIFS(${A(k === "In" ? "D" : "E")},${A("C")},A${r})`, v: 0 }, { f: `C${r}-D${r}`, v: 0 }]; }).concat([["Income less costs", "", { f: `SUMIF(B${from}:B${from + 13},"In",C${from}:C${from + 13})-SUMIF(B${from}:B${from + 13},"Out",C${from}:C${from + 13})`, v: 0 }, { f: `SUMIF(B${from}:B${from + 13},"In",D${from}:D${from + 13})-SUMIF(B${from}:B${from + 13},"Out",D${from}:D${from + 13})`, v: 0 }, null]]) },
      { name: "Two-month report", title: "Report for the national VPF", note: names(c).ci ? "The bylaws ask only Local Councils for this report. Use it for your own overview." : "Send it to vpf@msapakistan.org every two months, with the receipts (bylaws 11.8.11). The bylaws name no day; send it together with the membership report.", columns: [{ label: "Months", width: 30, auto: true }, { label: "Income, PKR", width: 16, format: "money", auto: true }, { label: "Costs, PKR", width: 16, format: "money", auto: true }, { label: "Balance at the end, PKR", width: 20, format: "money", auto: true }, { label: "Sent on", width: 14, format: "date" }, { label: "Note", width: 34 }],
        rows: [0, 2, 4, 6, 8, 10].map((i): Cell[] => { const a = day(months[i]), b = day(months[i + 2] ?? start), label = [months[i], months[i + 1]].map((m) => new Date(m).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })).join(" and "), sum = (k: string, lo: string) => `SUMIFS(${A(k)},${lo}${A("A")},"<${b}")`; return [label, { f: sum("D", `${A("A")},">=${a}",`), v: 0 }, { f: sum("E", `${A("A")},">=${a}",`), v: 0 }, { f: `Accounts!$D$${from}-Accounts!$E$${from}+SUMIFS(Accounts!$D$${from + 1}:$D$${end},Accounts!$A$${from + 1}:$A$${end},"<${b}")-SUMIFS(Accounts!$E$${from + 1}:$E$${end},Accounts!$A$${from + 1}:$A$${end},"<${b}")`, v: 0 }, null, null]; }) },
    ];
  },
  activities: (c) => {
    const n = 60, end = from + n - 1, A = (k: string) => `Activities!$${k}$${from}:$${k}$${end}`, year = Number(c.term.slice(0, 4));
    return [
      { name: "Activities", title: `Activities of ${names(c).council}, ${c.term}`, note: `Type the date, and the last day for the NEF appears: ${NEF_DAYS} days before (bylaws 16.3). A line turns red when that day has passed and no NEF was sent.`, empty: n, alarm: `AND($D${from}<>"",$E${from}<TODAY(),$F${from}="",$I${from}<>"Cancelled")`,
        columns: [{ label: "Activity", width: 32 }, { label: "Committee", width: 17, list: COMMITTEES }, { label: "Coordinators (at most 3)", width: 26 }, { label: "Date", width: 13, format: "date" }, { label: "NEF by", width: 13, format: "date", auto: true }, { label: "NEF sent on", width: 13, format: "date" }, { label: "Approved on", width: 13, format: "date" }, { label: "NRF sent on", width: 13, format: "date" }, { label: "Stage", width: 13, list: ["Idea", "Planned", "Approved", "Held", "Reported", "Cancelled"] }, { label: "Participants", width: 12, format: "count" }, { label: "Cost, PKR", width: 12, format: "money" }], rows: [],
        fill: (r) => [null, null, null, null, { f: `IF(D${r}="","",D${r}-${NEF_DAYS})`, v: "" }] },
      { name: "By committee", title: "Activities by committee", note: c.type === "temporary" ? `To become Permanent you need at least ${TERM_ACTIVITIES} activities, planned and held (bylaws 7.2.3).` : "Held and reported activities count. Try to reach every committee once.", columns: [{ label: "Committee", width: 24, auto: true }, { label: "All", width: 10, format: "count", auto: true }, { label: "Held", width: 10, format: "count", auto: true }, { label: "Participants", width: 14, format: "count", auto: true }, { label: "Cost, PKR", width: 14, format: "money", auto: true }],
        rows: [...COMMITTEES.map((t, i): Cell[] => { const r = from + i; return [t, { f: `COUNTIF(${A("B")},A${r})`, v: 0 }, { f: `COUNTIFS(${A("B")},A${r},${A("I")},"Held")+COUNTIFS(${A("B")},A${r},${A("I")},"Reported")`, v: 0 }, { f: `SUMIFS(${A("J")},${A("B")},A${r})`, v: 0 }, { f: `SUMIFS(${A("K")},${A("B")},A${r})`, v: 0 }]; }), ["All together", ...["B", "C", "D", "E"].map((k): Cell => ({ f: `SUM(${k}${from}:${k}${from + COMMITTEES.length - 1})`, v: 0 }))]] },
      { name: "Health days", title: "World days that suit an activity", note: `Ideas, not duties. The last column shows by when the NEF must be in.`, columns: [{ label: "Day", width: 15, format: "date", auto: true }, { label: "What", width: 36, auto: true }, { label: "Could suit", width: 14, auto: true }, { label: "NEF by", width: 15, format: "date", auto: true }, { label: "Our idea", width: 44 }],
        rows: HEALTH_DAYS.map(([d, t, s], i): Cell[] => { const at = day(`${Number(d.slice(0, 2)) >= 10 ? year : year + 1}-${d}`); return [at, t, s, { f: `A${from + i}-${NEF_DAYS}`, v: at - NEF_DAYS }, null]; }) },
    ];
  },
  deadlines: (c) => { const rows = deadlines(c); return [{ name: "Deadlines", title: `Deadlines of ${names(c).council}, ${c.term}`, note: `${c.nga ? `The NGA is on ${showPartialDate(c.nga)}.` : "The dates before the NGA are added once the date of the NGA is set; download the sheet again then."} A line turns red when its day has passed and "Done on" is empty. Mark the work on the portal too.`, alarm: `AND($A${from}<TODAY(),$F${from}="")`,
    columns: [{ label: "Due", width: 14, format: "date", auto: true }, { label: "Work", width: 44 }, { label: "Who", width: 20 }, { label: "How", width: 58 }, { label: "Rule", width: 24 }, { label: "Done on", width: 14, format: "date" }], rows: rows.map((r) => [day(r.day), r.title, r.who, r.how, r.rule, null]) }]; },
  interviews: () => {
    const Q = ["Why do you want this post?", "What do you know about MSA-Pakistan and about this post?", "Tell us about something you organised. What was your part?", "What would you do in your first two months?", "A teammate does not do their share. What do you do?", "How do you keep time for this work during exams?"], people = 10;
    const rows: Cell[][] = Array.from({ length: people }, (_, i) => { const r = from + i; return [null, null, null, null, null, null, { f: `IF(COUNT(C${r}:F${r})=0,"",AVERAGE(C${r}:F${r}))`, v: "" }, { f: `IF(G${r}="","",RANK(G${r},G$${from}:G$${from + people - 1}))`, v: "" }, null]; });
    return [
      { name: "Result", title: "Interview scores", note: `Each interviewer adds up the points for the questions on their own sheet "Questions" and writes the total here. ${Q.length} questions with 0 to 5 points make ${Q.length * 5} at most.`, columns: [{ label: "Candidate", width: 26 }, { label: "Post", width: 26 }, { label: "Interviewer 1", width: 13, format: "score" }, { label: "Interviewer 2", width: 13, format: "score" }, { label: "Interviewer 3", width: 13, format: "score" }, { label: "Interviewer 4", width: 13, format: "score" }, { label: "Average", width: 11, format: "score", auto: true }, { label: "Place", width: 9, format: "count", auto: true }, { label: "Decision and reason", width: 34 }], rows },
      { name: "Questions", title: "Questions and points of one interviewer", note: "The national Executive Board sets the standard questions (bylaws 7.6.9). Put them in place of these, which are only examples. Give 0 to 5 points, the same questions for everyone. One copy of this sheet for each interviewer.", columns: [{ label: "Question", width: 50 }, ...Array.from({ length: 8 }, (_, i) => ({ label: `Candidate ${i + 1}`, width: 12, format: "score" as const, list: ["0", "1", "2", "3", "4", "5"] }))],
        rows: [...Q.map((q): Cell[] => [q]), [], [], ["Total", ...Array.from({ length: 8 }, (_, i): Cell => ({ f: `SUM(${col(i + 1)}${from}:${col(i + 1)}${from + Q.length + 1})`, v: 0 }))]] },
    ];
  },
};

// ---------------------------------------------------------------- Slides
export const SLIDES: Partial<Record<ToolId, (c: ToolContext) => Slide[]>> = {
  manual: (c) => introManual(c.type),
  welcome: (c) => { const n = names(c); return [
    { layout: "cover", look: "navy", title: "Welcome to MSA-Pakistan", lead: `${n.council}\n[Your name and post], [date]`, notes: "Say who you are and which year you are in. Ask: who of you has organised something outside the classroom? Half a minute." },
    { title: "Who we are", lead: "The Medical Students' Association of Pakistan, founded in May 2023.", across: 3, cards: [["Independent", "Not-for-profit, non-governmental and non-partisan."], ["For health students", "Medicine, dentistry, pharmacy, physiotherapy, nursing and allied health."], ["Run by students", "Councils in colleges, and a national team that members elect every year."]], notes: "Constitution 2.1 and Annex 2.11.7. Don't read the slide. Say one sentence about why you joined. One minute." },
    { layout: "pillars", title: "Seven fields, one of them is yours", cards: FIELDS.map(([t, s]) => [s, t]), notes: "Ask who is interested in which field. Name one activity of your council for the field with the most hands. One minute." },
    { look: "teal", title: "What you can do as a member", across: 2, cards: [["Take part", "Activities, workshops and campaigns at our college and in others."], ["Learn", "Training in leadership, research and teamwork, beyond the syllabus."], ["Go further", "Apply for national opportunities and exchanges when calls open."], ["Lead", "Coordinate an activity, or apply for a post in our team."]], notes: "Tell one true story of a member of your council. Promise nothing that is not certain: exchanges and posts have their own selection. One minute." },
    { look: "navy", title: n.ci ? "Be one of the first" : "What our council does", lead: n.ci ? `At least ${MIN_MEMBERS} members make it possible to start a Local Council here.` : undefined, across: 3, cards: n.ci ? [["Found it", "You decide what the council of our college will look like."], ["Build it", `We need people for ${COUNCIL_POST_IDS.length} posts.`], ["Next step", "[Our first activity, date]"]] : [["[Activity 1]", "[What it was, and how many took part]"], ["[Activity 2]", "[What it was, and how many took part]"], ["Next", "[Our next activity, date and place]"]], notes: "Replace the marked words, and add your own photos if the people in them agreed. Half a minute." },
    { look: "night", title: "Join in four steps", across: 2, numbered: true, cards: [["Fill in the form", "Scan the code on the next slide."], [`Pay the fee: PKR ${FEE.toLocaleString("en-US")}`, "You get a receipt."], ["Get your letter and card", "From the National Office, on the portal."], ["Come to our next meeting", "[Date and place]"]], notes: `The fee is set in bylaws 6.16. Students of medicine and dentistry become full members; physiotherapy, nursing and pharmacy students are Observer Members. Stay after the slides to help with the form. One minute.` },
    { layout: "split", look: "teal", picture: "qr", title: "Join us today", lead: "Scan the code to open the membership form.", cards: [["Questions?", "Ask {name}, [phone]."]], notes: "Leave this slide on until everyone has opened the form." },
    { layout: "cover", look: "teal", title: "Your questions?", lead: `[Name, phone]\n[Instagram of the council]\nmsapakistan.org`, notes: "Leave this slide on while people fill in the form. Write down who is interested, and call them within a week." },
  ]; },
  college: (c) => { const n = names(c); return [
    { layout: "cover", look: "navy", title: c.council ? "MSA-Pakistan at our college" : "MSA-Pakistan at [College]", lead: `For the meeting with the Principal and the faculty\n${n.head}, [date]`, notes: "Be early, bring printed copies and the text of the NOC. Keep to ten minutes, and leave time for questions." },
    { title: "Who we are", lead: "The Medical Students' Association of Pakistan, founded in May 2023.", across: 3, cards: [["Independent", "Not-for-profit, non-governmental and non-partisan."], ["For health students", "Medicine, dentistry, pharmacy, physiotherapy, nursing and allied health."], ["In many colleges", "[Names of colleges near us that take part]"]], notes: "Annex 2.11.17 advises to name the colleges that already take part. Ask the national VPI for the present list." },
    { look: "teal", title: "What students gain", across: 2, cards: [["Skills", "Leadership, teamwork, communication and research."], ["Public health in practice", "Campaigns and screening for the community around us."], ["A network", "Students and officials of colleges all over Pakistan."], ["A record", "Certificates and reports that show what they did."]], notes: "Give one example for each point that fits this college." },
    { layout: "pillars", title: "What we do", lead: "Seven fields of work. The college agrees to each activity before it happens.", cards: FIELDS.map(([t, s]) => [s, t]), notes: "Point to the field that is closest to the interests of the person you are speaking to." },
    { look: "night", title: "How we are run", across: 2, cards: [["Written rules", "A Constitution and Bylaws, which everyone in office follows."], ["Open accounts", "Receipts for every payment, and regular reports to the national team."], ["Approval first", `Every activity is approved by the national team, ${NEF_DAYS} days or more before.`], ["A safe place", "A way to report concerns in confidence."]], notes: "Administrations often ask who is responsible. Name yourself, your patron if you have one, and the national VPI, vpi@msapakistan.org." },
    { title: "What we ask for", across: 2, numbered: true, cards: [["A No Objection Certificate", "Signed by the head of the college, on its letterhead. We brought a sample."], ["A room now and then", "For meetings and activities, after asking each time."], ["A teacher who advises us", "As our patron, as a volunteer."], ["A contact in the administration", "So that we always ask the right person."]], notes: "Ask for the NOC first. If something has to be changed in the text, note it and ask the national VPI." },
    { look: "teal", title: "What the college can count on", across: 3, cards: [["A report", "After every activity, with numbers and photos."], ["One contact", `[Name, phone], ${n.post}.`], ["Respect for studies", "No activities during exams, and none without permission."]], notes: "Promise only what your team can keep." },
    { layout: "cover", look: "teal", title: "Thank you", lead: `Next step: the NOC by [date]\n[Name, phone, official email]`, notes: "Agree on a date before you leave. Send a thank-you message the same day." },
  ]; },
};
