import { hasFullAccess } from "@shared/officialPositions";
import { AssemblySeat } from "@/components/AssemblySeat";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule, isOfficialRole, positionLabelOf, type OfficialModule } from "@/_core/access";
import { isCouncilBoard } from "@shared/councilAccess";
import { canEditLetter } from "@shared/letterAccess";
import { trpc } from "@/lib/trpc";
import { useEffect } from "react";
import {
  Contact,
  AlertTriangle,
  BarChart3,
  Building,
  Briefcase,
  Calendar,
  ChevronRight,
  ClipboardList,
  Coins,
  DollarSign,
  FileText,
  Flag,
  Gavel,
  GraduationCap,
  IdCard,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MessageSquare,
  Package,
  Plane,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Vote,
} from "lucide-react";
import { useLocation } from "wouter";
import { useScrollReveal } from "@/hooks/useScrollReveal";

type ModuleCard = {
  /** Module that gates the card; null = shown to every official. */
  module: OfficialModule | string | null;
  title: string;
  description: string;
  path: string;
  icon: typeof LayoutDashboard;
  accent: string;
  /** Extra rule on top of the module check (e.g. President-only pages). */
  show?: (user: { role?: string | null; officialPosition?: string | null }) => boolean;
};

type CardGroup = { label: string; cards: ModuleCard[] };

const CAN_MANAGE_CASES = (u: { role?: string | null; officialPosition?: string | null }) =>
  u.role === "superadmin" || u.officialPosition === "president" || u.officialPosition === "supco";

