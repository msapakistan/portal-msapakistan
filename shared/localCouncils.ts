/**
 * MSA-Pakistan local councils and their codes, from the National Office's
 * LC Mapping. This is the starting list: the portal keeps its own copy, which
 * the super admin can add to through Bulk Import (localCouncilService.ts).
 */
export type LocalCouncilEntry = {
  institute: string;
  /** Short name, e.g. "FMU". */
  short: string;
  /** Letter and number used in membership IDs, e.g. "F1". */
  code: string;
  /** Other ways members write the institute's name. */
  aliases: string[];
};

/** MSAP-F2-0000/2026: council code, the council's running number, year of issue. */
export const MEMBERSHIP_ID_FORMAT = /^MSAP-([A-Z]{1,3}\d{1,3})-(\d{4,6})\/(20\d{2})$/;
export const MEMBERSHIP_ID_EXAMPLE = "MSAP-F2-0000/2026";

export const formatMembershipId = (code: string, number: number, year: number) =>
  `MSAP-${code}-${String(number).padStart(4, "0")}/${year}`;

export const councilName = (c: Pick<LocalCouncilEntry, "short">) => `MSA-Pakistan ${c.short} LC`;

const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(and|of|the|for|msa|pakistan|lc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;

const namesCache = new WeakMap<LocalCouncilEntry, string[]>();
function names(c: LocalCouncilEntry): string[] {
  let list = namesCache.get(c);
  if (!list) {
    list = [c.institute, c.institute.replace(/\(.*?\)/g, ""), c.institute.split(",")[0], c.short, ...c.aliases].map(words).filter((n) => n.trim());
    namesCache.set(c, list);
  }
  return list;
}

/**
 * Find the council for what a member wrote as their institute or council.
 * An exact name, short name or alias wins; otherwise the longest full name or
 * alias found inside the text. Two councils matching equally well is no match.
 */
export function matchCouncil(text: string | null | undefined, councils: LocalCouncilEntry[]): LocalCouncilEntry | null {
  const wanted = words(text ?? "");
  if (!wanted.trim()) return null;
  // The council's own full name always wins: short names can be another council's alias.
  const named = councils.find((c) => councilName(c).toLowerCase() === text!.trim().toLowerCase());
  if (named) return named;
  const exact = councils.filter((c) => names(c).includes(wanted));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  let best = 0;
  let found: LocalCouncilEntry[] = [];
  for (const c of councils) {
    const length = Math.max(0, ...names(c).filter((n) => n.length >= 5 && wanted.includes(n)).map((n) => n.length));
    if (!length || length < best) continue;
    if (length > best) found = [];
    best = length;
    found.push(c);
  }
  return found.length === 1 ? found[0] : null;
}

const LIST: Array<[institute: string, short: string, code: string, aliases: string[]]> = [
  ["Abu Umara Medical and Dental College lahore", "AUMDC", "A6", []],
  ["Abwa Medical College", "ABMC", "A1", []],
  ["AJK Medical College, Muzaffarabad", "AJKMC", "A3", ["ajkmc", "ajk medical", "azad jammu kashmir medical", "muzaffarabad", "muzafarabad"]],
  ["Allama Iqbal Medical College, Lahore", "AIMC", "A7", ["aimc", "allama iqbal medical college lahore"]],
  ["Ameer uddin Medical College", "ADMC", "A4", ["admc", "ameer uddin", "ameeruddin medical"]],
  ["Amna Inayat Medical College, Sheikhupura", "AIMCS", "A9", []],
  ["Aziz Fatima Medical and Dental College", "AFMDC", "A2", ["afmdc", "aziz fatima", "aziz fatima faisalabad"]],
  ["Azra Naheed Medical College Lahore", "ANMC", "A5", []],
  ["Avicenna Medical College, Lahore", "AVMC", "A6", ["avmc"]],
  ["Bacha Khan Medical College Mardan", "BKMC", "B2", []],
  ["Bahria University Health Sciences Campus", "BUHSC", "B1", ["buhsc", "bahria karachi", "bahria university health", "bahria university medical", "buhs"]],
  ["Bakhtawar Amin Medical and Dental College, Multan", "BAMDC", "B5", []],
  ["Bannu Medical College, Bannu", "BMC", "B3", []],
  ["Bolan University of Medical & Health Sciences, Quetta (BUMHS)", "BUMHS", "B4", ["bumhs", "bolan university", "bolan medical", "bums quetta", "bmc"]],
  ["Central Park Medical College, Lahore", "CPMC", "C4", []],
  ["Chandka Medical College, Larkana", "CHMC", "C3", []],
  ["CMH Institute of Medical Sciences, Bahawalpur", "CIMS", "C5", []],
  ["CMH Kharian Medical College, Kharian", "CKMC", "C2", []],
  ["Continental Medical College", "CMC", "C1", []],
  ["Dera Ghazi Khan Medical College", "DGKMC", "D1", []],
  ["Dow International Medical College, Karachi", "DIMC", "D2", ["dimc", "dow international", "dow international medical"]],
  ["Dow Medical College, Karachi", "DMC", "D3", ["dmc", "dow medical", "dow medical college"]],
  ["Faisalabad Medical University, Faisalabad", "FMU", "F1", ["fmu", "faisalabad medical", "faisalabad medical university", "pmc", "punjab medical college"]],
  ["Faryal Dental College, Lahore", "FDC", "F4", []],
  ["Federal Medical College, Islamabad", "FMC", "F2", ["SHAHEED ZULFIQAR ALI BHUTTO MEDICAL COLLEGE", "ISLAMABAD", "FMC", "FMDC", "SZABMU"]],
  ["Foundation University Medical College, Rawalpindi", "FUMC", "F3", ["fumc", "foundation university", "foundation university medical"]],
  ["Fatima Jinnah Medical University, Lahore", "FJMU", "F5", ["fjmc", "fjmu", "ganga ram"]],
  ["Gajju Khan Medical College, Swabi", "GKMC", "G2", []],
  ["Gambat Institute of Medical Science", "GIMS", "G1", []],
  ["Hamdard College of Medicine & Dentistry, Karachi", "HCMD", "H1", []],
  ["HITEC Institute of Medical Sciences, Taxila", "HIMS", "H2", ["hitec mc", "hitec taxillah"]],
  ["Independent Medical College", "IMC", "I3", []],
  ["Indus Medical College, Tando Muhammad Khan", "IMCH", "I4", []],
  ["Islamabad Medical & Dental College", "IMDC", "I1", ["imdc", "islamabad medical", "islamabad medical dental"]],
  ["Islamic International Dental College, Islamabad", "IIDC", "I2", ["Riphah Islamic International", "Riphah International BDS"]],
  ["Islamic International Medical College (RIU), Rawalpindi", "IIMC", "I5", ["Islamic International Medical College"]],
  ["Jinnah Sindh Medical University", "JSMU", "J2", ["jsmu", "jinnah sindh", "jinnah sindh medical"]],
  ["Karachi Institute of Medical Sciences (KIMS)", "KIMS", "K2", ["kims", "karachi institute of medical", "karachi institute"]],
  ["Karachi Medical & Dental College, Karachi", "KMDC", "K3", ["kmdc", "karachi medical dental", "karachi medical"]],
  ["Khyber Girls Medical College Peshawar", "KGMC", "K4", []],
  ["King Edward Medical University", "KEMU", "K1", ["kemu", "king edward", "king edward medical"]],
  ["Lahore Medical and Dental College", "LMDC", "L3", ["lmdc", "lahore medical", "lahore medical dental"]],
  ["Liaquat University of Medical And Health Science", "LUMHS", "L1", []],
  ["Loralai Medical College Loralai", "LMCL", "L2", []],
  ["Lahore College For Women University", "LCWU", "L4", []],
  ["M. Islam Medical College, Gujranwala", "MIMDC", "M5", []],
  ["Mekran Medical College, Turbat", "MMC", "M2", ["Makran Medical College", "Turbat"]],
  ["Mohi-ud-Din Islamic Medical College, Mirpur", "MIMC", "M4", ["mimc", "mohi ud din", "mohiuddin islamic medical"]],
  ["Mohtarma Benazir Bhutto Medical College, Mirpur (MBBSMC)", "MBBSMC", "M3", ["mbbsmc", "mohtarma benazir", "benazir bhutto medical mirpur"]],
  ["Multan Medical and Dental College", "MMDC", "M1", ["mmdc", "multan medical", "multan medical dental"]],
  ["Nishtar Medical University, Multan", "NMU", "N1", ["nmu", "nishtar", "nishtar medical", "nishtar medical university"]],
  ["Peoples University of Medical & Health Sciences for Women", "PUMHS", "P2", []],
  ["Poonch Medical College Rawalakot", "PMCR", "P1", ["pmcr", "poonch", "rawalakot", "rawalkot", "rawlakot", "pmc rawalakot", "pmc rawalkot", "poonch medical", "Poonh Medical College", "Rawalakot"]],
  ["Quetta Institute of Medical Sciences", "QIMS", "Q1", ["cmh quetta medical college"]],
  ["Rahbar Medical And Dental College, Lahore", "RMDC", "R6", []],
  ["Rashid Latif Medical College", "RLMC", "R1", ["rlmc", "rashid latif", "rashid latid", "rashid latif medical"]],
  ["Rawal Institute of Health Sciences", "RIHS", "R3", ["rihs", "rawal institute", "rawal institute of health"]],
  ["Rawalpindi Medical University", "RMU", "R2", ["rmu", "rawalpindi medical university", "rawalpindi medical"]],
  ["Sahara Medical College Narowal", "SMCN", "S6", ["sahara medical college"]],
  ["Saidu Medical College Swat", "SDMC", "S7", ["saidu medical college"]],
  ["Sargodha Medical College, Sargodha", "SGMC", "S8", ["sgmc", "sargodha medical", "sargodha medical college"]],
  ["Shalamar Medical and Dental College", "SMDC", "S2", []],
  ["Sheikh Zayed Medical College", "SZMC", "S1", ["szmc", "szmc ryk", "ryk", "sheikh zayed", "sheikh zayd", "sheikh zaid", "rahimyar", "rahimyar khan", "rahim yar khan", "rahim yar", "rahimyarkhan"]],
  ["Shifa College of Medicine, Islamabad", "SCM", "S4", ["scm", "shifa college", "shifa college of medicine"]],
  ["Sialkot Medical College, Sialkot", "SMC", "S3", ["smc", "sialkot medical", "sialkot medical college"]],
  ["University Medical and Dental College, Faisalabad", "UMDCF", "U1", ["umdc", "umdc faisalabad"]],
  ["University College of Medicine & Dentistry, Lahore", "UCMD", "U2", ["ucmd lahore"]],
  ["Wah Medical College, Wah Cantt", "WMC", "W1", ["wah medical college", "cmh wah medical college"]],
  ["Watim Medical and Dental College, Rawalpindi", "WMDC", "W2", ["watim medical college", "watim medical and Dental college", "watim medical & dental college"]],
  ["Ziauddin Medical College, Karachi", "ZMC", "Z1", ["zmc", "ziauddin", "ziauddin medical"]],
];

export const DEFAULT_COUNCILS: LocalCouncilEntry[] = LIST.map(([institute, short, code, aliases]) => ({ institute, short, code, aliases }));
