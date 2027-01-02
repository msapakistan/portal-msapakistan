import { PolicyNotice } from "@/components/Consents";
import { useAuth } from "@/_core/hooks/useAuth";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { isOfficialRole } from "@/_core/access";
import { MSAPLogo } from "@/components/MSAPLogo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useIsMobile } from "@/hooks/useMobile";
import {
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  ClipboardCheck,
  FilePlus2,
  DollarSign,
  FileText,
  Flag,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  Info,
  LifeBuoy,
  ShieldAlert,
  LogOut,
  Megaphone,
  MessageSquareHeart,
  PanelLeft,
  Presentation,
  Scale,
  Settings,
  UserMinus,
  Users,
  Vote,
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState, Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { canSeeMemberPage, hiddenReason, type Audience } from "@/lib/memberNav";
import { trpc } from "@/lib/trpc";

type NavItem = { icon: typeof LayoutDashboard; label: string; path: string; module: string | null; audience: Audience; /** Reached from another page, so not in the menu. */ hidden?: boolean };

// Grouped so members see their own things first. Who sees what: lib/memberNav.ts.
const navItems: NavItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/dashboard", module: null, audience: "everyone" },
  { icon: IdCard, label: "Membership Card", path: "/membership-card", module: "members", audience: "everyone" },
  { icon: FileText, label: "Membership Letter", path: "/membership-letter", module: null, audience: "everyone" },
  { icon: Award, label: "My achievements", path: "/my-achievements", module: null, audience: "everyone" },
  { icon: UserMinus, label: "My position", path: "/my-position", module: null, audience: "everyone" },
  { icon: FolderOpen, label: "Activities", path: "/activities", module: "activities", audience: "everyone" },
  { icon: Calendar, label: "Events", path: "/events", module: "events", audience: "everyone" },
  { icon: GraduationCap, label: "Training", path: "/training", module: "training", audience: "everyone" },
  { icon: Briefcase, label: "Opportunities", path: "/opportunities", module: "recruitment", audience: "everyone" },
  { icon: Vote, label: "NGA / SGA Elections", path: "/nga/elections", module: "elections", audience: "everyone" },
  // Only while a call is open, or for someone who registered.
  { icon: Flag, label: "NGA / SGA Registration", path: "/nga/register", module: null, audience: "everyone" },
  // Only for the plenary team of an assembly.
  { icon: Presentation, label: "Plenary Presentation", path: "/plenary-slides", module: null, audience: "everyone" },
  { icon: Megaphone, label: "Updates", path: "/communications", module: "communications", audience: "everyone" },
  { icon: Users, label: "Directory", path: "/directory", module: "members", audience: "everyone" },
  { icon: BookOpen, label: "CV Builder", path: "/cv-maker", module: "members", audience: "everyone" },
  // Only for members with a role in the module.
  { icon: FilePlus2, label: "NEF", path: "/nef", module: "nef", audience: "role" },
  { icon: ClipboardCheck, label: "NRF", path: "/nrf", module: "nrf", audience: "role" },
  { icon: DollarSign, label: "Expense claims", path: "/finance", module: "finance", audience: "role" },
  { icon: FolderKanban, label: "Projects", path: "/projects", module: "projects", audience: "role" },
  { icon: Calendar, label: "Meetings", path: "/meetings", module: "meetings", audience: "role" },
  // Only for NGA delegates and voting members.
  { icon: Flag, label: "NGA Portal", path: "/nga", module: "governance", audience: "delegate" },
  { icon: Scale, label: "Plenary", path: "/plenary", module: "governance", audience: "delegate", hidden: true },
  { icon: Vote, label: "Voting", path: "/voting", module: "governance", audience: "delegate", hidden: true },
  { icon: Scale, label: "Bylaws", path: "/bylaws", module: null, audience: "everyone" },
  { icon: Info, label: "About MSA-Pakistan", path: "/guide", module: null, audience: "everyone" },
  { icon: LifeBuoy, label: "Help and feedback", path: "/help", module: null, audience: "everyone" },
  { icon: ShieldAlert, label: "Report a concern", path: "/report-concern", module: null, audience: "everyone" },
  { icon: MessageSquareHeart, label: "Give feedback", path: "/feedback", module: null, audience: "everyone", hidden: true },
  { icon: Settings, label: "Settings", path: "/settings", module: null, audience: "everyone" },
];