/** Grouped the way officials think about their work, everyday tasks first. */
const CARD_GROUPS: CardGroup[] = [
  {
    label: "Members",
    cards: [
      { module: "members", title: "Members Directory", description: "Find, open and edit members, and send them notices", path: "/admin/members", icon: Contact, accent: "from-[#106E5B] to-[#138A73]" },
      { module: null, title: "Our Members", description: "Your council's members, their records, cards, letters and certificates", path: "/admin/council-members", icon: Contact, accent: "from-[#106E5B] to-[#138A73]", show: isCouncilBoard },
      { module: null, title: "Assembly Delegation", description: "Your council's voting delegates and its plenary vote at the NGA", path: "/admin/delegation", icon: Vote, accent: "from-[#106E5B] to-[#138A73]", show: isCouncilBoard },
      { module: "members", title: "Membership Applications", description: "Review and approve people applying to join", path: "/admin/membership-applications", icon: Users, accent: "from-[#106E5B] to-[#138A73]" },
      { module: "cards", title: "Card Queue", description: "Approve member signatures and card re-issues", path: "/admin/cards", icon: IdCard, accent: "from-[#106E5B] to-[#138A73]" },
      { module: null, title: "Membership Letter", description: "Change the officials, signatures, text and design each term", path: "/admin/letter", icon: FileText, accent: "from-[#106E5B] to-[#138A73]", show: canEditLetter },
      { module: "members", title: "Helpdesk", description: "Answer members' help requests", path: "/admin/helpdesk", icon: LifeBuoy, accent: "from-sky-500 to-sky-600" },
      { module: "members", title: "Feedback", description: "Read and respond to member feedback", path: "/admin/feedback", icon: MessageSquare, accent: "from-sky-500 to-sky-600" },
      { module: "lifecycle", title: "Membership Lifecycle", description: "Suspend, terminate or reinstate memberships", path: "/admin/lifecycle", icon: Scale, accent: "from-[#8C3A2E] to-[#A9523F]" },
      { module: null, title: "Safeguarding", description: "Report a concern, or handle reports if you're the VPI, SupCo or on the COCC", path: "/admin/safeguarding", icon: ShieldCheck, accent: "from-[#8C3A2E] to-[#A9523F]" },
      { module: null, title: "Disciplinary", description: "Confidential cases under bylaw 6.23", path: "/admin/disciplinary", icon: Gavel, accent: "from-[#8C3A2E] to-[#A9523F]", show: CAN_MANAGE_CASES },
    ],
  },
  {
    label: "Programmes",
    cards: [
      { module: "activities", title: "Activities", description: "Plan, approve and report activities", path: "/admin/activities", icon: Calendar, accent: "from-emerald-500 to-emerald-600" },
      { module: "recruitment", title: "Opportunities", description: "Post positions and opportunities, and answer applications", path: "/admin/opportunities", icon: Briefcase, accent: "from-emerald-500 to-emerald-600" },
      { module: "nef-nrf", title: "NEF/NRF", description: "Enrollment and report forms for activities", path: "/admin/nef-nrf", icon: Coins, accent: "from-violet-500 to-violet-600" },
      { module: "events", title: "Events", description: "NGA, SGA, OGA and other events", path: "/admin/events", icon: Calendar, accent: "from-blue-500 to-blue-600" },
      { module: "projects", title: "Projects", description: "Projects, milestones and tasks", path: "/admin/projects", icon: ClipboardList, accent: "from-blue-500 to-blue-600" },
      { module: "training", title: "Training", description: "Courses and learning resources", path: "/admin/training", icon: GraduationCap, accent: "from-blue-500 to-blue-600" },
      { module: "chapters", title: "Chapters", description: "Local councils and their leadership", path: "/admin/chapters", icon: Building, accent: "from-blue-500 to-blue-600" },
    ],
  },
  {
    label: "Governance",
    cards: [
      { module: "elections", title: "Elections", description: "Nominations, voting, results and disputes", path: "/admin/elections", icon: Vote, accent: "from-indigo-500 to-indigo-600" },
      { module: "plenary", title: "Plenary", description: "Plenary sessions, quorum and resolutions", path: "/admin/plenary", icon: Gavel, accent: "from-pink-500 to-pink-600" },
      { module: "nga", title: "NGA", description: "Delegations, agenda, roll call and minutes", path: "/admin/nga", icon: Flag, accent: "from-pink-500 to-pink-600" },
      { module: "governance", title: "Governance", description: "Positions, terms and the governance overview", path: "/admin/governance", icon: Scale, accent: "from-teal-500 to-teal-600" },
    ],
  },
  {
    label: "Money and resources",
    cards: [
      { module: "finance", title: "Finance", description: "Budgets, expenses and financial reports", path: "/admin/finance", icon: DollarSign, accent: "from-amber-500 to-amber-600" },
      { module: null, title: "Travel", description: "Request travel funding, or decide requests", path: "/admin/travel", icon: Plane, accent: "from-amber-500 to-amber-600" },
      { module: "finance", title: "Inventory", description: "Equipment, loans and returns", path: "/admin/inventory", icon: Package, accent: "from-amber-500 to-amber-600" },
    ],
  },
  {
    label: "Communication",
    cards: [
      { module: "communications", title: "Communications", description: "Announcements and publications", path: "/admin/communications", icon: Megaphone, accent: "from-cyan-500 to-cyan-600" },
      { module: "documents", title: "Documents", description: "Official documents and bylaw change proposals", path: "/admin/documents", icon: FileText, accent: "from-orange-500 to-orange-600" },
    ],
  },
  {
    label: "Portal settings",
    cards: [
      { module: "dashboard", title: "Statistics", description: "Membership and activity numbers", path: "/admin/dashboard", icon: BarChart3, accent: "from-[#1B355E] to-[#294A78]" },
      { module: "officials", title: "Officials", description: "Add officials and give them access", path: "/admin/officials", icon: UserCog, accent: "from-[#7A5C1E] to-[#A67C2E]" },
      { module: "config", title: "Module Permissions", description: "Who can view or edit each module", path: "/admin/module-permissions", icon: ShieldCheck, accent: "from-[#7A5C1E] to-[#A67C2E]", show: hasFullAccess },
      { module: "config", title: "System Configuration", description: "Portal-wide settings", path: "/admin/config", icon: Settings, accent: "from-[#7A5C1E] to-[#A67C2E]", show: hasFullAccess },
      { module: "audit", title: "Audit Log", description: "Every change officials have made", path: "/admin/audit", icon: ScrollText, accent: "from-[#7A5C1E] to-[#A67C2E]" },
    ],
  },
];

