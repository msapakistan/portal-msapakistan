import { hasFullAccess } from "@shared/officialPositions";
import {
  NOT_ADMIN_ERR_MSG,
  NOT_OFFICIAL_ERR_MSG,
  NOT_SUPER_ADMIN_ERR_MSG,
  UNAUTHED_ERR_MSG,
} from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import { isOfficialRole } from "../services/memberAccountService";
import { checkRateLimit, rateLimitKey } from "./rateLimit";
import { checkPermission } from "../config/rbac";
import { accessArea, atLeast, higher, type AccessLevel } from "@shared/moduleAccess";
import { accessLevel, hasAccess, isModuleEnabled, officialAccess, type Subject } from "../config/modulePermissionService";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  // tRPC echoes a thrown Error's message by default; only TRPCError messages
  // (auth, validation, rate limit) are user-safe, so unexpected errors get a
  // generic client-facing message while the full detail stays server-side.
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    message:
      error.cause instanceof ZodError
        ? Array.from(new Set(error.cause.issues.map(i => i.message))).join(" ")
        : error instanceof TRPCError ? error.message : "Internal server error.",
  }),
});

export const router = t.router;

const MODULE_PROCEDURE_PREFIXES: Record<string, string> = {
  activities: "activities",
  "admin.activities": "activities",
  "enterprise.activities": "activities",
  events: "events",
  "admin.events": "events",
  "enterprise.events": "events",
  "admin.lc": "config",
  "enterprise.lc": "config",
  elections: "elections",
  "admin.elections": "elections",
  voting: "elections",
  finance: "finance",
  "admin.finance": "finance",
  "enterprise.finance": "finance",
  communications: "communications",
  "admin.communications": "communications",
  "enterprise.communications": "communications",
  plenary: "governance",
  governance: "governance",
  "admin.plenary": "governance",
  "enterprise.governanceDashboard": "governance",
  "enterprise.governanceCalendar": "governance",
  "enterprise.minutes": "governance",
  "enterprise.nga": "governance",
  nef: "nef",
  nrf: "nrf",
  documents: "documents",
  document: "documents",
  "admin.documents": "documents",
  "enterprise.documents": "documents",
  "enterprise.documentUploads": "documents",
  "enterprise.googleDrive": "documents",
  projects: "projects",
  "admin.projects": "projects",
  "enterprise.projects": "projects",
  training: "training",
  "admin.training": "training",
  "enterprise.training": "training",
  meetings: "meetings",
  "enterprise.meetings": "meetings",
  volunteers: "volunteer",
  "enterprise.volunteers": "volunteer",
  recognition: "recognition",
  "enterprise.recognition": "recognition",
  "member": "members",
  membership: "members",
  membershipForm: "members",
  directory: "members",
  cvMaker: "members",
  card: "members",
  "admin.members": "members",
  "admin.councils": "members",
  "admin.nationalOfficials": "members",
  "admin.membershipApplications": "members",
  "admin.consent": "members",
  "admin.card": "members",
  "admin.lifecycle": "members",
  "enterprise.memberLifecycle": "members",
  "enterprise.onboarding": "members",
  opportunity: "recruitment",
  "admin.opportunities": "recruitment",
  "enterprise.applications": "recruitment",
  "enterprise.integrations": "recruitment",
  "myNotifications": "communications",
  myWorkflows: "settings",
  myForms: "settings",
  config: "settings",
  cms: "settings",
  cmsAdmin: "settings",
  "enterprise.disciplinary": "settings",
  "enterprise.safeguarding": "settings",
  "enterprise.feedback": "settings",
  "enterprise.helpdesk": "settings",
  "enterprise.inventory": "settings",
  "enterprise.travel": "settings",
  "enterprise.mfa": "settings",
  "enterprise.impersonation": "settings",
  "enterprise.analytics": "settings",
  "enterprise.skills": "settings",
  "enterprise.committees": "governance",
  "enterprise.importExport": "settings",
  "enterprise.institutions": "members",
  "enterprise.privacy": "settings",
  "enterprise.consent": "settings",
  "enterprise.filters": "settings",
  "enterprise.apiKeys": "settings",
  "enterprise.ops": "settings",
  "enterprise.accessibility": "settings",
  "enterprise.saas": "settings",
  "enterprise.workflows": "settings",
  "enterprise.forms": "settings",
  "enterprise.notifications": "communications",
  "admin.workflows": "settings",
  "admin.forms": "settings",
  "admin.notifications": "communications",
  "admin.disciplinary": "members", // case access is checked per case (President, SupCo, panel)
  "admin.safeguarding": "settings",
  "admin.feedback": "members",
  "admin.helpdesk": "members",
  "admin.inventory": "finance",
  "admin.travel": "members", // any official can request; decisions still need finance access
  "admin.importExport": "settings",
  "admin.analytics": "settings",
  "admin.institutions": "members",
  "admin.councilMembers": "members", // a council board sees only its own members
  "admin.interviews": "recruitment", // a national official sees only the interviews given to them
  "admin.councilApplications": "recruitment", // an LC President or Coordinator sees only the own council's applicants
  "admin.editRequests": "members",
};

