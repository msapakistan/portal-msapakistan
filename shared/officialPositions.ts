/**
 * Account types and the positions each one can hold. Used by the server's
 * access checks and by the Officials page.
 */
export const OFFICIAL_POSITION_LABELS = {
  // National Executive Board (§9.1.1)
  president: "National President",
  vpi: "Vice-President for Internal Affairs",
  vpe: "Vice-President for External Affairs",
  vpa: "Vice-President for Activities",
  vpcb: "Vice-President for Capacity Building",
  vpm: "Vice-President for Members (Secretary General)",
  vpf: "Vice-President for Finances",
  vpprc: "Vice-President for Public Relations & Communication",
  // Supervising Council (§9.3)
  supco: "Supervising Council Member",
  // National Team of Officials (§9.1.4)
  npo: "National Public Health Officer (SCOPH)",
  norp: "National Officer on Human Rights & Peace (SCORP)",
  nora: "National Officer for Sexual and Reproductive Health & Rights, including HIV & AIDS (SCORA)",
  nome: "National Officer on Medical Education (SCOME)",
  nore: "National Officer on Research Exchange (SCORE)",
  neo: "National Exchange Officer (SCOPE)",
  nowa: "National Officer for Social Welfare & Advocacy (SCOWA)",
  "national-team": "National Team Member",
  // Local councils
  "lc-president": "Local Council President",
  "lc-vpi": "Local Vice-President for Internal Affairs",
  "lc-vpe": "Local Vice-President for External Affairs",
  "lc-vpa": "Local Vice-President for Activities",
  "lc-vpcb": "Local Vice-President for Capacity Building",
  "lc-vpm": "Local Vice-President for Members",
  "lc-vpf": "Local Vice-President for Finances",
  "lc-vpprc": "Local Vice-President for Public Relations & Communication",
  "lc-secretary": "Local Secretary",
  "lc-lpo": "Local Public Health Officer (SCOPH)",
  "lc-lorp": "Local Officer on Human Rights & Peace (SCORP)",
  "lc-lora": "Local Officer on Sexual & Reproductive Health (SCORA)",
  "lc-lome": "Local Officer on Medical Education (SCOME)",
  "lc-lore": "Local Officer on Research Exchange (SCORE)",
  "lc-leo": "Local Exchange Officer (SCOPE)",
  "lc-lowa": "Local Officer for Social Welfare & Advocacy (SCOWA)",
  "ci-coordinator": "Coordinator Institute Coordinator",
  // One assembly only (§8.1.4); made at Assembly Registration
  "nga-oc": "NGA Organizing Committee",
  // Portal staff
  "it-manager": "IT Manager",
  admin: "Administrator",
  // Legacy
  superadmin: "Super Admin",
  official: "Official",
} as const;

export type OfficialPosition = keyof typeof OFFICIAL_POSITION_LABELS;
export const OFFICIAL_POSITIONS = Object.keys(OFFICIAL_POSITION_LABELS) as [OfficialPosition, ...OfficialPosition[]];

/**
 * Values the users.officialPosition column accepts. The newer positions are
 * kept beside it (memberStoreDb.ts), so adding one needs no database change.
 */
export const POSITION_COLUMN_VALUES = [
  "president", "vpi", "vpe", "vpa", "vpcb", "vpm", "vpf", "vpprc", "supco",
  "npo", "norp", "nora", "nome", "nore", "neo", "nowa",
  "lc-president", "lc-vpa", "lc-vpf", "lc-secretary", "ci-coordinator",
  "admin", "superadmin", "official",
] as const;

export type AccountType = { id: string; label: string; hint: string; positions: OfficialPosition[] };

export const ACCOUNT_TYPES: AccountType[] = [
  {
    id: "lc-eb", label: "LC Executive Board", hint: "One account for each position in each council.",
    positions: ["lc-president", "lc-vpi", "lc-vpe", "lc-vpa", "lc-vpcb", "lc-vpm", "lc-vpf", "lc-vpprc", "lc-secretary"],
  },
  {
    id: "lc-to", label: "LC Team of Officials", hint: "One account for each standing committee in each council.",
    positions: ["lc-lpo", "lc-lorp", "lc-lora", "lc-lome", "lc-lore", "lc-leo", "lc-lowa"],
  },
  { id: "national-team", label: "National Team", hint: "Opens nothing until you choose modules below.", positions: ["national-team", "ci-coordinator"] },
  {
    id: "national-eb", label: "National Executive Board", hint: "Opens the modules the bylaws give the position.",
    positions: ["president", "vpi", "vpe", "vpa", "vpcb", "vpm", "vpf", "vpprc"],
  },
  {
    id: "national-to", label: "National Team of Officials", hint: "Opens Activities, NEF and NRF.",
    positions: ["npo", "norp", "nora", "nome", "nore", "neo", "nowa"],
  },
  { id: "nga-oc", label: "NGA Organizing Committee", hint: "Made at Assembly Registration, for one assembly only.", positions: ["nga-oc"] },
  { id: "supco", label: "Supervising Council (SupCo)", hint: "Oversight of every module.", positions: ["supco"] },
  { id: "it-manager", label: "IT Manager", hint: "Technical settings and the audit log. No member records.", positions: ["it-manager"] },
  { id: "admin", label: "Administrator", hint: "Every module. Can't add officials, import lists or change module permissions.", positions: ["admin"] },
];

export const accountTypeOf = (position: string | null | undefined): AccountType | undefined =>
  ACCOUNT_TYPES.find((t) => (t.positions as string[]).includes(position ?? ""));

/** LC positions: held by one person per council at a time. */
export const isLocalPosition = (position: string | null | undefined): boolean => Boolean(position?.startsWith("lc-"));

/** Modules a position opens by itself (§11.5, §11.8, §11.9, §12.1). */
const OVERSIGHT = ["dashboard", "activities", "events", "elections", "finance", "documents", "communications", "plenary", "nef", "nrf", "config", "modules", "governance", "governance-config", "lifecycle", "cards", "audit"];
export const POSITION_MODULE_MAP: Record<string, string[]> = {
  president: OVERSIGHT,
  supco: OVERSIGHT,
  vpa: ["activities", "nef", "nrf", "events"],
  vpf: ["finance", "nef", "nrf"],
  vpprc: ["communications", "documents"],
  vpi: ["lifecycle", "officials", "governance", "recruitment"],
  vpe: ["communications"],
  vpcb: ["activities", "nef", "nrf"],
  // The VPM sits on the election commission (Annex 3.1).
  vpm: ["documents", "governance", "members", "elections"],
  npo: ["activities", "nef", "nrf"],
  norp: ["activities", "nef", "nrf"],
  nora: ["activities", "nef", "nrf"],
  nome: ["activities", "nef", "nrf"],
  nore: ["activities", "nef", "nrf"],
  neo: ["activities", "nef", "nrf"],
  nowa: ["activities", "nef", "nrf"],
  // Councils propose and report their own activities (§16.3, §16.12).
  "lc-president": ["nef", "nrf"],
  "lc-vpa": ["nef", "nrf"],
  "ci-coordinator": ["nef", "nrf"],
  "it-manager": ["config", "modules", "audit"],
};

/** The super admin, and the National President until their term ends: both may do everything in the portal. */
export function hasFullAccess(user: { role?: string | null; officialPosition?: string | null; termEnd?: Date | string | null } | null | undefined): boolean {
  if (user?.role === "superadmin") return true;
  if (user?.officialPosition !== "president" || (user.role !== "official" && user.role !== "admin")) return false;
  return !user.termEnd || new Date(user.termEnd).getTime() >= Date.now();
}
