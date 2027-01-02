import { hasFullAccess } from "@shared/officialPositions";
import { useAuth } from "@/_core/hooks/useAuth";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { ModuleAccessBadge } from "@/components/ModuleAccessBadge";
import {
  canAccessModule,
  officialLevel,
  isOfficialRole,
  positionLabelOf,
} from "@/_core/access";
import { MSAPLogo } from "@/components/MSAPLogo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { trpc } from "@/lib/trpc";
import { useIsMobile } from "@/hooks/useMobile";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutDashboard, LogOut, ShieldCheck, Menu } from "lucide-react";
import { OFFICIAL_MENU, outOfReach, PLENARY_SLIDES_PAGE, type MenuGroup } from "@/lib/officialMenu";
import { useCallback, useEffect, useState, Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { useLocation } from "wouter";

/**
 * Technical settings pages: shown only to the super admin and the IT
 * Manager (President's decisions, 2026-12-24 and 2027-01-01). Other officials never see them in the sidebar, and
 * opening one directly shows a short explanation instead of the page.
 */
export const SUPER_ADMIN_ONLY_PATHS = new Set([
  "/admin/workflows",
  "/admin/forms",
  "/admin/notifications",
  "/admin/bulk-import",
  "/admin/analytics",
  "/admin/feature-flags",
  "/admin/i18n",
  "/admin/page-builder",
  "/admin/google-drive",
  "/admin/ops",
  "/admin/errors",
  "/admin/institutions",
  "/admin/privacy",
  "/admin/mfa",
  "/admin/impersonation",
  "/admin/accessibility",
  "/admin/module-permissions",
  "/admin/config",
  "/admin/modules",
  "/admin/governance-config",
  "/admin/saas",
]);

/** The IT Manager runs the technical pages, but not who may do what. */
const NOT_FOR_IT = new Set(["/admin/module-permissions", "/admin/bulk-import", "/admin/impersonation"]);
const mayOpenTechnical = (user: Parameters<typeof hasFullAccess>[0] & object, path: string) =>
  hasFullAccess(user) || !SUPER_ADMIN_ONLY_PATHS.has(path) ||
  (user.officialPosition === "it-manager" && !NOT_FOR_IT.has(path));

/** Marks the modules someone can open but not change. */
const readOnlyLevel = (user: Parameters<typeof officialLevel>[0], module: string | null) => {
  const level = module ? officialLevel(user, module) : "edit";
  return level === "edit" || level === "none" ? null : level;
};

function initialsOf(name: string | null | undefined): string {
  if (!name) return "O";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export default function OfficialLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const moduleAccess = useModuleAccess();
  const [location, setLocation] = useLocation();
  const onPlenaryTeam = Boolean(trpc.plenarySlides.mine.useQuery(undefined, { enabled: Boolean(user), retry: false, staleTime: 60_000 }).data);
  const isMobile = useIsMobile();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set(["Overview"])
  );

  // Filter groups to only show accessible items — must be before the useEffect
  // that references it, so it cannot live after the early returns.
  const visibleGroups = user
    ? OFFICIAL_MENU.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            (hasFullAccess(user) && item.path === "/admin/module-permissions") ||
            (!outOfReach(user, item) && mayOpenTechnical(user, item.path) &&
              (!item.module || moduleAccess.isModuleEnabled(item.module)) &&
              (!item.available || moduleAccess.isModuleEnabled(item.available)) &&
              (!item.module || canAccessModule(user, item.module)) &&
              (!item.show || item.show(user)) && (item.path !== PLENARY_SLIDES_PAGE || onPlenaryTeam))
        ),
      })).filter((group) => group.items.length > 0)
    : [];

  // Redirect if not authenticated or wrong role
  useEffect(() => {
    if (loading) return;
    if (typeof window === "undefined") return;
    if (!user) {
      const next = window.location.pathname + window.location.search;
      window.location.href = `/official/login?next=${encodeURIComponent(next)}`;
      return;
    }
    if (!isOfficialRole(user.role)) {
      window.location.href = "/dashboard";
    }
  }, [loading, user]);

  // Auto-expand the group containing the active page
  const activePath = location.split("?")[0];
  const allItems = OFFICIAL_MENU.flatMap((group) => group.items);
  // A page under a menu entry, such as one election, belongs to the closest entry.
  const activeNavItem = allItems.find((item) => item.path === activePath) ?? [...allItems].sort((a, b) => b.path.length - a.path.length).find((item) => activePath.startsWith(`${item.path}/`));
  const activeEntry = activeNavItem?.path ?? activePath;
  const moduleUnavailable =
    activePath !== "/admin/module-permissions" &&
    !moduleAccess.loading &&
    Boolean(activeNavItem?.module ?? activeNavItem?.available) &&
    !moduleAccess.isModuleEnabled(activeNavItem?.module ?? activeNavItem?.available ?? "");
  useEffect(() => {
    for (const group of visibleGroups) {
      if (group.items.some((item) => item.path === activeEntry)) {
        setExpandedGroups((prev) => {
          if (prev.has(group.label)) return prev;
          const next = new Set(prev);
          next.add(group.label);
          return next;
        });
        break;
      }
    }
  }, [activeEntry]);

  const toggleGroup = useCallback((label: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }, []);

  const handleNavigate = useCallback(
    (path: string) => {
      setLocation(path);
      setMobileOpen(false);
    },
    [setLocation]
  );

  const handleLogout = async () => {
    await logout();
    setLocation("/official/login");
  };

  if (loading) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center bg-[#F4F8F7]">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-10 w-10 border-3 border-[#E7F4F0] border-t-[#138A73]" />
          <p className="text-sm text-[#5D7086] font-medium">Loading portal…</p>
        </div>
      </div>
    );
  }

  if (!user || !isOfficialRole(user.role)) {
    return null;
  }

  return (
    <div className="msap-page min-h-screen bg-[#F4F8F7]">
      {/* ─── Header ──────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-[#D9E4E1] bg-white/95 backdrop-blur supports-[backdrop-filter]:backdrop-blur">
        <div className="mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Logo + mobile toggle */}
          <div className="flex items-center gap-2">
            {isMobile && (
              <button
                onClick={() => setMobileOpen((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#1B355E] hover:bg-[#E7F4F0] transition-colors"
                aria-label="Toggle navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            {!isMobile && (
              <button
                onClick={() => setCollapsed((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5D7086] hover:bg-[#E7F4F0] hover:text-[#1B355E] transition-colors"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {collapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
            )}
            <button
              onClick={() => handleNavigate("/official")}
              className="flex items-center gap-2.5 rounded-lg transition-opacity hover:opacity-80"
              aria-label="MSA Pakistan official home"
            >
              <MSAPLogo
                variant="horizontal-compact"
                tone="brand"
                className={collapsed && !isMobile ? "w-8" : "w-32 sm:w-36"}
              />
              {(!collapsed || isMobile) && (
                <span className="hidden items-center gap-1 rounded-full bg-[#1B355E] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.15em] text-white sm:inline-flex">
                  <ShieldCheck className="h-3 w-3" /> Official
                </span>
              )}
            </button>
          </div>

          {/* Right: User menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#F0F5F3] transition-colors"
                aria-label={`Account menu for ${user?.name || "official"}`}
              >
                <Avatar className="h-8 w-8 border border-[#D9E4E1] bg-[linear-gradient(135deg,#1B355E,#138A73)]">
                  <AvatarFallback className="bg-transparent text-xs font-bold text-white">
                    {initialsOf(user?.name)}
                  </AvatarFallback>
                </Avatar>
                {(!collapsed || isMobile) && (
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-[160px] truncate text-sm font-semibold text-[#1B355E]">
                      {user?.name || "Official"}
                    </span>
                    <span className="block text-[11px] text-[#106E5B]">
                      {user?.role === "superadmin" ? "Super Admin" : positionLabelOf(user?.officialPosition)}
                    </span>
                  </span>
                )}
                <ChevronDown className="hidden h-3.5 w-3.5 text-[#5D7086] sm:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                onClick={() => handleNavigate("/official")}
                className="cursor-pointer"
              >
                <LayoutDashboard className="mr-2 h-4 w-4" /> Official Home
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleLogout}
                className="cursor-pointer text-red-600 focus:text-red-600"
              >
                <LogOut className="mr-2 h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Mobile horizontal nav */}
        {isMobile && mobileOpen && (
          <div className="border-t border-[#E7F4F0] bg-white px-3 py-2 max-h-[60vh] overflow-y-auto">
            <SidebarNav
              groups={visibleGroups}
              activePath={activeEntry}
              expandedGroups={expandedGroups}
              toggleGroup={toggleGroup}
              onNavigate={handleNavigate}
              collapsed={false}
              moduleAccess={moduleAccess}
            />
          </div>
        )}
      </header>

      <div className="mx-auto max-w-[1600px] flex">
        {/* ─── Desktop Sidebar ────────────────────────────────────── */}
        {!isMobile && (
          <aside
            className={`sticky top-14 h-[calc(100vh-3.5rem)] shrink-0 overflow-y-auto border-r border-[#E7F4F0] bg-white transition-all duration-200 ${
              collapsed ? "w-16" : "w-64"
            }`}
          >
            <nav className="p-3 space-y-0.5">
              {visibleGroups.map((group) => {
                const isExpanded = expandedGroups.has(group.label);
                const hasActive = group.items.some(
                  (item) => item.path === activeEntry
                );

                // Collapsed mode: show only icons for active group items
                if (collapsed) {
                  if (hasActive || isExpanded) {
                    return group.items.map((item) => {
                      const isActive = activeEntry === item.path;
                      const badgeLevel = readOnlyLevel(user, item.module);
                      return (
                        <button
                          key={item.path}
                          onClick={() => handleNavigate(item.path)}
                          aria-label={item.label}
                          aria-current={isActive ? "page" : undefined}
                          title={`${item.label}${badgeLevel && user?.role !== "superadmin" ? ` (${badgeLevel})` : ""}`}
                          className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                            isActive
                              ? "bg-[#E7F4F0] text-[#106E5B]"
                              : "text-[#5D7086] hover:bg-[#F0F5F3] hover:text-[#1B355E]"
                          }`}
                        >
                          <item.icon className="h-4.5 w-4.5" />
                          {badgeLevel && user?.role !== "superadmin" && (
                            <ModuleAccessBadge level={badgeLevel} compact className="absolute -bottom-0.5 -right-0.5" />
                          )}
                        </button>
                      );
                    });
                  }
                  return null;
                }

                return (
                  <div key={group.label}>
                    <button
                      onClick={() => toggleGroup(group.label)}
                      aria-expanded={isExpanded}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                        hasActive
                          ? "text-[#106E5B]"
                          : "text-[#8A9BAE] hover:text-[#1B355E] hover:bg-[#F8FAF9]"
                      }`}
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    <div
                      className={`overflow-hidden transition-all duration-200 ${
                        isExpanded ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0"
                      }`}
                    >
                      <div className="ml-1 space-y-0.5 border-l-2 border-[#E7F4F0] pl-3 py-1">
                        {group.items.map((item) => {
                          const isActive = activeEntry === item.path;
                          const badgeLevel = readOnlyLevel(user, item.module);
                          return (
                            <button
                              key={item.path}
                              onClick={() => handleNavigate(item.path)}
                              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                                isActive
                                  ? "bg-[#E7F4F0] text-[#106E5B] font-semibold shadow-[inset_2px_0_0_#106E5B]"
                                  : "text-[#5D7086] hover:bg-[#F0F5F3] hover:text-[#1B355E]"
                              }`}
                            >
                              <item.icon
                                className={`h-4 w-4 shrink-0 ${
                                  isActive ? "text-[#106E5B]" : ""
                                }`}
                              />
                              <span className="truncate flex-1 text-left">{item.label}</span>
                              {badgeLevel && user?.role !== "superadmin" && (
                                <ModuleAccessBadge level={badgeLevel} compact className="ml-auto shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </nav>
          </aside>
        )}

        {/* ─── Main Content ───────────────────────────────────────── */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6">
          {user &&
            user.role === "official" &&
            user.termEnd &&
            new Date(user.termEnd).getTime() < Date.now() && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <strong>⚠ Term Expired (§9.2.1).</strong> Your official term has
                ended. Contact the Super Admin to renew.
              </div>
            )}
          {user && !mayOpenTechnical(user, location.split("?")[0]) ? (
            <div className="mx-auto max-w-3xl py-16 text-center" role="status">
              <h1 className="text-xl font-semibold text-[#1B355E]">Super admin only</h1>
              <p className="mt-2 text-sm text-[#66788D]">
                This is a technical settings page. Only the super admin can open it.
              </p>
            </div>
          ) : moduleUnavailable ? (
            <div className="mx-auto max-w-3xl py-16 text-center" role="status">
              <h1 className="text-xl font-semibold text-[#1B355E]">Module not available yet</h1>
              <p className="mt-2 text-sm text-[#66788D]">
                {hasFullAccess(user) ? <>Switch it on at <a href="/admin/module-permissions" className="font-semibold text-[#106E5B] underline">Module Permissions</a>.</> : "The super admin has not opened this module."}
              </p>
            </div>
          ) : activeNavItem?.module && !canAccessModule(user, activeNavItem.module) ? (
            <div className="mx-auto max-w-3xl py-16 text-center" role="status">
              <h1 className="text-xl font-semibold text-[#1B355E]">{activeNavItem.label} is not open to your account</h1>
              <p className="mt-2 text-sm text-[#66788D]">Ask the super admin if you need it.</p>
            </div>
          ) : (
            <>
              {activeNavItem && readOnlyLevel(user, activeNavItem.module) && (
                <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">You can read this page, but not change anything on it.</p>
              )}
              <Suspense fallback={<PageLoading />}>{children}</Suspense>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

// ─── Sidebar Nav (shared between mobile and collapsed desktop) ──────────
function SidebarNav({
  groups,
  activePath,
  expandedGroups,
  toggleGroup,
  onNavigate,
  collapsed,
  moduleAccess,
}: {
  groups: MenuGroup[];
  activePath: string;
  expandedGroups: Set<string>;
  toggleGroup: (label: string) => void;
  onNavigate: (path: string) => void;
  collapsed: boolean;
  moduleAccess: ReturnType<typeof useModuleAccess>;
}) {
  const { user } = useAuth();
  return (
    <nav className="space-y-0.5">
      {groups.map((group) => {
        const isExpanded = expandedGroups.has(group.label);
        const hasActive = group.items.some((item) => item.path === activePath);

        return (
          <div key={group.label}>
            <button
              onClick={() => toggleGroup(group.label)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                hasActive
                  ? "text-[#106E5B]"
                  : "text-[#8A9BAE] hover:text-[#1B355E] hover:bg-[#F8FAF9]"
              }`}
            >
              <span>{group.label}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  isExpanded ? "rotate-180" : ""
                }`}
              />
            </button>
            <div
              className={`overflow-hidden transition-all duration-200 ${
                isExpanded ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0"
              }`}
            >
              <div className="ml-1 space-y-0.5 border-l-2 border-[#E7F4F0] pl-3 py-1">
                {group.items.map((item) => {
                  const isActive = activePath === item.path;
                  const badgeLevel = readOnlyLevel(user, item.module);
                  return (
                    <button
                      key={item.path}
                      onClick={() => onNavigate(item.path)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                        isActive
                          ? "bg-[#E7F4F0] text-[#106E5B] font-semibold shadow-[inset_2px_0_0_#106E5B]"
                          : "text-[#5D7086] hover:bg-[#F0F5F3] hover:text-[#1B355E]"
                      }`}
                    >
                      <item.icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? "text-[#106E5B]" : ""
                        }`}
                      />
                      <span className="truncate flex-1 text-left">{item.label}</span>
                      {badgeLevel && user?.role !== "superadmin" && (
                        <ModuleAccessBadge level={badgeLevel} compact className="ml-auto shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
