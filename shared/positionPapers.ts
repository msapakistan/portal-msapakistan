/** Puts appointment letters, term completion letters and related certificates with the position and term they belong to. */
import { councilPostOf, termKey } from "./councilPosts";

export type Held = { title: string; body: string; term: string };
export type Paper = { term: string | null; /** Title, details and who it is addressed as. */ text: string; /** An appointment, election or term completion: always about a position. */ office: boolean };

export const isOfficePaper = (title: string): boolean => /\bappoint|\belect(ed|ion as)|(term|tenure)[\s-]+(of office )?complet|complet\w* of (the )?(term|tenure)/i.test(title);
const postOf = (s: string) => (/supervising|supco/i.test(s) ? "supco" : councilPostOf(s.replace(/-/g, " ")));
const LOCAL = /\blocal\b|\blc\b|council\b(?<!supervising council)/i, NATIONAL = /^(executive board|team of officials|supervising council|national)$/i;

/** The place of the position a paper belongs to, or -1 when it isn't about one of them. */
export function positionFor(paper: Paper, positions: Held[]): number {
  if (!paper.term) return -1;
  const now = positions.map((p, i) => ({ p, i })).filter(({ p }) => termKey(p.term) === termKey(paper.term!));
  const post = postOf(paper.text), plain = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const same = now.filter(({ p }) => (post !== null ? postOf(p.title) === post : postOf(p.title) === null && plain(p.title) !== "" && plain(paper.text).includes(plain(p.title))));
  if (same.length > 1) {
    // The same title can be held nationally and in a council; the wording tells which.
    const local = LOCAL.test(paper.text) || same.some(({ p }) => !NATIONAL.test(p.body) && p.body && new RegExp(`\\b${p.body.replace(/[^\w ]/g, ".")}\\b`, "i").test(paper.text));
    return (same.find(({ p }) => NATIONAL.test(p.body) !== local) ?? same[0]).i;
  }
  if (same.length) return same[0].i;
  // An appointment that doesn't say for what belongs to the only position of that term.
  return paper.office && post === null && now.length === 1 ? now[0].i : -1;
}
