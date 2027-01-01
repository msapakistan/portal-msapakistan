/** The positions and terms offered wherever someone's position is entered. */
import { COUNCIL_POSTS } from "./councilPosts";
import type { NationalGroup } from "./nationalOfficials";

export const NATIONAL_POSITIONS: Record<Exclude<NationalGroup, "Other">, string[]> = {
  "Executive Board": ["President", "Vice President for Internal Affairs", "Vice President for External Affairs", "Vice President for Activities", "Vice President for Capacity Building", "Vice President for Members", "Vice President for Finances", "Vice President for Public Relations and Communication"],
  "Team of Officials": ["National Public Health Officer (SCOPH)", "National Officer on Sexual and Reproductive Health and Rights (SCORA)", "National Officer on Medical Education (SCOME)", "National Officer on Human Rights and Peace (SCORP)", "National Exchange Officer (SCOPE)", "National Officer on Research Exchange (SCORE)", "National Officer for Social Welfare and Advocacy (SCOWA)"],
  "Supervising Council": ["Supervising Council Member"],
};
export const COUNCIL_POSITIONS: string[] = [...Object.values(COUNCIL_POSTS), "Coordinator"];

const FIRST_TERM = 2023;
/** Every term from the first one to the next one, newest first. A term starts on 1 October; the first was called 2023. */
export function termChoices(today = new Date()): string[] {
  const next = today.getUTCFullYear() + (today.getUTCMonth() >= 9 ? 1 : 0);
  return [...Array.from({ length: next - FIRST_TERM + 1 }, (_, i) => next - i).map((y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`), String(FIRST_TERM)];
}
