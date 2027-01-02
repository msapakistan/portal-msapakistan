/** Every official page once: the side menu and the home page both read this list. Grouped by the work, everyday tasks first. */
import {
  Accessibility, Award, BarChart3, BookOpen, Bell, Briefcase, Bug, Building, Building2, Calendar, ClipboardCheck, ClipboardList, Cloud, Contact, DollarSign, FilePlus2, FileText, FileTextIcon, Flag, Gavel, GitBranch,
  GraduationCap, HandCoins, Handshake, IdCard, Languages, Layout, LayoutDashboard, LifeBuoy, ListChecks, Lock, MailCheck, Megaphone, MessageSquare, Package, Plane, Presentation, Rocket, Scale, ScrollText, Server, Settings, Shield, ShieldCheck, Smartphone,
  Table2, ToggleRight, UserCog, UserMinus, UserPlus, Users, Vote, type LucideIcon,
} from "lucide-react";
import { canAccessModule } from "@/_core/access";
import { isCouncilBoard } from "@shared/councilAccess";
import { isNationalOfficial } from "@shared/councilProfile";
import { mayEditPublications } from "@shared/publications";
import { canEditLetter } from "@shared/letterAccess";
import { hasFullAccess } from "@shared/officialPositions";

type MenuUser = Parameters<typeof canEditLetter>[0];
export type MenuItem = {
  /** Module that gates the page; null = no module check. */
  module: string | null;
  /** For pages that `show` opens to more people than the module does: only while this module is on. */
  available?: string;
  label: string;
  /** Without one, the page is in the side menu only. */
  description?: string;
  path: string;
  icon: LucideIcon;
  /** Extra rule on top of the module check. */
  show?: (user: MenuUser) => boolean;
};
export type MenuGroup = { label: string; items: MenuItem[] };

/** Councils choose their voters here; national officials run or follow the election. */
const seesElections = (u: MenuUser) => isCouncilBoard(u) || canAccessModule(u as Parameters<typeof canAccessModule>[0], "elections");
const handlesCases = (u: MenuUser) => hasFullAccess(u) || u?.officialPosition === "supco";

/** For the plenary team only; the server says who that is. */
export const PLENARY_SLIDES_PAGE = "/admin/plenary-slides";
/** An Organizing Committee works with the registrations of its assembly only. */
export const outOfReach = (u: MenuUser, i: MenuItem) => u?.officialPosition === "nga-oc" && !["/official", "/admin/assembly", PLENARY_SLIDES_PAGE].includes(i.path);

