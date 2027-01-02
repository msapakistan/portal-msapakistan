/** Who works with the plenary presentation of an assembly. The Chair and Vice Chair decide. */
import { z } from "zod";

export const PLENARY_ROLES = { chair: "Chairperson", vice: "Vice Chairperson", secretary: "Plenary Secretary", returning: "Returning Officer", ccc: "CCC", financial: "Financial Committee", other: "Plenary team" } as const;
export type PlenaryRole = keyof typeof PLENARY_ROLES;
export const PLENARY_LEVELS = { view: "Can open and download", edit: "Can also change slides", none: "No access" } as const;
export type PlenaryLevel = keyof typeof PLENARY_LEVELS;
export type PlenarySeat = { userId: number; role: PlenaryRole; level: PlenaryLevel };
/** They always change slides and set the access of the others. */
export const LEADS: PlenaryRole[] = ["chair", "vice"];
export const MAX_TEAM = 40;
const keys = <K extends string>(o: Record<K, string>) => Object.keys(o) as [K, ...K[]];
export const seatInput = z.object({ assembly: z.number().int().min(0), userId: z.number().int().positive(), role: z.enum(keys(PLENARY_ROLES)), level: z.enum(keys(PLENARY_LEVELS)) });
