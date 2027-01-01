/** Voting delegates of a council at the National General Assembly, and who casts its plenary vote. */
import { z } from "zod";
import { LC_TYPES, type LcType } from "./ccc/voteRules";

export type CouncilLimit = {
  /** Most voting delegates, the President included. */
  delegates: number;
  /** Whether the council has a vote in plenary sessions. */
  plenary: boolean;
};
export type CouncilLimits = Record<LcType, CouncilLimit>;

/** Bylaws 8.7.1 and 8.7.2, until the National Office changes them. */
export const DEFAULT_LIMITS: CouncilLimits = {
  "Permanent LC": { delegates: 10, plenary: true },
  "Temporary LC": { delegates: 10, plenary: true },
  "Candidate LC": { delegates: 1, plenary: false },
  "Coordinator Institute": { delegates: 1, plenary: false },
};
const limit = z.object({ delegates: z.number().int().min(0, "A limit can't be below 0").max(100, "A limit can be at most 100"), plenary: z.boolean() });
export const delegationRulesSchema = z.object({
  limits: z.object(Object.fromEntries(LC_TYPES.map((t) => [t, limit])) as Record<LcType, typeof limit>),
  /** Last day on which a President can change the delegation. */
  closesOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date again").nullable(),
});
export type DelegationRules = z.infer<typeof delegationRulesSchema>;

export const delegationInput = z.object({
  userIds: z.array(z.number().int().positive()).min(1, "Choose at least one delegate").max(100),
  plenaryUserId: z.number().int().positive().nullable(),
});
export type DelegationInput = z.infer<typeof delegationInput>;
