/** What goes on the title pages and the back page of each document, set by the Public Relations and Communication division. */
import { councilPostOf, COUNCIL_POST_IDS, COUNCIL_POSTS, termKey } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { DEFAULT_SETTINGS, type BookPages, type DocumentKind, type OwnDocument, type PublicationSettings, type Team, type TermPages } from "@shared/publications";
import { holdersOf } from "./councilVacancyService";
import { letterTermFor } from "./letterDesignService";
import { closeLetterhead, openLetterhead } from "./letterhead";
import { councilFor } from "./localCouncilService";
import { listNationalOfficials } from "./nationalOfficialService";
import { registerSnapshotStore } from "./snapshotStore";

type State = { settings: PublicationSettings; terms: Record<string, TermPages> };
const initial = (): State => ({ settings: structuredClone(DEFAULT_SETTINGS), terms: {} });
let state = initial();
const save = registerSnapshotStore("publication-pages", () => state, (saved: Partial<State>) => { const first = initial(); state = { terms: saved.terms ?? {}, settings: { ...first.settings, ...saved.settings, pages: { ...first.settings.pages, ...saved.settings?.pages } } }; });
export function resetPublicationsForTests(): void { state = initial(); }

export const publicationSettingsNow = (): PublicationSettings => state.settings;
export function savePublicationSettings(s: PublicationSettings): void { state = { ...state, settings: s }; save(); }
export const termPagesOf = (term: string): TermPages => state.terms[term] ?? { credits: "", messages: [] };
export function saveTermPages(term: string, t: TermPages): void { state = { ...state, terms: { ...state.terms, [term]: t } }; save(); }
export const termOfDay = (day: string): string => termKey(letterTermFor(new Date(`${day}T12:00:00+05:00`)).name);

/** National officials of a term, or a council's board, from the officials lists. */
export function teamOf(term: string, council = ""): Team {
  const entry = council ? councilFor(council) : null;
  if (council) {
    const held = entry ? holdersOf(entry, term) : new Map<never, string>();
    const people = COUNCIL_POST_IDS.flatMap((p) => { const name = (held as Map<string, string>).get(p); return name ? [{ name, position: COUNCIL_POSTS[p] }] : []; });
    return people.length ? [{ title: council, people }] : [];
  }
  const rank = (position: string) => { const p = councilPostOf(position), at = p ? COUNCIL_POST_IDS.indexOf(p) : -1; return at < 0 ? 99 : at; };
  const all = listNationalOfficials().filter((o) => termKey(o.term) === term && !o.until);
  return (["Executive Board", "Team of Officials", "Supervising Council"] as const).map((title) => ({ title, people: all.filter((o) => o.group === title).sort((a, b) => rank(a.position) - rank(b.position)).map((o) => ({ name: o.name, position: o.position })) })).filter((g) => g.people.length > 0);
}
const creditsOf = (text: string): Array<[string, string]> => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const at = l.indexOf(":"); return at > 0 ? [l.slice(0, at).trim(), l.slice(at + 1).trim()] : ["Credits", l]; });

type About = { title: string; subtitle: string; term: string; on: string; preparedBy: string; kindLabel?: string; council?: string; draft?: boolean; picture?: Buffer; set?: "full" | "short" };
/** The pages for one document, or null when this kind has none. `on` is a day. */
export function bookPages(kind: DocumentKind, a: About): BookPages | null {
  const s = state.settings, set = a.set ?? s.pages[kind];
  if (set === "none") return null;
  const t = termPagesOf(a.term);
  return {
    set, title: a.title, subtitle: a.subtitle, kind: a.kindLabel ?? "", term: a.term, on: showPartialDate(a.on), year: a.on.slice(0, 4), preparedBy: a.preparedBy, draft: Boolean(a.draft), picture: a.picture,
    team: set === "full" ? teamOf(a.term, a.council) : [], credits: creditsOf(t.credits),
    messages: set === "full" && !a.council ? t.messages.filter((m) => m.agreed && m.kinds.includes(kind)).map(({ name, position, text }) => ({ name, position, text })) : [],
    disclaimer: s.disclaimer, copyright: s.copyright, contact: s.contact,
  };
}
/** Only the pages around it, for a document made in another program. */
export async function renderOwnPages(d: OwnDocument): Promise<Buffer> {
  const { doc, finished } = openLetterhead(d.title, d.kind, bookPages("other", { ...d, kindLabel: d.kind, set: d.pages }), true);
  closeLetterhead(doc, d.title, null);
  return finished;
}
export const todayIs = (): string => pakistanDay(new Date());