export function moduleForProcedurePath(path: string): string | null {
  if (path === "enterprise.nga.isActive") return null;

  const [root, child] = path.split(".");
  if (
    root === "auth" ||
    root === "modulePermissions" ||
    root === "comments" ||
    (root === "admin" && child === "officials") ||
    // The home-page summary checks each module itself.
    (root === "admin" && child === "attention") ||
    // Safeguarding is never switched off: access is checked per report.
    (root === "admin" && child === "safeguarding") ||
    // The super admin must be able to read errors whatever is switched off.
    (root === "admin" && child === "errorLog") ||
    // Super admin only, with its own on/off switch.
    (root === "admin" && child === "bulkImport") ||
    // Members can always download their letter, so it must stay editable.
    (root === "admin" && child === "letter")
  ) {
    return null;
  }

  const prefix = child ? `${root}.${child}` : root;
  const mappedModule = MODULE_PROCEDURE_PREFIXES[prefix];
  if (mappedModule) return mappedModule;
  if (root === "admin" || root === "enterprise") return "settings";
  if (root === "config" || root === "cms" || root === "cmsAdmin") return "settings";
  return null;
}

const enforceModuleAvailability = t.middleware(async ({ ctx, next, path }) => {
  const moduleId = moduleForProcedurePath(path);
  if (moduleId && !isModuleEnabled(moduleId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This module is not available yet. Please contact the Superadmin.",
    });
  }
  // Members' own records run on the members module, and their notices on
  // communications, so those are never closed to them.
  const root = path.split(".")[0];
  const area = moduleId ?? (root.startsWith("my") ? null : MODULE_PROCEDURE_PREFIXES[root]);
  // The bylaws and the governance overview are public, so a signed-in member may read them too.
  if (area && area !== "members" && root !== "governance" && ctx.user && accessLevel(ctx.user, area) === "none") {
    throw new TRPCError({ code: "FORBIDDEN", message: `${accessArea(area)?.label ?? "This module"} is not open to your account.` });
  }
  return next({ ctx });
});

export const publicProcedure = t.procedure.use(enforceModuleAvailability);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireUser);

/**
 * Rate-limited public procedure. Signed-in people each have their own count,
 * because behind the host's proxy everyone shares one address. Other requests
 * count against the socket address (never X-Forwarded-For).
 * Over-limit requests receive tRPC code TOO_MANY_REQUESTS (HTTP 429).
 */
export function rateLimitedProcedure(limit: number, windowMs: number) {
  return publicProcedure.use(
    t.middleware(async opts => {
      const { ctx, next, path } = opts;
      const who = ctx.user ? `user:${ctx.user.id}` : rateLimitKey(ctx.req);
      const result = checkRateLimit(`${path}|${who}`, limit, windowMs);
      if (!result.allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many attempts. Please try again later.",
        });
      }
      return next({ ctx });
    }),
  );
}

export const adminProcedure = publicProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || (ctx.user.role !== 'admin' && !hasFullAccess(ctx.user))) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/**
 * Any authenticated account on the official portal pathway: admins, super
 * admins and provisioned officials. Members are always rejected.
 */
export const officialProcedure = publicProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || !isOfficialRole(ctx.user.role)) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_OFFICIAL_ERR_MSG });
    }
    // An Organizing Committee works with the registrations of its assembly and nothing else of the officials.
    if (ctx.user.officialPosition === "nga-oc" && !/^admin\.attention\./.test(opts.path)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Accounts of an Organizing Committee open the registrations of their assembly only." });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/** Only the super admin and the National President can pass. Powers the officials-management portal. */
export const superAdminProcedure = publicProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!hasFullAccess(ctx.user) || !ctx.user) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: NOT_SUPER_ADMIN_ERR_MSG,
      });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/**
 * Module-guarded procedure.  Checks the per-user module permission store
 * to determine whether the caller has at least `requiredLevel` access for
 * the given module.
 *
 * Superadmins always pass.
 * Officials with an explicit module grant in `officialModuleAccess` are
 * treated as having "edit" access for that module.
 * Everyone else is resolved through the modulePermissionService store.
 *
 * Usage:
 *   moduleGuardedProcedure("activities", "edit").mutation(…)
 *   moduleGuardedProcedure("finance",   "comment").query(…)
 */
