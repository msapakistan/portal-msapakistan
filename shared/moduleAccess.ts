/** Modules the super admin opens, and what each position or person may do in them. */

export const ACCESS_LEVELS = ["none", "view", "comment", "edit"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
export const ACCESS_LABELS: Record<AccessLevel, string> = { none: "No access", view: "View", comment: "Comment", edit: "Edit" };
export const atLeast = (level: AccessLevel, needed: AccessLevel) => ACCESS_LEVELS.indexOf(level) >= ACCESS_LEVELS.indexOf(needed);
export const higher = (a: AccessLevel, b: AccessLevel): AccessLevel => (atLeast(a, b) ? a : b);

export type AccessArea = {
  id: string;
  label: string;
  description: string;
  /** The module whose on/off switch covers this area. */
  module: string;
  /** Other names the code uses for the same area. */
  aliases?: string[];
  /**
   * The member portal has pages in it, so the level of members can be set too.
   * "open" is meant for every member. "closed" is work of officials: a member
   * only gets it by a role, a seat in the assembly or an exception.
   */
  members?: "open" | "closed";
};

export const ACCESS_AREAS: AccessArea[] = [
  { id: "members", label: "Members", description: "Directory, applications, invitations and change requests", module: "members" },
  { id: "cards", label: "Card queue", description: "Holder signatures and card re-issues", module: "members", aliases: ["card-queue"] },
  { id: "lifecycle", label: "Member lifecycle", description: "Suspend, terminate or reinstate a member", module: "members" },
  { id: "recruitment", label: "Opportunities and recruitment", description: "Positions and opportunities members can apply for, and their applications", module: "recruitment", aliases: ["interviews"], members: "open" },
  { id: "activities", label: "Activities", description: "Camps, workshops and campaigns", module: "activities", members: "open" },
  { id: "nef", label: "NEF", description: "National Enrollment Form: proposing an activity and approving it", module: "nef", aliases: ["nef-nrf"], members: "closed" },
  { id: "nrf", label: "NRF", description: "National Report Form: reporting an activity after it took place", module: "nrf", aliases: ["nef-nrf"], members: "closed" },
  { id: "events", label: "Events", description: "Conferences, assemblies and other events", module: "events", members: "open" },
  { id: "projects", label: "Projects", description: "Projects, tasks and milestones", module: "projects", members: "closed" },
  { id: "training", label: "Training", description: "Courses and enrolment", module: "training", members: "open" },
  { id: "chapters", label: "Chapters", description: "Standing of each local council", module: "chapters", members: "closed" },
  { id: "meetings", label: "Meetings", description: "Schedules, agendas and minutes", module: "meetings", members: "closed" },
  { id: "governance", label: "Governance", description: "Bylaws, motions and decisions", module: "governance", aliases: ["governance-config"], members: "closed" },
  { id: "plenary", label: "Plenary", description: "Plenary sessions and quorum", module: "governance" },
  { id: "nga", label: "NGA", description: "Delegations, agenda, roll call and CCC review", module: "governance" },
  { id: "elections", label: "Elections", description: "Elections, nominations and voting", module: "elections", members: "open" },
  { id: "finance", label: "Finance", description: "Budgets, expenses, inventory and travel decisions", module: "finance", members: "closed" },
  { id: "documents", label: "Documents", description: "Files, templates and archives", module: "documents", members: "open" },
  { id: "communications", label: "Communications", description: "Announcements and publications", module: "communications", members: "open" },
  { id: "volunteer", label: "Volunteer", description: "Volunteer opportunities and sign-ups", module: "volunteer", members: "open" },
  { id: "recognition", label: "Recognition", description: "Awards and achievements", module: "recognition", members: "open" },
  { id: "credentials", label: "Credentials", description: "Certificates and their verification", module: "credentials", members: "open" },
  { id: "dashboard", label: "Dashboard", description: "Statistics for the whole portal", module: "members" },
  { id: "settings", label: "Settings and website", description: "Website pages, branding and portal rules", module: "settings", aliases: ["config", "modules"] },
  { id: "audit", label: "Audit log", description: "Who changed what", module: "settings" },
];

/** NEF and NRF were one area called nef-nrf; on its own that name means NEF. */
const BY_NAME = new Map([...ACCESS_AREAS].reverse().flatMap((a) => [a.id, ...(a.aliases ?? [])].map((name) => [name, a] as const)));
export const accessArea = (name: string): AccessArea | undefined => BY_NAME.get(name);

/** Parts of the website and of a member's own record run on these, so they are never closed by standard. */
const ALWAYS = ["members", "settings"];
/** What members may do in an area while nothing is set for it. */
export const memberStandard = (name: string): AccessLevel => {
  const area = accessArea(name);
  return !area || ALWAYS.includes(area.id) || area.members === "open" ? "view" : "none";
};

/** The position that stands for ordinary members on the permissions page. */
export const MEMBER_POSITION = "member";
/** Members and officials named by their council for the coming or running assembly. */
export const NGA_DELEGATE = "nga-delegate";
/** The delegate who casts the council's plenary vote: its President, or the proxy they chose. */
export const PLENARY_VOTER = "plenary-voter";
/** What these seats add to the access members have, until it is changed on the permissions page. */
export const SEAT_LEVELS: Record<string, Record<string, AccessLevel>> = {
  [NGA_DELEGATE]: { governance: "comment", elections: "edit" },
  [PLENARY_VOTER]: { governance: "edit", elections: "edit" },
};
/** Everyone who is not an official, by what they do. */
export const MEMBER_TYPES = [MEMBER_POSITION, NGA_DELEGATE, PLENARY_VOTER] as const;

/** Statuses that can have their own access. Suspended and terminated members can't sign in at all. */
export const STATUS_TYPES = ["Pending", "Inactive", "Expired", "Alumni"] as const;
const STATUS = "status:", TYPE = "type:";
export const statusKey = (status: string) => STATUS + status;
export const isStatusKey = (key: string) => key.startsWith(STATUS);
/** Where the access of a member with this status is kept. */
export const memberKey = (status: string | null | undefined) => ((STATUS_TYPES as readonly string[]).includes(status ?? "") ? statusKey(status!) : MEMBER_POSITION);
/** Everyone in one kind of official account, such as the LC Executive Boards. */
export const typeKey = (accountType: string) => TYPE + accountType;
export const isTypeKey = (key: string) => key.startsWith(TYPE);
/** Statuses the members office sets by hand; suspending and terminating go through Lifecycle. */
export const MANUAL_STATUSES = ["Active", "Inactive", "Expired", "Alumni"] as const;

/** Where a level comes from, most specific first. */
export type AccessSource = "superadmin" | "person" | "officials-page" | "seat" | "position" | "standard" | "expired";
export type AreaAccess = { level: AccessLevel; source: AccessSource };
