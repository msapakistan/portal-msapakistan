/** Who holds which post in a council, from the council's own list of officials and the portal's accounts. */
import { COUNCIL_POST_IDS, COUNCIL_POSTS, councilPostOf, termKey, type CouncilPost } from "@shared/councilPosts";
import { personKey } from "@shared/councilProfile";
import type { LocalCouncilEntry } from "@shared/localCouncils";
import { letterTermFor } from "./letterDesignService";
import { councilProfile, councilTest, saveCouncilProfile, saveCouncilRecords } from "./localCouncilService";
import { councilOfficialAccounts } from "./memberAccountService";

export const currentTerm = (): string => termKey(letterTermFor(new Date()).name);

export function holdersOf(council: LocalCouncilEntry, term: string): Map<CouncilPost, string> {
  const ours = councilTest(council.institute), holders = new Map<CouncilPost, string>();
  const add = (o: { name: string; position: string }) => {
    const post = o.name.trim() ? councilPostOf(o.position) : null;
    if (post && !holders.has(post)) holders.set(post, o.name);
  };
  councilProfile(council.institute).officials.filter((o) => termKey(o.term) === term).forEach(add);
  if (term === currentTerm()) councilOfficialAccounts().filter((o) => ours(o.localCouncil)).forEach(add);
  return holders;
}
export function vacancies(council: LocalCouncilEntry, term: string): CouncilPost[] {
  const holders = holdersOf(council, term);
  return COUNCIL_POST_IDS.filter((p) => !holders.has(p));
}
export function addHolder(council: LocalCouncilEntry, term: string, post: CouncilPost, name: string): void {
  if (!holdersOf(council, term).has(post)) saveCouncilRecords([{ institute: council.institute, record: { kind: "official", term, name, position: COUNCIL_POSTS[post] } }]);
}
export function removeHolder(council: LocalCouncilEntry, term: string, post: CouncilPost, name: string): void {
  const profile = councilProfile(council.institute);
  saveCouncilProfile(council.institute, { ...profile, officials: profile.officials.filter((o) => !(termKey(o.term) === term && councilPostOf(o.position) === post && personKey(o.name) === personKey(name))) });
}
