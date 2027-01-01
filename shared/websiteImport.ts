/** The list the website's "MSAP Official Verification System" plugin imports. Other columns are ignored there. */
export const WEBSITE_COLUMNS = ["ref_no", "doc_type", "holder_name", "title", "local_council", "issue_date", "expiry_date", "issuing_officer"] as const;
/** The plugin's own names, letter for letter; it refuses any other. */
export type WebsiteType = "Appointment Letter" | "Activity Certificate" | "Notification" | "Membership Letter" | "Term Completion — Local EBTO" | "Term Completion — National Team" | "Term Completion — National EBTO";
export type WebsiteRow = { ref_no: string; doc_type: WebsiteType; holder_name: string; title: string; local_council: string; issue_date: string; expiry_date: string; issuing_officer: string };

/** A cell that a spreadsheet can't take for a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
export const csv = (rows: string[][]): string => `\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

/** Lengths are those of the plugin's table. */
const MAX: Partial<Record<keyof WebsiteRow, number>> = { holder_name: 190, title: 255, local_council: 120, issuing_officer: 190 };
export const websiteCsv = (rows: WebsiteRow[]): string => csv([[...WEBSITE_COLUMNS], ...rows.map((r) => WEBSITE_COLUMNS.map((c) => r[c].slice(0, MAX[c] ?? 64)))]);
