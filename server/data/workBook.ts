/** The words of the work books for LC Presidents and Coordinators. Every rule is from the bylaws in force and carries its paragraph; advice is marked as advice. */
import { ONCE, conditionsOf, KIND_FACTS, MAX_DEBT, MIN_MEMBERS, MIN_POSTS, regularWork, TERM_ACTIVITIES, WORK_TYPES, type WorkFacts, type WorkType } from "@shared/councilWork";
import { COUNCIL_POST_IDS, COUNCIL_POSTS, POST_DUTIES } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { addDays } from "@shared/departures";
import { NEF_DAYS } from "@shared/activityForms";
import { pkr, PRESIDENT_LIMIT, VPF_LIMIT } from "@shared/funding";

export type Column = { label: string; width: number };
export type Block =
  | { kind: "text" | "head" | "note" | "letter"; text: string }
  | { kind: "list" | "check"; items: string[] }
  | { kind: "table"; columns: Column[]; rows: string[][]; /** A column to colour, such as the reader's own council. */ mark?: number }
  /** A table to write in; `first` prints the first column. */
  | { kind: "sheet"; columns: Column[]; rows: number; first?: string[]; /** What the second column already holds; it can be typed over. */ values?: string[]; tall?: number; /** Every row is needed; otherwise empty rows that would start a new page are left out. */ exact?: boolean }
  /** Lines to write on, each with its label. */
  | { kind: "fill"; fields: string[]; half?: boolean }
  | { kind: "box"; label: string; height: number }
  /** A paragraph of the annexes as it stands in the bylaws today. */
  | { kind: "clause"; id: string }
  | { kind: "month"; title: string; items: string[] }
  | { kind: "page" };
export type Chapter = { title: string; lead: string; blocks: Block[] };
export type BookContext = { type: WorkType; term: string; nga: string | null; council: { name: string; institute: string; code: string; head: string; facts: WorkFacts; holders: Record<string, string> } | null };