export const OFFICIAL_MENU: MenuGroup[] = [
  {
    label: "Overview",
    items: [
      { module: null, label: "Home", path: "/official", icon: LayoutDashboard },
      { module: "dashboard", label: "Statistics", description: "Membership and activity numbers", path: "/admin/dashboard", icon: BarChart3 },
    ],
  },
  {
    label: "Members",
    items: [
      { module: "members", label: "All Members", description: "Find, open and edit every member, choose test members and send notices", path: "/admin/members", icon: Contact },
      { module: null, label: "Our Members", description: "Your council's members, their records, cards, letters and certificates", path: "/admin/council-members", icon: Contact, show: isCouncilBoard },
      { module: "members", label: "Membership Applications", description: "Review and approve people applying to join", path: "/admin/membership-applications", icon: Users },
      { module: "members", label: "Consents and Newsletter", description: "Who agreed to the Privacy Policy, and the newsletter list", path: "/admin/consent", icon: MailCheck },
      { module: null, label: "Public Membership Form", description: "See the form people fill in to join, step by step", path: "/join?preview=1", icon: FileTextIcon },
      { module: "cards", label: "Card Queue", description: "Approve member signatures and card re-issues", path: "/admin/cards", icon: IdCard },
      { module: null, label: "Membership Letter", description: "Officials, signatures, text and design of each term's letter", path: "/admin/letter", icon: FileText, show: canEditLetter },
      { module: "members", label: "Import and Invite", description: "Bring in a list of members and send invitations", path: "/admin/member-invites", icon: UserPlus },
      { module: "members", label: "Bulk Data Manager", path: "/admin/bulk-data", icon: Table2 },
      { module: "lifecycle", label: "Membership Lifecycle", description: "Suspend, terminate or reinstate memberships", path: "/admin/lifecycle", icon: Scale },
      { module: "members", label: "Helpdesk", description: "Answer members' help requests", path: "/admin/helpdesk", icon: LifeBuoy },
      { module: "members", label: "Feedback", description: "Read and answer member feedback", path: "/admin/feedback", icon: MessageSquare },
    ],
  },
  {
    label: "Councils and officials",
    items: [
      { module: null, label: "Local Councils", description: "Status, history, officials and members of each council", path: "/admin/councils", icon: Building, show: isNationalOfficial },
      { module: null, label: "National Officials", description: "Who served in each term", path: "/admin/national-officials", icon: Users, show: isNationalOfficial },
      { module: null, label: "Work and Toolkit", description: "What your council has to do and by when, your college's papers, and your work book, letters, forms, sheets and slides", path: "/admin/council-work", icon: ListChecks, show: isCouncilBoard },
      { module: null, label: "Council Work", description: "What each council still has to do, and the toolkits for LC Presidents and Coordinators", path: "/admin/council-work", icon: ListChecks, show: isNationalOfficial },
      { module: "recruitment", label: "Opportunities", description: "Open positions and opportunities, and their applications", path: "/admin/opportunities", icon: Briefcase },
      { module: null, available: "recruitment", label: "My Interviews", description: "Applicants you were asked to interview, and your scores", path: "/admin/interviews", icon: MessageSquare, show: isNationalOfficial },
      { module: null, label: "Resignations and Removals", description: "Resign, ask for a removal, and decide the cases waiting for you", path: "/admin/departures", icon: UserMinus },
      { module: "officials", label: "Official Accounts", description: "Add officials and give them access", path: "/admin/officials", icon: UserCog },
    ],
  },
  {
    label: "Activities and certificates",
    items: [
      { module: "activities", label: "Activities", description: "Every activity, by term, council and committee", path: "/admin/activities", icon: Calendar },
      { module: "activities", label: "Activity Report", description: "Report, charts and pictures of a term's activities", path: "/admin/activities/report", icon: BarChart3 },
      { module: "nef", label: "NEF", description: "National Enrollment Form: propose an activity and get it approved", path: "/admin/nef", icon: FilePlus2 },
      { module: "nrf", label: "NRF", description: "National Report Form: report an activity after it took place", path: "/admin/nrf", icon: ClipboardCheck },
      { module: "activities", label: "Certificates", description: "Issue and export certificates, and change their design and signatures", path: "/admin/certificates", icon: Award },
      { module: "events", label: "Events", description: "NGA, SGA, OGA and other events", path: "/admin/events", icon: Calendar },
      { module: "projects", label: "Projects", description: "Projects, milestones and tasks", path: "/admin/projects", icon: ClipboardList },
      { module: "training", label: "Training", description: "Courses and learning resources", path: "/admin/training", icon: GraduationCap },
    ],
  },
  {
    label: "Letters and partnerships",
    items: [
      { module: null, label: "Official Letters", description: "Write, sign and keep letters, circulars, appointments and completions", path: "/admin/registry", icon: ScrollText },
      { module: null, label: "Partnerships", description: "Partners, their MOUs and the history of each partnership", path: "/admin/partnerships", icon: Handshake, show: isNationalOfficial },
      { module: "documents", label: "Documents", description: "Files and templates", path: "/admin/documents", icon: FileText },
      { module: "communications", label: "Communications", description: "Announcements and publications", path: "/admin/communications", icon: Megaphone },
    ],
  },
  {
    label: "Assembly and governance",
    items: [
      { module: null, available: "governance", label: "Assembly Registration", description: "Who takes part in the NGA or SGA: members, observers and the Organizing Committee", path: "/admin/assembly", icon: ClipboardCheck },
      { module: null, label: "Assembly Delegation", description: "Your council's voting delegates and its plenary vote at the NGA", path: "/admin/delegation", icon: Vote, show: isCouncilBoard },
      { module: "nga", label: "NGA / SGA", description: "The running or coming assembly: session, delegations, agenda, elections and minutes", path: "/admin/nga", icon: Flag },
      { module: "nga", label: "Delegations", path: "/admin/nga/delegations", icon: Users },
      { module: "nga", label: "Agenda", path: "/admin/nga/agenda", icon: ScrollText },
      { module: "nga", label: "Roll Call", path: "/admin/nga/roll-call", icon: ClipboardList },
      { module: null, available: "elections", label: "Elections", description: "Elections of the NGA or SGA: voters, candidates, secret ballots and results", path: "/admin/nga/elections", icon: Vote, show: seesElections },
      { module: "nga", label: "CCC Review", path: "/admin/nga/ccc", icon: ShieldCheck },
      { module: "nga", label: "Decisions", path: "/admin/nga/decisions", icon: Gavel },
      { module: "nga", label: "Minutes", path: "/admin/nga/minutes", icon: FileText },
      { module: null, label: "Plenary Presentation", description: "The slides of the assembly: play them here, change them, and set who in the plenary team has access", path: PLENARY_SLIDES_PAGE, icon: Presentation },
      { module: "plenary", label: "Plenary", description: "Plenary sessions, quorum and resolutions", path: "/admin/plenary", icon: Gavel },
      { module: null, label: "Reports", description: "The reports the bylaws ask for: write yours, read the others, see what is overdue", path: "/admin/reports", icon: FileText },
      { module: null, label: "Title Pages and Publications", description: "Title page, team, messages, disclaimer and back page of our documents", path: "/admin/publications", icon: BookOpen, show: mayEditPublications },
      { module: null, label: "Constitution and Bylaws", description: "The text in force, motions to change it, and the history of changes", path: "/admin/bylaws", icon: BookOpen },
      { module: "governance", label: "Governance", description: "Positions, terms and the governance overview", path: "/admin/governance", icon: Scale },
    ],
  },
  {
    label: "Conduct",
    items: [
      { module: null, label: "Safeguarding", description: "Report a concern, or handle reports if you're the VPI, SupCo or on the COCC", path: "/admin/safeguarding", icon: ShieldCheck },
      { module: null, label: "Disciplinary", description: "Confidential cases under bylaw 6.23", path: "/admin/disciplinary", icon: Gavel, show: handlesCases },
    ],
  },
  {
    label: "Money and resources",
    items: [
      { module: "finance", label: "Finance", description: "Budgets, expenses and financial reports", path: "/admin/finance", icon: DollarSign },
      { module: null, label: "Funding requests", description: "Ask for money for an activity, decide requests, and hand in receipts", path: "/admin/funding", icon: HandCoins },
      { module: null, label: "Travel", description: "Request travel funding, or decide requests", path: "/admin/travel", icon: Plane },
      { module: "finance", label: "Inventory", description: "Equipment, loans and returns", path: "/admin/inventory", icon: Package },
    ],
  },
  {
    label: "Portal settings",
    items: [
      { module: "config", label: "Module Permissions", description: "Switch modules on, and choose who can open them", path: "/admin/module-permissions", icon: Shield },
      { module: null, label: "Bulk Import", description: "Import activities, officials, councils and other lists", path: "/admin/bulk-import", icon: ClipboardList, show: hasFullAccess },
      { module: "config", label: "Config", path: "/admin/config", icon: Settings },
      { module: "governance-config", label: "Governance rules", path: "/admin/governance-config", icon: Settings },
      { module: "audit", label: "Audit Log", description: "Every change officials have made", path: "/admin/audit", icon: ScrollText },
      { module: "config", label: "Error Log", path: "/admin/errors", icon: Bug },
    ],
  },
  {
    label: "Technical",
    items: [
      { module: "config", label: "Workflows", path: "/admin/workflows", icon: GitBranch },
      { module: "config", label: "Forms Builder", path: "/admin/forms", icon: FileTextIcon },
      { module: "config", label: "Notifications", path: "/admin/notifications", icon: Bell },
      { module: "config", label: "Analytics", path: "/admin/analytics", icon: BarChart3 },
      { module: "config", label: "Feature Flags", path: "/admin/feature-flags", icon: ToggleRight },
      { module: "config", label: "I18n / Localization", path: "/admin/i18n", icon: Languages },
      { module: null, label: "Page Builder", path: "/admin/page-builder", icon: Layout },
      { module: null, label: "Google Drive", path: "/admin/google-drive", icon: Cloud },
      { module: "config", label: "Ops & DevOps", path: "/admin/ops", icon: Server },
      { module: "config", label: "Institutions", path: "/admin/institutions", icon: Building2 },
      { module: "config", label: "Privacy", path: "/admin/privacy", icon: Lock },
      { module: "config", label: "MFA", path: "/admin/mfa", icon: Smartphone },
      { module: "config", label: "Impersonation", path: "/admin/impersonation", icon: UserCog },
      { module: "config", label: "Accessibility", path: "/admin/accessibility", icon: Accessibility },
      { module: "modules", label: "Modules", path: "/admin/modules", icon: Settings },
      { module: "config", label: "SaaS & Federation", path: "/admin/saas", icon: Rocket },
    ],
  },
];
