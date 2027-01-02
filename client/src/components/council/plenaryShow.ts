import { useEffect, useMemo } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { trpc } from "@/lib/trpc";

type Show = inferRouterOutputs<AppRouter>["plenarySlides"]["show"];
export type EditData = NonNullable<Show["edit"]>;
export type EditSlide = EditData["slides"][number];

/** The presentation of an assembly. It follows the portal and the team within a few seconds; each picture is fetched once. */
export function usePlenaryShow(assembly: number, slide?: string) {
  const utils = trpc.useUtils(), query = trpc.plenarySlides.show.useQuery({ assembly }, { staleTime: Infinity, refetchOnWindowFocus: false }), d = query.data, { refetch } = query;
  const pulse = trpc.plenarySlides.pulse.useQuery({ assembly, slide }, { refetchInterval: 3000, refetchIntervalInBackground: true, retry: false, placeholderData: (old) => old }).data;
  const version = pulse?.version, shown = d?.version;
  useEffect(() => { if (version && shown && version !== shown) { void refetch(); void utils.plenarySlides.list.invalidate(); } }, [version, shown, refetch, utils]);
  const found = trpc.useQueries((t) => (d?.pictures ?? []).map((name) => t.plenarySlides.picture({ assembly, name }, { staleTime: Infinity, gcTime: 3_600_000, refetchOnWindowFocus: false })));
  const loaded = found.map((f) => (f.data ? 1 : 0)).join("");
  const pictures = useMemo(() => Object.fromEntries((d?.pictures ?? []).map((name, i) => [name, found[i]?.data])), [d?.pictures, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = useMemo(() => d && { ...d, pictures }, [d, pictures]);
  return { show, error: query.error, refetch, others: pulse?.others ?? [] };
}