const text = (t: string): Block => ({ kind: "text", text: t }), head = (t: string): Block => ({ kind: "head", text: t }), note = (t: string): Block => ({ kind: "note", text: t });
const list = (...items: string[]): Block => ({ kind: "list", items }), check = (...items: string[]): Block => ({ kind: "check", items }), page: Block = { kind: "page" };
const fill = (...fields: string[]): Block => ({ kind: "fill", fields, half: true }), lines = (...fields: string[]): Block => ({ kind: "fill", fields });
const table = (columns: Array<[string, number]>, rows: string[][], mark?: number): Block => ({ kind: "table", columns: columns.map(([label, width]) => ({ label, width })), rows, mark });
const sheet = (columns: Array<[string, number]>, rows: number, o: { first?: string[]; values?: string[]; tall?: number; /** Every row is needed; otherwise empty rows that would start a new page are left out. */ exact?: boolean } = {}): Block => ({ kind: "sheet", columns: columns.map(([label, width]) => ({ label, width })), rows, ...o });
const box = (label: string, height: number): Block => ({ kind: "box", label, height });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function workBook(c: BookContext): Chapter[] {
  const { type, term, nga } = c, ci = type === "coordinator", votes = type === "permanent" || type === "temporary", kind = KIND_FACTS[type];
  const head1 = ci ? "Coordinator" : "LC President", unit = ci ? "institute" : "council", article = ci ? "a Coordinator Institute" : `a ${kind.name}`;
  const before = (days: number) => (nga ? showPartialDate(addDays(nga, -days)) : days ? `${days / 7} weeks before the NGA` : "At the NGA");
  const out: Chapter[] = [];
  const add = (title: string, lead: string, blocks: Array<Block | false>) => out.push({ title, lead, blocks: blocks.filter((b): b is Block => b !== false) });

  add(`Your ${unit} at a glance`, `Who you are in MSA-Pakistan, and what ${article} may do.`, [
    c.council
      ? table([["Your " + unit, 3], ["", 6]], [["Name", c.council.name], ["Institute", c.council.institute], [head1, c.council.head || "Not recorded yet"], ["Members on the portal", String(c.council.facts.members)], ["Posts filled", `${c.council.facts.filled} of ${COUNCIL_POST_IDS.length}`]])
      : fill(`Name of the ${unit}`, "Institute", head1, "Official email address", "Term", "Status since"),
    head("The four kinds of council"),
    text("Every council has one of four statuses. The coloured column is yours."),
    table([["", 2.3], ...WORK_TYPES.map((t): [string, number] => [KIND_FACTS[t].name, 2.2])], [
      ["Vote in plenary sessions", ...WORK_TYPES.map((t) => KIND_FACTS[t].plenary)],
      ["Votes in elections", ...WORK_TYPES.map((t) => KIND_FACTS[t].elections)],
      ["Vote of no confidence", ...WORK_TYPES.map((t) => KIND_FACTS[t].noConfidence)],
      ["May propose bylaw changes", ...WORK_TYPES.map((t) => KIND_FACTS[t].proposals)],
      ["Deducted for national costs, at most", ...WORK_TYPES.map((t) => pkr(KIND_FACTS[t].deduction))],
      ["Next step", ...WORK_TYPES.map((t) => KIND_FACTS[t].next)],
    ], WORK_TYPES.indexOf(type) + 1),
    text("Bylaws 7.2, 8.7.1, 8.7.2, 11.13.8, 15.1.12 to 15.1.14 and 17.2.1."),
    note({
      permanent: "You have every right a council can have. This book helps you to keep it: reports and fees on time, a full team, steady activities, and a good handover.",
      temporary: "You already vote like a Permanent LC. Your task this year is to prove that your council lasts: reports on time, sound finances, at least four activities, and a team that renews itself.",
      candidate: "You are a Local Council now, but the NGA still has to confirm you. Your task is to win two thirds of its votes, by showing reports, fees, activities and a working team.",
      coordinator: "You are the most important person for MSA-Pakistan in your college. Your task is to introduce it, gather members, and lead your institute to become a Local Council.",
    }[type]),
    head("How to use this book"),
    list("Print it, or type in the boxes and save the file. Pass the filled book to your successor.", `Tick work on the "Work and Toolkit" page of the portal too, so that your whole board sees it.`, "If this book and the bylaws in brackets ever differ, the bylaws count."),
  ]);

  add("Your first 30 days", "Start with these. Tick each one when it is done.", ci ? [
    head("Week 1"), check("Sign in to the portal and change your password.", "Get your official email address from the national VPI (Annex 2.11.4).", "Read the bylaws: article 7 and Annex 2 first.", "Save the contacts of chapter 3."),
    head("Week 2"), check("Choose your team of two members, and email the list to vpi@msapakistan.org, copy to ebto@msapakistan.org. This is due two weeks after your appointment (Annex 2.9).", "Agree who does what in the team.", "Open an Instagram or Facebook page for your institute, with the official LC/CI logo from the VPPRC."),
    head("Week 3"), check("Visit the first classes with a five-minute presentation.", "Speak to a teacher who is likely to support you.", "Start the list of interested students."),
    head("Week 4"), check("Hand in the first memberships and fees (chapter 5).", "Ask the college about its No Objection Certificate (chapter 10).", "Plan your first activity with the national VPA (chapter 6)."),
    head("My goals for this term"), box("Three things I want to reach, and how I will know", 120),
  ] : [
    head("Week 1"), check("Sign in to the portal and change your password.", "Take over the handover file, the email account and the social media of the council.", "Read the bylaws: articles 7, 8.7, 15 and 16, and Annexes 1 and 2.", "Write to the national VPI, and save the contacts of chapter 3."),
    head("Week 2"), check("Check which posts are free, and open the calls (chapter 4).", "Check with the national VPF what the council still owes.", "Check the membership list with your VPM."),
    head("Week 3"), check("Hold the first meeting of your board: goals, tasks, meeting days.", "Name one or two people for the Local Supervising Council (bylaws 7.9).", "Meet the head of the college or the patron, and check that the NOC is on file."),
    head("Week 4"), check("Fill in the calendar of events for the next two months (bylaws 7.8).", "Plan the membership drive and the orientation seminar.", "Hand in what is due: see the calendar in chapter 8."),
    head("My goals for this term"), box("Three things I want to reach, and how I will know", 120),
  ]);

  add("Your role and who to ask", `What ${ci ? "a Coordinator" : "an LC President"} does, and who can help.`, [
    head("Your duties"),
    ci ? list("Introduce MSA-Pakistan and its opportunities in your institute.", "Gather members, and send their details and fees to the Executive Board.", "Work towards a Local Council in your college.", "Involve your faculty and administration.", "Make MSA-Pakistan's events known.", "Approve members of your college who apply for opportunities.", "Report to the national officials when they ask (bylaws 7.7.2).")
      : list("Lead the council and keep it growing and sustainable (bylaws 7.7.3).", "See that every report and fee is on time (bylaws 7.7.3).", "Recruit the local officials, and interview them with the national officials (bylaws 7.6).", "Sign and stamp each cash receipt for a membership fee together with your VPF (bylaws 6.19).", "Be the channel for everything official between your council and others (bylaws 7.7.7).", "Lead the delegation at the NGA, or name the Head of Delegation (bylaws 8.1.15).", "Report to the national officials when they ask, and keep good relations with them and the other councils (bylaws 7.7.2, 7.7.4)."),
    text(ci ? "Annex 2.11.2 and bylaws 7.7." : "You are an official of MSA-Pakistan and bound by its bylaws (bylaws 7.7.1)."),
    ci && head("Answering in time"), ci && list("Answer emails of the Executive Board within 3 working days; after that a warning can follow.", "Answer emails marked URGENT or URG within 24 hours.", "Missing two meetings leads to a warning. Someone who still does not respond is removed two weeks later.", "Copy president@msapakistan.org and vpe@msapakistan.org when you write to people outside MSA-Pakistan."), ci && text("Annex 2.11.3."),
    head("You can lose the office for"),
    list("Fraud, or a criminal offence", "Not doing your duties for 3 months without a valid reason", "Being unable to work for more than 2 months without telling the Executive Board and the Supervising Council", "Breaking the bylaws, or working against decisions of the national officials", "Refusing to report or to communicate", "A vote of no confidence with two thirds"),
    text("The Supervising Council decides (bylaws 7.7.5). If you can't go on, resign in time: in the portal under Resignations and Removals, with at least two weeks' notice (bylaws 11.12.1)."),
    head("How MSA-Pakistan works"),
    table([["Body", 2.4], ["What it does", 6]], [["National General Assembly", "The highest body. Meets once a year, elects the national officials, changes the bylaws and decides on the status of councils."], ["Supervising Council", "Oversees everyone in office, and can suspend or remove officials."], ["Executive Board", "The President and the Vice-Presidents. Runs the association."], ["Team of Officials", "Seven national officers, one for each field of work."], ["Local Councils and Coordinator Institutes", "You: the association in each college."]]),
    head("Who to ask for what"),
    table([["Question", 4.2], ["Office", 3], ["Email", 3.2]], [["Council matters, status, conflicts, elections of your team", "National VPI", "vpi@msapakistan.org"], ["Members, lists, letters, cards, certificates", "National VPM", "vpm@msapakistan.org"], ["Fees, budgets, receipts", "National VPF", "vpf@msapakistan.org"], ["Activities, NEF and NRF", "National VPA", "Through the portal"], ["Partners outside MSA-Pakistan", "National VPE", "vpe@msapakistan.org"], ["Logos, designs, publications", "National VPPRC", "Through the portal"], ["All national officials together", "EBTO", "ebto@msapakistan.org"], ["Complaints about national officials", "First the VPI, then SupCo", "supco@msapakistan.org"], ["Delegation and votes at the NGA", "CCC", "ccc@msapakistan.org"]]),
    sheet([["My contacts this term", 3], ["Name", 3.4], ["Phone", 2.6]], 9, { first: ["National VPI", "National VPM", "National VPF", "National VPA", "Head of the college", "Patron", "Student affairs", "Nearest LC", "Emergency"] }),
  ]);

  add("Your team", ci ? "Two people first, then a full cabinet." : "Fifteen posts, how to fill them, and how to keep them active.", [
    ci && head("The Coordinator's team"),
    ci && list("At least two members, chosen within two weeks after your appointment.", "Preferably from other years of study, so that exams do not stop everyone at once.", "An assistant can stand in for you at meetings, and can take over as Coordinator if the Executive Board approves.", "You keep them informed: the national Coordinators' groups are for Coordinators only.", "To remove an assistant, email the Executive Board with the reason and proof first."),
    ci && text("Annex 2.9 and 2.11.8 to 2.11.14."),
    ci && sheet([["Assistant", 2.6], ["Year", 1], ["Phone", 2], ["Email", 3]], 4),
    ci && head("The cabinet you are building"),
    ci && text(`A Candidate LC needs the full structure, with at least 70% of the posts filled: ${MIN_POSTS} of ${COUNCIL_POST_IDS.length} (bylaws 7.2.1).`),
    table([["Post", 3.3], ["What it does", 6]], COUNCIL_POST_IDS.map((p) => [COUNCIL_POSTS[p], POST_DUTIES[p]])),
    page,
    head(`Our ${ci ? "future cabinet" : "board and officials"}, ${term}`),
    c.council ? text(Object.keys(c.council.holders).length ? "Names as the portal has them today. Write changes beside them." : "The portal has no names of your officials yet.") : false,
    sheet([["Post", 4], ["Name", 3.2], ["Phone", 2.3], ["Since", 1.4]], COUNCIL_POST_IDS.length, { first: COUNCIL_POST_IDS.map((p) => COUNCIL_POSTS[p]), values: c.council ? COUNCIL_POST_IDS.map((p) => c.council!.holders[p] ?? "") : undefined }),
    head("Filling a free post"),
    check("Open the call on the council's social media.", "Ask for a CV, a motivation letter and a plan of action, by email to you, with copy to ebto@msapakistan.org and vpi@msapakistan.org.", "The national VPI sets the interview dates.", "Interview together with the national official of the same post. Everyone scores the same questions on the scoring sheet.", "Decide together, and tell everyone who applied."),
    text("Bylaws 7.6.5 to 7.6.11."),
    !ci && head("When an official is not active"),
    !ci && text("After one month without work and without a valid reason, an official other than the President can lose the post. Follow these steps:"),
    !ci && check("Talk to the person first. This is advice, not a rule.", "Send a written warning at least seven days before, and give the chance to explain (chapter 14 has a text).", "Ask for the removal in the portal, under Resignations and Removals.", "Open the post again."),
    !ci && text("Bylaws 7.6.12 to 7.6.14."),
    !ci && head("Your Local Supervising Council"),
    !ci && text("One or two people, preferably former LC Presidents or experienced officials. They guide and oversee the board and hold no other post in it (bylaws 7.9)."),
    !ci && sheet([["Name", 3], ["Former post", 3], ["Phone", 2.4]], 2),
    page, head("Meeting of the team"), text("Copy this page for every meeting."),
    fill("Date", "Place or link", "Present", "Absent"), box("What was discussed", 70), sheet([["Decision or task", 5], ["Who", 2], ["By when", 1.6]], 5),
  ]);

  add("Members and fees", "Who can join, what it costs, and what you send in.", [
    head("Who can join"),
    list("Students of MBBS and BDS at a college recognised by the PMDC, with full recognition.", "Students of DPT, Nursing (Generic) and Pharmacy at an institute recognised by the HEC. They are Observer Members: they take part, but do not vote or stand for national office.", "Nobody is represented against their will.", "A member may not organise activities for a similar organization with a conflict of interest."),
    text("Bylaws 6.2 to 6.10, 6.25.4 and 6.25.5."),
    head("From interest to membership"),
    check("The student fills in the Membership Form on the portal.", "The student pays the fee of PKR 1,000 (bylaws 6.16).", `For cash, ${ci ? "you sign and stamp the receipt, together with the person who keeps the money" : "you and your VPF both sign and stamp the receipt"} (bylaws 6.19).`, "You transfer the fee to the account that the national President names.", "You email the bank receipt to vpm@msapakistan.org, copy to vpf@msapakistan.org and president@msapakistan.org (bylaws 6.20).", "The National Office approves the member, who then gets the letter and card."),
    note(`Transfer the fees by the 10th of every month (Annex 1.14). ${ci ? "No membership money stays with you, also not for promotion; ask the VPA and VPF for a budget instead (Annex 2.11.22). " : ""}A membership report is not accepted until the money has arrived (bylaws 15.1.11).`),
    head("The membership report, every two months"),
    list("It lists each member as active, alumni or banned (bylaws 6.18).", "Hand it in on the portal, under Reports, in the first seven days of October, December, February, April, June and August (Annex 1.15).", ci ? "You write it and hand it in." : "Your VPM can write the draft; you hand it in.", "Three missed reports in a row cost the voting rights at the NGA (Annex 2.6)."),
    head("If the rules are not followed"),
    text("The Executive Board can hold back approval of activities, certificates and opportunities for the members of your " + unit + " (bylaws 6.22)."),
    page,
    head("Fee transfers, month by month"),
    sheet([["Due", 1.9], ["New members", 1.5], ["Amount in PKR", 1.8], ["Sent on", 1.5], ["Receipt number", 2.2]], 12, { first: regularWork("coordinator", term).map((r) => showPartialDate(r.due)) }),
    head("Cash receipts"),
    sheet([["Date", 1.4], ["Member", 3], ["Amount", 1.4], ["Receipt", 1.4], ["Signed by both", 1.6]], 12),
    page,
    head("Membership drive"),
    check("Ask the college for a date, a room and permission.", "Prepare a five-minute presentation, and have it approved if it is not the official one.", "Visit every class of every year.", "Show what members do: activities, exchanges, training, the NGA.", "Share the link to the Membership Form and help people to fill it in.", "Call everyone who showed interest within a week."),
    sheet([["Class or year", 2], ["Date", 1.4], ["Who presents", 2.4], ["Interested", 1.3], ["Joined", 1.3]], 8),
  ]);

  add("Activities", "From an idea to a certificate, in seven steps.", [
    table([["Step", 0.9], ["What", 5.2], ["When", 2.8], ["Bylaws", 1.1]], [
      ["1", "Plan the activity with the officer of the standing committee. At most 3 activity coordinators.", "Early", "16.5"],
      ["2", `Send the National Enrollment Form (NEF) on the portal. ${ci ? "You send it for your institute." : "Your VPA sends it."}`, `At least ${NEF_DAYS} days before the start`, "16.1, 16.3"],
      ["3", "If you need money, write the budget into the NEF. The national VPF and the President approve it.", "With the NEF", "15.1.18"],
      ["4", "Wait for the approval. Do not promote the activity before it.", `The VPA answers within ${NEF_DAYS} days`, "16.4, 11.5.15"],
      ["5", "Hold the activity. Keep attendance, photos and receipts.", "", ""],
      ["6", "Send the National Report Form (NRF) on the portal.", "Right after, and in the same term", "16.11, 16.13"],
      ["7", "Certificates are issued to the activity coordinators.", "After the report", "16.10"],
    ]),
    head("What counts as what"),
    table([["Level", 1.6], ["Meaning", 7]], [["Local", "Coordinators of one council, or two councils together"], ["National", "Three or more councils with the national official on board, or with a national official as coordinator"], ["Regional", "Together with an organization in the same region"], ["International", "Together with an organization of another region"]]),
    text("Bylaws 16.6 to 16.9."),
    ci && note("You can hold activities before you have an NOC, but for each one you need the permission of the college principal and of the national VPA (Annex 2.11.24)."),
    type === "temporary" && note(`To become Permanent you need at least ${TERM_ACTIVITIES} activities, planned and held (bylaws 7.2.3). Aim for more, in different committees.`),
    type === "candidate" && note("The rules name no number of activities for a Candidate LC. Your record still goes into the review that the NGA reads (bylaws 7.4.2), so hold some before you apply."),
    type === "permanent" && note("The number of activities, trainings and exchanges is one of the points that show whether a council is sustainable (bylaws 7.5). So is work with neighbouring councils."),
    page, head("The fields of work"),
    table([["Committee", 1.6], ["Field", 3], ["Ideas for your college", 5]], [["SCOPH", "Public health", "Screening camps, vaccination and hygiene campaigns"], ["SCORA", "Sexual and reproductive health", "World AIDS Day, maternal health, breast cancer awareness"], ["SCOME", "Medical education", "Skills workshops, peer teaching, curriculum talks"], ["SCORP", "Human rights and peace", "First aid in disasters, patients' rights, peace days"], ["SCOPE", "Professional exchange", "Exchange information days, welcome of incoming students"], ["SCORE", "Research exchange", "Research methods course, journal club, poster day"], ["SCOWA", "Social welfare and advocacy", "Blood donation, welfare drives, advocacy"]]),
    text("The ideas are suggestions."),
    head(`Our activities, ${term}`),
    sheet([["Activity", 3.2], ["Committee", 1.4], ["Date", 1.4], ["NEF sent", 1.3], ["Approved", 1.3], ["NRF sent", 1.3]], 18),
    text("Your plan must be in the NEF two weeks ahead: count back from the date."),
    page,
    head("Activity plan"), text("Copy this page for every activity."),
    fill("Name", "Committee", "Date and time", "Place", "Coordinator 1", "Coordinator 2", "Coordinator 3", "Expected participants"), box("Goal: what should be different afterwards?", 46), box("Programme", 64),
    sheet([["Cost", 4], ["Planned, PKR", 1.8], ["Spent, PKR", 1.8]], 5),
    check("Permission of the college", "Room, sound and equipment", "Speakers confirmed", "NEF approved", "Posters with the official logo", "Attendance list and feedback form", "Photos, with consent", "Receipts collected", "NRF sent", "Thank-you messages sent"),
  ]);

  add("Money", "How to ask for it, spend it and account for it.", [
    head("Rules to know"),
    list("The financial year runs from 1 October to 30 September (bylaws 15.1.19).", `Each year at most ${pkr(kind.deduction)} is deducted from ${ci ? "a Coordinator Institute" : type === "candidate" ? "a Candidate LC" : "a Permanent or Temporary LC"} for the association's fees and running costs (bylaws ${ci ? "15.1.14" : type === "candidate" ? "15.1.13" : "15.1.12"}).`, `Money for an activity is paid only when its NEF and its budget are approved${ci ? "" : ", and only to the registered account of your local VPF"} (bylaws 15.1.17, 15.1.18).`, "Every payment needs a receipt, sent to vpf@msapakistan.org with copy to president@msapakistan.org (bylaws 15.4.5).", `Claims for reimbursement are due ${nga ? `on ${before(14)}` : "two weeks before the NGA"} (Annex 1.23).`, "Sponsorship agreements are made by the national Executive Board (bylaws 15.5). Ask before you promise anything to a sponsor."),
    head("Who approves a request"),
    table([["Amount", 3], ["Who decides", 6]], [[`Up to ${pkr(VPF_LIMIT)}`, "National VPF"], [`Up to ${pkr(PRESIDENT_LIMIT)}`, "National President"], [`Above ${pkr(PRESIDENT_LIMIT)}`, "Executive Board, with two thirds"]]),
    text("Bylaws 15.4.1 to 15.4.3. Ask on the portal, under Funding requests, and hand in the receipts there."),
    !ci && head("The council's own report"), !ci && text("The national VPF collects a financial report from every Local Council every two months (bylaws 11.8.11). The bylaws name no day. Send it together with the membership report."),
    head("Good habits"), check("Two people see every payment.", "Cash is counted and written down the same day.", "Receipts are photographed at once.", "Private money and council money never mix."), text("These are advice."),
    page,
    head(`Our budget, ${term}`), sheet([["Income", 4], ["Planned", 1.6], ["Received", 1.6]], 9), sheet([["Expense", 4], ["Planned", 1.6], ["Spent", 1.6]], 18), page,
    head("Account book"), sheet([["Date", 1.3], ["What for", 3.6], ["In", 1.2], ["Out", 1.2], ["Balance", 1.3], ["Receipt", 1.2]], 32),
  ]);

  const regular = regularWork(type, term), year = Number(term.slice(0, 4));
  const ngaRows = [...ONCE.filter((t) => t.for.includes(type) && t.before !== undefined).map((t) => ({ days: t.before!, title: t.title, rule: t.rule })), { days: 14, title: "Hand in the annual report on the portal", rule: "Annex 1.12" }].sort((a, b) => b.days - a.days);
  add("Your calendar", `Every deadline of the term ${term}.`, [
    head("What comes back"),
    table([["Work", 5], ["Deadline", 3.4], ["Bylaws", 2]], [["Membership fees", "10th of every month", "Annex 1.14"], ["Membership report", "1st to 7th of October, December, February, April, June and August", "Annex 1.15"], ...(ci ? [] : [["Financial report of the council", "Every two months", "11.8.11"], ["Calendar of events for the next two months", "14th of every second month", "7.8.4"]])]),
    !ci && text("For the calendar of events this book uses November, January, March, May, July and September. Ask the national VPI if other months were agreed."),
    head("Before the NGA"),
    nga ? text(`The coming NGA is on ${showPartialDate(nga)}.`) : fill("Date of the NGA", "Three weeks before", "Two weeks before", "One week before"),
    table([["Work", 5.6], ["Deadline", 2.6], ["Rule", 2.6]], ngaRows.map((r) => [r.title, before(r.days), r.rule])),
    text("The bylaws expect the NGA between 20 July and 20 August (bylaws 8.1.4). The Executive Board sets the date."),
    page,
    ...Array.from({ length: 12 }, (_, i): Block => {
      const m = (9 + i) % 12, y = m >= 9 ? year : year + 1, key = `${y}-${String(m + 1).padStart(2, "0")}`;
      return { kind: "month", title: `${MONTHS[m]} ${y}`, items: [...(i % 2 === 0 ? [{ due: 7, title: `Hand in the membership report of ${MONTHS[(m + 10) % 12]} and ${MONTHS[(m + 11) % 12]}` }] : []), ...regular.filter((r) => r.due.startsWith(key)).map((r) => ({ due: Number(r.due.slice(8)), title: r.title }))].sort((a, b) => a.due - b.due).map((r) => `${r.due} ${MONTHS[m]}: ${r.title}`) };
    }),
  ]);

  add("The National General Assembly", votes ? "Your vote counts here. Prepare it well." : "You can speak, propose and elect, even without a plenary vote.", [
    head("Your votes"),
    votes ? list("1 vote in every plenary session (bylaws 8.7.1).", "Up to 10 votes in elections, one for each delegate. With fewer than 10 delegates you have as many votes as delegates (bylaws 8.7.4).", "With more than 10 delegates, the Head of Delegation names the voters and gives priority to your officials (bylaws 8.7.5).", "Votes for national officials are cast by the delegates you name on the portal.")
      : list("No vote in plenary sessions, and 1 vote in elections (bylaws 8.7.2).", "Your delegates may speak. Coordinator Institutes are named among those who may propose motions (bylaws 8.1.22, 8.1.25).", ...(type === "candidate" ? ["The bylaws do not name Candidate LCs in the rule on proposing motions. Ask the CCC before the plenary if you want to propose one."] : [])),
    head("You vote only if"),
    check("The annual report was handed in two weeks before the NGA.", "All membership fees are transferred, also the last ones, two weeks before the NGA.", "The membership reports were handed in.", `Your ${unit} owes MSA-Pakistan no more than ${pkr(MAX_DEBT)}.`, "No debts are open with the Organizing Committee of an earlier NGA."),
    text("Annex 2.5 and 2.6, bylaws 8.1.18 and 8.7.6."),
    head("Before you travel"),
    check("Name the delegates on the portal, under Assembly Delegation.", "Register everyone under Assembly Registration, and pay the participation fees.", "Hand the Credential Form to the CCC before the second plenary.", "Read the agenda, the reports and the candidates' papers with your delegation.", ...(votes ? ["Agree how your council votes on each motion."] : ["Agree whom your institute supports in the elections."]), "Take the NOC and the other papers of your " + unit + " with you."),
    sheet([["Delegate", 3.2], ["Membership ID", 2.4], ["Phone", 2], ["Fee paid", 1.2]], votes ? 10 : 4, { tall: 18, exact: true }),
    head("In the plenary"),
    table([["Word", 2], ["Meaning", 7]], [["Motion", "A proposal. It needs a proposer and a seconder."], ["Direct negative", "You are against the motion, so it goes to a vote."], ["Amendment", "You want to change the text of the motion."], ["Point of order", "The bylaws are not being followed. It comes before everything else."], ["Point of information", "A short fact or question on the topic. Never an opinion."], ["Simple majority", "More votes for than against."], ["Two thirds", "At least twice as many votes for as against."]]),
    text("Bylaws 8.4 to 8.6. The full chart of a motion is in Annex 4."),
    votes && head("Other votes you take part in"),
    votes && list("Votes of no confidence: 1 vote for each council, through you. Three LC Presidents together can start one by email to supco@msapakistan.org (bylaws 11.13).", "Presidents' sessions, called by the National President with at least a week's notice (bylaws 8.9).", "Online votes between assemblies, if your council could vote at the last NGA (bylaws 8.7.15)."),
    type === "permanent" && head("Rights that only a Permanent LC has"),
    type === "permanent" && list("Propose a change to the bylaws together with a second Permanent LC, at least three weeks before the NGA (bylaws 17.2).", "Vote through another Permanent LC on bylaw changes when you can't attend. Both must have voting rights. Write to that council and to the Secretary General; chapter 14 has the text (bylaws 8.7.14).", "Support a proposal for a new standing committee: it needs six Permanent LCs (bylaws 10.2.3)."),
    !ci && text("Any two Local Councils together can ask to suspend a paragraph of the bylaws, with their reasons in writing (bylaws 17.3)."),
    sheet([["Motion or candidate", 4.4], [votes ? "We vote" : "Our view", 1.6], ["Result", 1.6]], 8),
  ]);

  const needs = c.council ? conditionsOf(c.council.facts) : null;
  const status: Record<WorkType, { title: string; lead: string; blocks: Block[] }> = {
    coordinator: { title: "Becoming a Candidate LC", lead: "Five conditions, and no need to wait for the NGA.", blocks: [
      check("Coordinator Institute for at least one month", `At least ${MIN_MEMBERS} registered members`, "NOC signed by the head, principal or dean of the college", "A cabinet with the structure of MSA-Pakistan", `At least 70% of the posts filled: ${MIN_POSTS} of ${COUNCIL_POST_IDS.length}`),
      text("Bylaws 7.2.1 and Annex 2.8. When all five are met and the Executive Board approves, you are a Candidate LC. The NGA then votes on the next step, Temporary LC."),
      head("The order that works best"), text("Memberships first, then the NOC, then the cabinet (Annex 2.11.27 and 2.11.32)."),
      head("Getting the NOC"), check("Find a teacher who supports you.", "Ask for a meeting with the head of the college.", "Bring the official presentation, the names of colleges that already take part, and the text in chapter 14.", "Ask the Executive Board for a letter, or for someone to speak to the college, if you need it.", "Check that the NOC is on the college's letterhead, signed, stamped and dated.", "Email a scan to vpi@msapakistan.org."),
      sheet([["Member count on", 2], ["Number", 1.4], ["Posts filled", 1.4], ["Note", 4]], 6), box("What holds us back, and who can help", 80) ] },
    candidate: { title: "Becoming a Temporary LC", lead: "Two thirds of the votes at the NGA.", blocks: [
      text("A Candidate LC becomes a Temporary LC with a two-thirds majority at the NGA (bylaws 7.2.2). Send the application two weeks before (Annex 1.5). The national VPI reports on it, and the Executive Board presents it."),
      head("What the review looks at"), list("Your part in MSA-Pakistan so far", "How well your goals and activities fit", "Number of students, faculties and active members", "Activities, trainings and exchanges", "Papers that show your status and your work", "What you can still contribute", "Work with other councils, and how conflicts were handled"), text("Bylaws 7.4.2."),
      head("Be ready"), check(`At least ${MIN_MEMBERS} members, and the list up to date`, "NOC on file", "Every post filled, or as many as possible", "All reports handed in", "All fees transferred", "A short record of your activities with photos and numbers", "A letter of support from the college (chapter 14)", "A speaker who answers questions at the NGA", "Talks with the Permanent and Temporary LCs: they vote"),
      box("Our case in five sentences", 110), sheet([["LC that votes", 3], ["Spoken with", 2.4], ["Date", 1.4], ["Questions they have", 3]], 8) ] },
    temporary: { title: "Becoming a Permanent LC", lead: "After one year, and within three.", blocks: [
      text("After one year as a Temporary LC, the Executive Board looks at five points (bylaws 7.2.3):"),
      check("Membership reports handed in on time", "Financially sustainable", `At least ${TERM_ACTIVITIES} activities, planned and held`, "A lasting team, with motivated members who can take over each year", "The deadlines of Annexes 1 and 2 kept"),
      note("A council can stay Temporary for three years at most. After that it goes back to Candidate LC at once."),
      fill("Temporary LC since", "One year is over on", "Three years are over on", "We apply at the NGA of"),
      head("What makes a council sustainable"), list("Years as an official LC", "Accounts and financial support", "New members from the younger years, every year", "Activities, trainings and exchanges", "Work with neighbouring and other councils"), text("Bylaws 7.5."),
      head("Our proof"), sheet([["Point", 3.2], ["Our proof", 4.6], ["Where it is kept", 2.2]], 5, { first: ["Reports on time", "Finances", "Four activities", "Team for next year", "Deadlines kept"], tall: 34 }),
      head("Applying"), check("Send the application to the national VPI two weeks before the NGA (Annex 1.5).", "Prepare for questions in the plenary."),
      head("What can cost the status"), list("Three membership reports missed in a row", "The annual activities, financial or membership report missing", "Three monthly fee transfers missed in a row, or the annual one missed once", "Mismanaged accounts", "Not following the guidelines of the Executive Board"), text("Bylaws 7.3.2.") ] },
    permanent: { title: "Keeping your status", lead: "A Permanent LC can lose its status. Here is how that does not happen.", blocks: [
      head("What can cost the status"), list("Three membership reports missed in a row", "The annual activities, financial or membership report missing", "Three monthly fee transfers missed in a row, or the annual one missed once", "Mismanaged accounts", "No longer working at a sustainable level", "Not following the guidelines of the Executive Board"), text("Bylaws 7.3.2."),
      note("If a council does not give its papers to the CCC at two NGAs in a row, the Executive Board must ask the NGA to remove the Permanent status (bylaws 7.1.12)."),
      head("Conflicts inside the council"), text("When a conflict reaches the national level, the Executive Board can give two warnings, one month apart. After that it can make the council Temporary with a unanimous vote (bylaws 7.3.3). Ask the national VPI for help early."),
      head("Yearly check"), sheet([["Point", 3.4], ["How we stand", 4.4], ["What we do about it", 3]], 5, { first: ["Accounts and support", "New members from younger years", "Activities, trainings, exchanges", "Work with other councils", "Team for next year"], tall: 27 }), text("The points of bylaws 7.5."),
      head("Help another council"), text("You know how it works. Offer a Candidate LC or a Coordinator Institute near you your help, through its President or Coordinator. This is a suggestion."),
      fill("Council we help", "Contact", "What we do together", "From when") ] },
  };
  add(status[type].title, status[type].lead, [
    ...(needs ? [head("Where you stand today"), table([["Point", 4], ["Now", 3.4], ["Met", 1.2]], needs.list.map((n) => [n.label, n.now, n.met === null ? "Check" : n.met ? "Yes" : "Not yet"])), text(needs.note)] : []), ...status[type].blocks,
  ]);

  add("Communication and conduct", "The channels, the logo, and what to do when something goes wrong.", [
    head("Channels"),
    ci ? list("Write from your official email address, in the form lcabbreviation@msapakistan.org (Annex 2.11.4).", "Official matters with other councils go through their Presidents, and through you (bylaws 7.7.7).", "Nobody from outside your institute may approach your members on official matters without your knowledge (bylaws 7.7.8).")
      : list("Official matters with other councils go from President to President. Your officials write to other councils only if both Presidents allow it (bylaws 7.7.7).", "National officials and members of other councils need your approval before they approach your officials or members (bylaws 7.7.8).", "Write from the council's official email address."),
    head("Name and logo"),
    list("The name is MSA-Pakistan, the short name of your college, then LC (bylaws 7.1.5).", "Use only the LC/CI logo from the VPPRC, as the Brand Manual says. Changes are not allowed (bylaws 14.1).", "Leaflets, booklets and digital publications need the approval of the VPPRC before you share them (bylaws 14.2.1).", "Official stationery is for officials only (bylaws 14.2.5)."),
    head("Before you post"), check("Is the activity approved?", "Is the logo the official one?", "Did the people in the photo agree?", "Are names, date and place correct?", "Would you say it in front of your patients?"), text("These questions are advice."),
    head("When something goes wrong"),
    table([["What", 4], ["What you do", 6]], [["Conflict in your team", "Listen to both sides, write down what was agreed. If it stays, ask the national VPI (bylaws 11.3.16)."], ["Complaint about a national official", "Send it to the VPI first. Complaints that skip this step are not accepted (bylaws 11.11)."], ["Harassment, abuse or danger", "Report it on the portal, under Safeguarding. Do not investigate yourself, and tell nobody who does not need to know."], ["Misconduct of a member", "A written complaint to the President or the Supervising Council (bylaws 6.24.2)."], ["Missing money", "Tell the national VPF and President at once, and keep all papers."], ["Questions of the press", "Pass them to the VPPRC (bylaws 11.9.2)."]]),
    box("Notes on a case: date, what happened, whom I told. Keep this page safe, and leave names out if the book is passed on.", 420),
  ]);

  add("Handing over", ci ? "For the day when your institute becomes a council, or someone follows you." : "A good handover is the last thing you do for your council, and the most useful.", [
    ci ? text("If you graduate or leave, one of your assistants can take over, with the approval of the Executive Board (Annex 2.11.8). When your institute becomes a Candidate LC, it gets a cabinet with a President.")
      : text("You stay in office until the next President is appointed, while the other officials end with the term (bylaws 7.6.1)."),
    !ci && head("Choosing the next President"),
    !ci && check("The Executive Board emails the dates for your council (bylaws 7.6.10).", "Open the call on all social media of the council. It names the papers and the addresses (bylaws 7.6.2); chapter 14 has the text.", "Interview with the Executive Board and the Supervising Council (bylaws 7.6.3).", "The new President opens the calls for all other posts (bylaws 7.6.5).", "If no one can follow you yet, you can move to the Local Supervising Council and help to find a solution (bylaws 7.9.4)."),
    head("What you hand over"),
    check("This book", "Email account and social media, with new passwords", "Membership list and receipts", "Account book, balance and open payments", "NOC and other papers of the college", "Reports, NEFs and NRFs that are still open", "Contacts at the college, partners and patrons", "Equipment, banners and stamps"),
    note("Never write passwords in this book. Change them together at the handover."),
    sheet([["Open work", 4.6], ["Deadline", 1.6], ["Who continues", 2.4]], 7),
    box("What went well, and should stay", 70), box("What I would do differently", 70), box("People who helped us", 50),
    fill("Handed over by", "Taken over by", "Date", "Place"),
  ]);

  add("Your pages in the portal", "portal.msapakistan.org. Sign in on the page for officials.", [
    table([["Page", 3], ["What you do there", 6.4]], [
      ["Work and Toolkit", "See what is due and overdue, tick what is done, and download this book with letters, forms, sheets and slides."],
      ["Our Members", "Members of your " + unit + ", with their records, cards and letters. Ask for corrections, and endorse applicants."],
      ["Reports", "Write and hand in the membership report and the annual report."],
      ["NEF and NRF", "Propose an activity, and report it afterwards."],
      ["Funding requests", "Ask for money, and hand in receipts."],
      ["Official Letters", "Write, sign and keep the letters of your " + unit + "."],
      ["Resignations and Removals", "Resign, or ask for the removal of an official."],
      ["Assembly Registration and Delegation", "Register for the NGA and name your voting delegates."],
      ["Elections", "Choose your voters, and follow the elections."],
      ["Constitution and Bylaws", `The text in force${type === "permanent" ? ", and your proposals to change it" : ""}.`],
      ["Safeguarding", "Report a concern in confidence."],
    ]),
    text("You see only the pages that are open to your post. If one is missing, ask the National Office."),
    head("Keep your account safe"), check("My password is long, and used nowhere else.", "Nobody else signs in with my account.", "I sign out on shared computers."),
  ]);

  const today = "[Date]";
  add("Texts to copy", "Change what is in brackets. The toolkit on the portal has these and more as Word files.", [
    !votes && head("No Objection Certificate (NOC)"), !votes && text("The sample of the bylaws, for the letterhead of your college:"), !votes && { kind: "clause", id: "A2.12" },
    votes && head("Letter of Support"), !votes && !ci && page, !votes && !ci && head("Letter of Support"),
    !ci && text("The sample of the bylaws:"), !ci && { kind: "clause", id: "A2.13" },
    page,
    !ci && head("Call for the next LC President"),
    !ci && { kind: "letter", text: `MSA-Pakistan [College] LC invites applications for the post of LC President for the term [term].\n\nSend these papers by [date] to [official email of the LC President], with copy to ebto@msapakistan.org and vpi@msapakistan.org:\n1. CV\n2. Motivation letter\n3. Plan of action\n\nThe interviews are held by the Executive Board and the Supervising Council of MSA-Pakistan, together with the current LC President. The dates will be announced.` },
    !ci && head("Written warning to an inactive official"),
    !ci && { kind: "letter", text: `${today}\n\nDear [name],\n\nYou hold the post of [post] in MSA-Pakistan [College] LC. Since [date] you have not taken part in its work: [examples].\n\nUnder bylaws 7.6.12 an official who is not active for one month without a valid reason can be removed from the post. Please explain your situation in writing by [date, at least seven days from now]. If something keeps you from your work, tell us, so that we can find a solution.\n\n[Name]\nPresident, MSA-Pakistan [College] LC` },
    type === "permanent" && head("Vote through another Permanent LC"),
    type === "permanent" && { kind: "letter", text: `${today}\n\nTo the President of MSA-Pakistan [other College] LC and the Secretary General of MSA-Pakistan\n\nMSA-Pakistan [College] LC can't attend the NGA on [date]. Under bylaws 8.7.14 we authorise MSA-Pakistan [other College] LC to cast our vote on changes to the Constitution and Bylaws.\n\n[Name, signature and stamp]\nPresident, MSA-Pakistan [College] LC` },
    ci && head("Email with your team"),
    ci && { kind: "letter", text: "To: vpi@msapakistan.org\nCopy: ebto@msapakistan.org\n\nAssalam-o-Alaikum,\n\nI was appointed Coordinator of [institute] on [date]. My team:\n1. [Name], [year of study], [phone], [email]\n2. [Name], [year of study], [phone], [email]\n\nBoth are active on WhatsApp and use email regularly.\n\n[Name]\nCoordinator, [institute]" },
    head("Request to the head of the college"),
    { kind: "letter", text: `${today}\n\nTo the Principal, [college]\n\nRespected Sir or Madam,\n\nThe students of MSA-Pakistan at our college would like to hold [activity] on [date] in [place], for about [number] participants. Its purpose is [purpose]. [Name of a teacher] supports us.\n\nWe ask for your permission and for the use of [room, equipment]. We will report to you afterwards.\n\n[Name]\n${ci ? "Coordinator" : "President"}, MSA-Pakistan [College]${ci ? "" : " LC"}` },
  ]);

  add("Notes", "", [box("", 590)]);
  return out;
}

