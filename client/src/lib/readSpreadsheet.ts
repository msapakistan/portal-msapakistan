/** Reads .xlsx, .csv and copied cells as tab-separated text, in the browser. */
export type SheetText = { name: string; text: string; rows: number };

const cell = (value: unknown): string => {
  // Excel dates carry no time zone; the reader returns them as UTC.
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "");
  return /[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export async function readSpreadsheet(file: File): Promise<SheetText[]> {
  if (/\.xls$/i.test(file.name)) throw new Error("This is an old Excel file. Save it as .xlsx and choose it again.");
  if (!/\.xlsx$/i.test(file.name)) {
    const text = await file.text();
    return [{ name: file.name, text, rows: text.split("\n").length }];
  }
  const { default: read } = await import("read-excel-file/universal-single-thread");
  let sheets;
  try {
    sheets = await read(file);
  } catch {
    throw new Error("This Excel file could not be read. Save it again as .xlsx, or copy the cells and paste them.");
  }
  return sheets
    .map(({ sheet, data }) => ({
      name: sheet,
      // A heading row always starts with text, so a tab is always the separator.
      text: data.map((row) => row.map(cell).join("\t")).join("\n"),
      rows: data.filter((row) => row.some((c) => c !== null && c !== "")).length,
    }))
    .filter((s) => s.rows > 0);
}

export function downloadCsv(name: string, rows: string[][]) {
  const quote = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n"], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
