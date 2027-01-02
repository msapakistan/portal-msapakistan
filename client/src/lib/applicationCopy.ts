/** The applicant's copy of the form, kept only in this tab until it is closed. */
export type ApplicationCopy = { number: string; email: string; emailed: boolean; pdf: string | null };
const KEY = "msap-application-copy-v1";
let here: ApplicationCopy | null = null;

export function keepApplicationCopy(copy: ApplicationCopy): void {
  here = copy;
  // A file too large for the browser's storage still works until the page is reloaded.
  try { sessionStorage.setItem(KEY, JSON.stringify(copy)); } catch { try { sessionStorage.setItem(KEY, JSON.stringify({ ...copy, pdf: null })); } catch { /* storage is off */ } }
}
export function readApplicationCopy(): ApplicationCopy | null {
  if (here) return here;
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; }
}
export const pdfBytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
