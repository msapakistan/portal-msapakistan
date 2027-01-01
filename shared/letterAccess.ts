type Person = { role?: string | null; officialPosition?: string | null; termEnd?: string | Date | null };

/** The super admin, and the National President until their term ends. */
export function canEditLetter(user: Person | null | undefined): boolean {
  if (!user) return false;
  if (user.role === "superadmin") return true;
  if (user.role !== "official" && user.role !== "admin") return false;
  const ended = user.termEnd ? new Date(user.termEnd).getTime() < Date.now() : false;
  return user.officialPosition === "president" && !ended;
}
