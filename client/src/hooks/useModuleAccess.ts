import { accessArea, atLeast, type AccessLevel } from "@shared/moduleAccess";
import { trpc } from "@/lib/trpc";

export type ModuleAccessLevel = AccessLevel;

export interface ModuleAccessResult {
  /** Whether the user has at least the required level for a module. */
  hasAccess: (moduleId: string, required: AccessLevel) => boolean;
  /** Whether the super admin has opened the module. */
  isModuleEnabled: (moduleId: string) => boolean;
  /** Whether the query is still loading. */
  loading: boolean;
}

/** What the signed-in person may do in each module, on the member or the official side. */
export function useModuleAccess(): ModuleAccessResult {
  const { data, isLoading } = trpc.modulePermissions.myAccess.useQuery(undefined, { staleTime: 60_000 });
  const isModuleEnabled = (moduleId: string): boolean => {
    const module = accessArea(moduleId)?.module;
    if (!module || module === "members") return true;
    return data ? data.enabledModules[module] ?? true : isLoading;
  };
  const hasAccess = (moduleId: string, required: AccessLevel): boolean =>
    Boolean(data) && atLeast(data!.access[accessArea(moduleId)?.id ?? ""] ?? "view", required);
  return { hasAccess, isModuleEnabled, loading: isLoading };
}
