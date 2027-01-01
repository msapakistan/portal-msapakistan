import type { ModuleAccessResult } from "@/hooks/useModuleAccess";

/**
 * Who a member page is for.
 *  - "everyone": every member, once its module is switched on.
 *  - "role": members given a working role in that module (an activity
 *    coordinator filing NEF, NRF or expense claims, a project lead). The
 *    super admin grants these per person; a plain member doesn't see them.
 *  - "delegate": NGA delegates and voting members (governance access of
 *    "comment" or more), for Plenary, NGA and Voting.
 */
export type Audience = "everyone" | "role" | "delegate";

export type MemberPage = { path: string; module: string | null; audience: Audience };

export function canSeeMemberPage(page: Pick<MemberPage, "module" | "audience">, access: ModuleAccessResult): boolean {
  if (!page.module) return true;
  // Never list gated pages until we know; avoids showing everything first.
  if (access.loading) return false;
  if (!access.isModuleEnabled(page.module)) return false;
  if (!access.hasAccess(page.module, "view")) return false;
  if (page.audience === "role") return access.hasAccess(page.module, "edit");
  if (page.audience === "delegate") return access.hasAccess("governance", "comment");
  return true;
}

/** Why a page can't be opened, for someone who follows a link straight to it. */
export function hiddenReason(page: Pick<MemberPage, "module" | "audience">, access: ModuleAccessResult): string | null {
  if (!page.module || access.loading) return null;
  if (!access.isModuleEnabled(page.module)) return "This section hasn't been opened yet.";
  if (!access.hasAccess(page.module, "view")) return "This section is not open to your account.";
  if (page.audience === "role" && !access.hasAccess(page.module, "edit")) {
    return "This section is for members with a role in it, such as activity coordinators. Ask your local council if you need it.";
  }
  if (page.audience === "delegate" && !access.hasAccess("governance", "comment")) {
    return "This section is for NGA delegates and voting members.";
  }
  return null;
}
