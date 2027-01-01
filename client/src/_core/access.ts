/**
 * Client-side mirror of the server's official-role & module-access rules.
 *
 * These helpers only drive navigation and what the UI offers. The server
 * re-validates every gate (officialModuleProcedure / superAdminProcedure), so
 * a member can never open an official module even by forging a URL.
 *
 * Role model (minimal, extensible):
 *   user       - member portal only (/login, member dashboard)
 *   official   - official portal (/official/login); sees the modules of the
 *                position, and what the super admin set at Module Permissions
 *   admin      - official portal; inherits every official module
 *   superadmin - official portal; everything, plus officials management and
 *                the power to provision/delegate any official
 */

import { accessArea, type AccessLevel } from "@shared/moduleAccess";
import { hasFullAccess, OFFICIAL_POSITION_LABELS as POSITION_LABELS } from "@shared/officialPositions";

/** Module keys grantable to officials. "officials" is super-admin reserved. */
export const OFFICIAL_MODULES = [
  "dashboard",
  "activities",
  "events",
  "elections",
  "finance",
  "documents",
  "communications",
  "plenary",
  "nef",
  "nrf",
  "config",
  "modules",
  "governance",
  "governance-config",
  "lifecycle",
  "cards",
  "audit",
  "members",
] as const;
export type OfficialModule = (typeof OFFICIAL_MODULES)[number];

export const OFFICIAL_POSITION_LABELS: Record<string, string> = POSITION_LABELS;

export const OFFICIAL_MODULE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  activities: "Activities",
  events: "Events",
  elections: "Elections",
  finance: "Finance",
  documents: "Documents",
  communications: "Communications",
  plenary: "Plenary",
  nef: "NEF",
  nrf: "NRF",
  config: "System Configuration",
  modules: "Module Management",
  governance: "Governance",
  "governance-config": "Governance Config",
  lifecycle: "Membership Lifecycle",
  cards: "Card Queue",
  audit: "Audit Log",
  members: "Membership Applications",
  officials: "Officials Management",
};

export const OFFICIAL_MODULE_DESCRIPTIONS: Record<string, string> = {
  dashboard: "Overall statistics and quick actions",
  activities: "Activities of every term and their certificates",
  events: "NGA, SGA, OGA and other events",
  elections: "EB, TO and SupCo election management",
  finance: "Budgets, transactions and financial reports",
  documents: "Document management and BCP workflow",
  communications: "Announcements, publications and VPPRC approvals",
  plenary: "Plenary sessions and quorum tracking",
  nef: "National Enrollment Form: proposing activities",
  nrf: "National Report Form: reporting activities",
  config: "Portal-wide system settings",
  modules: "Module statistics and management",
  governance: "Governance overview and config",
  "governance-config": "Governance system settings",
  lifecycle: "Audited suspend / terminate / reinstate cases",
  cards: "Approve holder signatures and card re-issues",
  audit: "Audit trail of all admin actions",
  members: "Verify membership applications and issue portal access",
  officials: "Provision officials and open modules for them",
};

/** Minimal structural shape of the session user (from auth.me). */
export type PortalUserLike = {
  role?: string | null;
  moduleAccess?: string[] | null;
  officialPosition?: string | null;
  termEnd?: string | Date | null;
  /** Level on the official pages of each area, worked out by the server. */
  access?: Record<string, AccessLevel>;
};

export function isOfficialRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superadmin" || role === "official";
}

export function isSuperAdmin(role: string | null | undefined): boolean {
  return role === "superadmin";
}

/** What the user may do on a module's official pages. The server decides and sends it with the session. */
export function officialLevel(user: PortalUserLike | null | undefined, module: string): AccessLevel {
  if (!user || !isOfficialRole(user.role)) return "none";
  if (hasFullAccess(user)) return "edit";
  return user.access?.[accessArea(module)?.id ?? ""] ?? "none";
}

/** Whether a user may open an official module, at least to read it. */
export const canAccessModule = (user: PortalUserLike | null | undefined, module: string): boolean => officialLevel(user, module) !== "none";

export function positionLabelOf(
  position: string | null | undefined
): string {
  if (!position) return "Official";
  return OFFICIAL_POSITION_LABELS[position] ?? position;
}