const SIDEBAR_WIDTH_KEY = "msap-sidebar-width";
const DEFAULT_WIDTH = 272;
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

function initialsOf(name: string | null | undefined): string {
  if (!name) return "M";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  const { loading, user } = useAuth();
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  // Authenticated shell: unauthenticated visitors are sent to /login and
  // returned to the page they tried to open after signing in. Officials never
  // see the member portal - their session is pushed to the Official Portal.
  useEffect(() => {
    if (loading) return;
    if (typeof window === "undefined") return;
    if (!user) {
      const next = window.location.pathname + window.location.search;
      window.location.href = `/login?next=${encodeURIComponent(next)}`;
      return;
    }
    if (isOfficialRole(user.role)) {
      window.location.href = "/official";
    }
  }, [loading, user]);

  // Show nothing while loading or redirecting — prevents sidebar flash
  if (loading || !user) {
    return null;
  }

  // Officials should never see the member layout
  if (isOfficialRole(user.role)) {
    return null;
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": `${sidebarWidth}px`,
        } as CSSProperties
      }
    >
      <MemberLayoutContent setSidebarWidth={setSidebarWidth}>
        {children}
      </MemberLayoutContent>
    </SidebarProvider>
  );
}

type MemberLayoutContentProps = {
  children: React.ReactNode;
  setSidebarWidth: (width: number) => void;
};

