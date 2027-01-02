/** Title pages of documents: what they say, and pages for a document made in another program. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { termKey } from "@shared/councilPosts";
import { KIND_IDS, mayEditPublications, ownDocument, publicationSettings, termPages } from "@shared/publications";
import { officialProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as accounts from "./services/memberAccountService";
import { closeLetterhead, openLetterhead } from "./services/letterhead";
import { listNationalOfficials } from "./services/nationalOfficialService";
import * as store from "./services/publicationService";

const editor = officialProcedure.use(({ ctx, next }) => {
  if (!mayEditPublications(accounts.findUserById(ctx.user!.id) as never)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the Vice-President for Public Relations & Communication, the President and the super admin can open this." });
  return next();
});
const term = z.string().trim().regex(/^20\d{2}(-\d{2})?$/, "Choose a term");
const url = (pdf: Buffer) => `data:application/pdf;base64,${pdf.toString("base64")}`;
const log = (user: { id: number }, action: string, after: Record<string, unknown>) => void logAuditForUser(user as never, `publications.${action}`, { category: "communications", entityType: "publication_pages", after });

export const publicationRouter = router({
  home: editor.input(z.object({ term: term.nullable() })).query(({ input }) => {
    const now = store.termOfDay(store.todayIs()), at = input.term ?? now;
    return { now, term: at, terms: Array.from(new Set([now, ...listNationalOfficials().map((o) => termKey(o.term))])).filter((t) => term.safeParse(t).success).sort().reverse(), today: store.todayIs(), settings: store.publicationSettingsNow(), pages: store.termPagesOf(at), team: store.teamOf(at).map((g) => ({ title: g.title, count: g.people.length })) };
  }),
  save: editor.input(publicationSettings).mutation(({ ctx, input }) => { store.savePublicationSettings(input); log(ctx.user!, "settings_saved", { pages: input.pages }); }),
  saveTerm: editor.input(termPages.extend({ term })).mutation(({ ctx, input }) => {
    const { term: at, ...pages } = input;
    store.saveTermPages(at, pages);
    log(ctx.user!, "term_saved", { term: at, messages: pages.messages.map((m) => ({ name: m.name, agreed: m.agreed })) });
  }),
  /** The pages of one kind, with an example title, to look at. */
  preview: editor.input(z.object({ kind: z.enum(KIND_IDS), term })).mutation(async ({ input }) => {
    const titles = { bylaws: "Constitution and Bylaws", activity: "Activity Report", ccc: "CCC Final Report", annual: "Annual Report", regular: "Monthly Report", other: "Title of the Publication" };
    const book = store.bookPages(input.kind, { title: titles[input.kind], subtitle: `Term ${input.term}`, term: input.term, on: store.todayIs(), preparedBy: "Name of the author or office" });
    if (!book) throw new TRPCError({ code: "BAD_REQUEST", message: "These documents have no extra pages. Choose pages for them and save first." });
    const { doc, finished } = openLetterhead(book.title, "Preview", book, true);
    closeLetterhead(doc, book.title, null);
    return url(await finished);
  }),
  own: editor.input(ownDocument).mutation(async ({ input }) => url(await store.renderOwnPages(input))),
});