export function moduleGuardedProcedure(
  module: string,
  requiredLevel: AccessLevel = "edit",
) {
  return protectedProcedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;

      // Superadmins bypass module-level permissions entirely
      if (hasFullAccess(ctx.user)) {
        return next({ ctx });
      }

      const allowed = hasAccess(ctx.user!, module, requiredLevel);

      if (!allowed) {
        const levelLabel =
          requiredLevel === "edit"
            ? "edit"
            : requiredLevel === "comment"
              ? "comment"
              : "view";
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `You need ${levelLabel} access for the ${module} module.`,
        });
      }

      return next({ ctx });
    }),
  );
}

/** Convenience: module guard requiring "edit" access (the common case). */
export function moduleEditProcedure(module: string) {
  return moduleGuardedProcedure(module, "edit");
}

/** Convenience: module guard requiring at least "comment" access. */
export function moduleCommentProcedure(module: string) {
  return moduleGuardedProcedure(module, "comment");
}

/**
 * Official-procedure gated on one module grant. Admins inherit every official
 * module; super admins inherit everything; officials only pass when the super
 * admin opened the module for them. The "officials" module itself is guarded
 * to the super admin by canAccessModule.
 */
/** True when this user may work in (edit) the module; the same test officialModuleProcedure applies to changes. */
export const userCanUseModule = (user: Subject | null | undefined, module: string): boolean => officialAccess(user, module).level === "edit";

/**
 * Reading needs View, changing anything needs Edit.
 *
 * Many module routes ask for "config". For those the module of the route
 * counts as well: whoever may work in Documents may use the Documents routes.
 */
export function officialRouteLevel(user: Subject, module: string, path: string): AccessLevel {
  const asked = officialAccess(user, module);
  const own = module === "config" ? moduleForProcedurePath(path) : null;
  if (!own || own === "settings") return asked.level;
  const access = officialAccess(user, own);
  return access.source === "person" || access.source === "position" ? access.level : higher(asked.level, access.level);
}

export function officialModuleProcedure(module: string) {
  return officialProcedure.use(
    t.middleware(async ({ ctx, next, path, type }) => {
      const level = officialRouteLevel(ctx.user!, module, path);
      if (!atLeast(level, type === "query" ? "view" : "edit")) {
        throw new TRPCError({ code: "FORBIDDEN", message: level === "none" ? NOT_ADMIN_ERR_MSG : "You can read this page but not change it. Ask the super admin for Edit access." });
      }
      return next({ ctx });
    }),
  );
}

/**
 * Capability-gated procedure. Checks RBAC permissions instead of hardcoded
 * role names. This is the preferred way to authorize operations going forward.
 *
 * Usage:
 *   capabilityProcedure("finance.approve").mutation(...)
 *   capabilityProcedure("member.edit").mutation(...)
 */
export function capabilityProcedure(capability: string) {
  return protectedProcedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;

      // Super admins bypass all capability checks
      if (hasFullAccess(ctx.user)) {
        return next({ ctx });
      }

      const hasPermission = await checkPermission(ctx.user!.id, capability);
      if (!hasPermission) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Missing required capability: ${capability}`,
        });
      }

      return next({ ctx });
    }),
  );
}

/**
 * ANY-of capability check. User must have at least one of the listed capabilities.
 */
export function anyCapabilityProcedure(...capabilities: string[]) {
  return protectedProcedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;

      if (hasFullAccess(ctx.user)) {
        return next({ ctx });
      }

      for (const cap of capabilities) {
        if (await checkPermission(ctx.user!.id, cap)) {
          return next({ ctx });
        }
      }

      throw new TRPCError({
        code: "FORBIDDEN",
        message: `Missing required capabilities: ${capabilities.join(" or ")}`,
      });
    }),
  );
}

/**
 * Feature-flag gated procedure. Rejects with 403 when the named flag is
 * disabled. Super admins always pass regardless of flag state so they can
 * manage the platform even when modules are off.
 *
 * Usage:
 *   featureFlaggedProcedure("elections.engine").query(...)
 */
export function featureFlaggedProcedure(flagKey: string) {
  return protectedProcedure.use(
    t.middleware(async opts => {
      const { ctx, next } = opts;

      // Super admins always bypass feature flags
      if (hasFullAccess(ctx.user)) {
        return next({ ctx });
      }

      const { isFeatureEnabled } = await import("../config/featureFlags");
      const enabled = await isFeatureEnabled(flagKey, {
        userId: ctx.user?.id,
        role: ctx.user?.role ?? undefined,
        environment: process.env.NODE_ENV,
      });

      if (!enabled) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `This feature is not currently enabled. (flag: ${flagKey})`,
        });
      }

      return next({ ctx });
    }),
  );
}