/** Official Portal home. The module grid shows ONLY what this account can open. */
export default function OfficialHome() {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  // Hooks run before any early return (React needs the same order every render).
  const bannerRef = useScrollReveal<HTMLDivElement>();
  const isOfficial = Boolean(user && isOfficialRole(user.role));
  const attention = trpc.admin.attention.list.useQuery(undefined, { enabled: isOfficial, retry: false });

  useEffect(() => {
    if (!loading && !isOfficial) navigate("/official/login");
  }, [loading, isOfficial, navigate]);

  if (loading || !user || !isOfficial) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#138A73]" />
      </div>
    );
  }

  const canSee = (card: ModuleCard) =>
    (card.module === null || canAccessModule(user, card.module)) && (!card.show || card.show(user));
  const visibleGroups = CARD_GROUPS.map((g) => ({ ...g, cards: g.cards.filter(canSee) })).filter((g) => g.cards.length > 0);
  const moduleCount = visibleGroups.reduce((n, g) => n + g.cards.length, 0);
  const isSuper = user.role === "superadmin";
  const position = positionLabelOf(user?.officialPosition);
  const waiting = attention.data ?? [];

  return (
    <div className="space-y-8">
      {/* Welcome banner */}
      <div ref={bannerRef} className="msap-reveal relative overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0E2547_0%,#1B355E_52%,#106E5B_100%)] px-6 py-8 text-white shadow-[0_24px_60px_-32px_rgba(27,53,94,.65)] sm:px-10">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border-[28px] border-white/10" />
        <div className="pointer-events-none absolute -bottom-20 -left-12 h-44 w-44 rounded-full bg-[#138A73]/30 blur-3xl" />
        <div className="relative z-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Official Portal
            <span className="text-white/40">·</span>
            {isSuper ? "Super Admin" : position}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Assalam-o-Alaikum, {user?.name?.split(" ")[0] || "Official"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-white/80">
            {isSuper
              ? "You can provision officials and open any module for any of them. Access is always revocable and never self-served."
              : "You have access to the modules below. Need more? Ask the Super Admin to open them for you."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {user?.officialPosition?.startsWith("lc-") && user?.localCouncil && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold backdrop-blur">
                <Users className="h-3.5 w-3.5" /> {user.localCouncil}
              </span>
            )}
            {user?.domain && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold backdrop-blur">
                Domain: {user.domain}
              </span>
            )}
          </div>
        </div>
      </div>

      <AssemblySeat />

      {/* Needs your attention */}
      <section aria-labelledby="attention-heading">
        <h2 id="attention-heading" className="mb-3 flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#1B355E]">
          <Inbox className="h-5 w-5 text-[#138A73]" /> Needs your attention
        </h2>
        {attention.isLoading ? (
          <div className="h-16 animate-pulse rounded-xl border border-[#D9E4E1] bg-white" />
        ) : waiting.length === 0 ? (
          <p className="rounded-xl border border-[#D9E4E1] bg-white p-4 text-sm text-[#5D7086]">
            Nothing is waiting on you right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {waiting.map((item) => (
              <button
                key={item.key}
                onClick={() => navigate(item.path)}
                className={`group flex items-center gap-4 rounded-xl border bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73] ${
                  item.urgent ? "border-amber-300" : "border-[#D9E4E1] hover:border-[#A8D8CD]"
                }`}
              >
                <span
                  className={`flex h-11 min-w-11 items-center justify-center rounded-xl px-2 text-lg font-extrabold ${
                    item.urgent ? "bg-amber-100 text-amber-800" : "bg-[#E7F4F0] text-[#106E5B]"
                  }`}
                >
                  {item.count}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[#1B355E]">{item.label}</span>
                  <span className={`flex items-center gap-1 text-xs ${item.urgent ? "text-amber-700" : "text-[#5D7086]"}`}>
                    {item.urgent && <AlertTriangle className="h-3 w-3" />}
                    {item.detail}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8A9BAE] transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Module groups */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight text-[#1B355E]">Your modules</h2>
          <span className="rounded-full bg-[#E7F4F0] px-3 py-1 text-xs font-bold text-[#106E5B]">
            {moduleCount} available
          </span>
        </div>

        {visibleGroups.length > 0 ? (
          visibleGroups.map((group) => (
            <section key={group.label}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#66788D]">{group.label}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {group.cards.map((card) => (
                  <button
                    key={card.title}
                    onClick={() => navigate(card.path)}
                    className="msap-module-card group relative overflow-hidden rounded-xl border border-[#D9E4E1] bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#A8D8CD] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73]"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${card.accent} text-white shadow-sm transition-transform group-hover:scale-105`}
                      >
                        <card.icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-bold leading-5 text-[#1B355E]">{card.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-[#5D7086]">{card.description}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-[#B9CBC6] bg-white/70 p-10 text-center">
            <UserCog className="mx-auto h-10 w-10 text-[#B9C6D0]" />
            <p className="mt-3 text-sm font-bold text-[#1B355E]">
              No modules opened for you yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-[#5D7086]">
              The Super Admin grants official modules per role. If you expected
              access, ask the Super Admin to open it from the Officials
              Management page.
            </p>
          </div>
        )}
      </div>

      {/* Super Admin quick action */}
      {isSuper && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1B355E]/20 bg-[#EAF1F6] p-5">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B355E]">
              <UserCog className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm text-[#1B355E]">Super Admin actions</p>
              <p className="mt-0.5 text-xs leading-5 text-[#5D7086]">
                Provision officials, assign positions and open/close modules for
                any of them.
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate("/admin/officials")}
            className="rounded-xl bg-[#1B355E] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#294A78]"
          >
            Manage officials
          </button>
        </div>
      )}
    </div>
  );
}
