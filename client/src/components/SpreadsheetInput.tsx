import { useState, type ChangeEvent, type ReactNode } from "react";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { downloadCsv, readSpreadsheet, type SheetText } from "@/lib/readSpreadsheet";

/** Paste cells or choose a file. A workbook with several sheets asks which one to use. */
export function SpreadsheetInput({ text, onText, onCheck, checking, label, sample, children }: {
  /** Every list shows a file that can be filled in: its heading row and example rows. */
  sample: { name: string; rows: string[][] };
  text: string;
  /** fileName is empty for pasted cells. */
  onText: (text: string, fileName: string) => void;
  onCheck: (text: string) => void;
  checking: boolean;
  label: string;
  children?: ReactNode;
}) {
  const [file, setFile] = useState<{ name: string; sheets: SheetText[] } | null>(null);
  const [sheet, setSheet] = useState("");

  const use = (name: string, s: SheetText) => {
    setSheet(s.name);
    onText(s.text, name);
    onCheck(s.text);
  };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    try {
      const sheets = await readSpreadsheet(picked);
      if (!sheets.length) throw new Error("This file is empty.");
      setFile({ name: picked.name, sheets });
      setSheet("");
      onText("", "");
      if (sheets.length === 1) use(picked.name, sheets[0]);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#5D7086]">
        <Button type="button" variant="outline" size="sm" onClick={() => downloadCsv(`${sample.name}.csv`, sample.rows)}><Download className="mr-1 h-4 w-4" aria-hidden /> Download sample file</Button>
        Open it in Excel, replace the example rows, then choose it here.
      </p>
      {file ? (
        <div className="space-y-2 rounded-xl border border-[#D9E4E1] p-3 text-sm text-[#1B355E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-all font-semibold">{file.name}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setFile(null); onText("", ""); }}>Remove</Button>
          </div>
          {file.sheets.length > 1 && (
            <fieldset>
              <legend className="mb-1.5 text-[#5D7086]">Which sheet should be imported?</legend>
              <div className="flex flex-wrap gap-2">
                {file.sheets.map((s) => (
                  <Button key={s.name} type="button" size="sm" variant="outline" aria-pressed={sheet === s.name} disabled={checking} className={sheet === s.name ? "border-[#138A73] bg-[#E7F4F0] hover:bg-[#E7F4F0]" : ""} onClick={() => use(file.name, s)}>
                    {s.name} ({Math.max(0, s.rows - 1)})
                  </Button>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      ) : (
        <Textarea aria-label={label} value={text} onChange={(e) => onText(e.target.value, "")} placeholder="Paste the cells here, with the heading row" className="max-h-60 min-h-32 font-mono text-xs" />
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!text.trim() || checking} onClick={() => onCheck(text)}>
          {checking ? "Checking…" : "Check list"}
        </Button>
        <Button type="button" variant="outline" asChild>
          <label className="cursor-pointer">
            <Upload className="mr-1 h-4 w-4" aria-hidden /> Choose Excel or CSV file
            <input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" className="sr-only" onChange={choose} />
          </label>
        </Button>
        {children}
      </div>
    </div>
  );
}