function MemberLayoutContent({ children, setSidebarWidth }: MemberLayoutContentProps) {
  const { user, logout } = useAuth();
  const moduleAccess = useModuleAccess();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar, setOpenMobile } = useSidebar();
  const isCollapsed = state === "collapsed";
  const isMobile = useIsMobile();
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);

  const here = location.split("?")[0];
  const activeItem = navItems.find((item) => here === item.path) ?? navItems.find((item) => here.startsWith(`${item.path}/`));
  // Notices only appear for a member who has one.
  const notices = trpc.member.notices.mine.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const officeNotices = trpc.member.officeNotices.mine.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const unread = (officeNotices.data ?? []).filter((n) => !n.read).length;
  const noticeItem: NavItem | null = (notices.data ?? []).length || (officeNotices.data ?? []).length
    ? { icon: Bell, label: unread ? `Notices (${unread})` : "Notices", path: "/notices", module: null, audience: "everyone" }
    : null;
  // Only for members who hold a position, or have a case about one.
  const position = trpc.departure.concernsMe.useQuery(undefined, { staleTime: Infinity, retry: false });
  const assembly = trpc.assembly.home.useQuery(undefined, { retry: false, staleTime: 60_000 }).data;
  const onPlenaryTeam = trpc.plenarySlides.mine.useQuery(undefined, { retry: false, staleTime: 60_000 }).data;
  const visibleNavItems = [
    ...navItems.filter((item) => !item.hidden && canSeeMemberPage(item, moduleAccess) && (item.path !== "/my-position" || position.data) && (item.path !== "/plenary-slides" || onPlenaryTeam) && (item.path !== "/nga/register" || Boolean(assembly?.call && (assembly.open || assembly.registration)))),
  ];
  if (noticeItem) visibleNavItems.splice(1, 0, noticeItem);
  const blockedReason = activeItem ? hiddenReason(activeItem, moduleAccess) : null;

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const sidebarLeft = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = e.clientX - sidebarLeft;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth);
      }
    };
    const handleMouseUp = () => setIsResizing(false);

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  const handleNavigate = (path: string) => {
    setOpenMobile(false);
    setLocation(path);
  };

  const handleLogout = async () => {
    await logout();
    setLocation("/login");
  };

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar collapsible="icon" className="border-r-0" disableTransition={isResizing}>
          {/* Brand header */}
          <SidebarHeader className="h-16 justify-center">
            <div className="flex items-center gap-2 px-2 transition-all w-full">
              <button
                onClick={toggleSidebar}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[#E7F4F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73]"
                aria-label="Toggle navigation"
              >
                <PanelLeft className="h-4 w-4 text-[#5D7086]" />
              </button>
              {!isCollapsed && (
                <MSAPLogo variant="horizontal-compact" tone="brand" className="w-36" />
              )}
            </div>
          </SidebarHeader>

          {/* Navigation */}
          <SidebarContent className="gap-0">
            <SidebarMenu className="px-2 py-1">
              {visibleNavItems.map((item) => {
                const isActive = item.path === (activeItem?.path ?? here);
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => handleNavigate(item.path)}
                      tooltip={item.label}
                      className={`h-10 transition-all ${
                        isActive ? "font-semibold shadow-[inset_2.5px_0_0_#106E5B]" : "font-normal"
                      }`}
                    >
                      <item.icon
                        className={`h-4 w-4 ${isActive ? "text-[#106E5B]" : "text-[#5D7086]"}`}
                      />
                      <span className="flex-1 text-left">{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarContent>

          {/* User footer */}
          <SidebarFooter className="border-t border-[#E7EFEC] p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-[#E7F4F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73] group-data-[collapsible=icon]:justify-center">
                  <Avatar className="h-9 w-9 shrink-0 border border-[#D9E4E1] bg-[linear-gradient(135deg,#1B355E,#138A73)]">
                    {user?.profilePhotoUrl && <AvatarImage src={user.profilePhotoUrl} alt="" className="object-cover object-[50%_25%]" />}
                    <AvatarFallback className="bg-transparent text-xs font-bold text-white">
                      {initialsOf(user?.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                    <p className="truncate text-sm font-semibold leading-none text-[#1B355E]">
                      {user?.name || "MSAP Member"}
                    </p>
                    <p className="mt-1.5 truncate text-xs text-[#66788D]">
                      {user?.email || ""}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem
                  onClick={() => handleNavigate("/settings")}
                  className="cursor-pointer"
                >
                  <Settings className="mr-2 h-4 w-4" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="cursor-pointer text-red-600 focus:text-red-600"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>

        {/* Drag-to-resize handle */}
        <div
          className={`absolute top-0 right-0 h-full w-1 cursor-col-resize transition-colors hover:bg-[#138A73]/30 ${
            isCollapsed ? "hidden" : ""
          }`}
          onMouseDown={() => {
            if (isCollapsed) return;
            setIsResizing(true);
          }}
          style={{ zIndex: 50 }}
        />
      </div>

      <SidebarInset>
        {/* Mobile top bar */}
        {isMobile && (
          <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#D9E4E1] bg-white/95 px-2 backdrop-blur supports-[backdrop-filter]:backdrop-blur">
            <div className="flex items-center gap-2">
              <SidebarTrigger className="h-9 w-9 rounded-lg text-[#1B355E]" />
              <span className="text-sm font-semibold tracking-tight text-[#1B355E]">
                {activeItem?.label ?? "Menu"}
              </span>
            </div>
            <MSAPLogo variant="horizontal-compact" tone="brand" className="w-28" />
          </div>
        )}
        <main className="flex-1">
          {blockedReason ? (
            <div className="mx-auto max-w-3xl px-6 py-16 text-center" role="status">
              <h1 className="text-xl font-semibold text-[#1B355E]">Not part of your membership</h1>
              <p className="mt-2 text-sm text-[#66788D]">{blockedReason}</p>
              <a href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-[#138A73] hover:underline">Back to your dashboard</a>
            </div>
          ) : <>{user?.role === "user" && <PolicyNotice />}<Suspense fallback={<PageLoading />}>{children}</Suspense></>}
        </main>
      </SidebarInset>
    </>
  );
}
