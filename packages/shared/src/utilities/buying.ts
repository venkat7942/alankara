/** Rules of buying that the API and the screens share. */

/** What each trade term already puts into the supplier's price. */
export const INCOTERMS = {
  EXW: { label: "EXW, you collect at their door", covers: [] },
  FCA: { label: "FCA, handed to your carrier", covers: [] },
  FOB: { label: "FOB, loaded on the ship or plane", covers: [] },
  CFR: { label: "CFR, sea freight included", covers: ["freight"] },
  CIF: { label: "CIF, freight and insurance included", covers: ["freight", "insurance"] },
  CPT: { label: "CPT, freight included", covers: ["freight"] },
  CIP: { label: "CIP, freight and insurance included", covers: ["freight", "insurance"] },
  DAP: { label: "DAP, delivered, you pay customs", covers: ["freight", "insurance"] },
  DDP: { label: "DDP, delivered, customs paid", covers: ["freight", "insurance", "customs", "brokerage"] },
} as const satisfies Record<string, { label: string; covers: string[] }>;
export type Incoterm = keyof typeof INCOTERMS;
export const TERM_CODES = Object.keys(INCOTERMS) as [Incoterm, ...Incoterm[]];
export const alreadyPaid = (term: string, cost: string) =>
  term in INCOTERMS && (INCOTERMS[term as Incoterm].covers as readonly string[]).includes(cost);

export const DUE = {
  confirmed: "when the order is confirmed",
  dispatched: "when the goods are dispatched",
  delivered: "when the goods arrive",
  inspected: "after the goods are checked",
  date: "on a date",
} as const;
export type Moment = keyof typeof DUE;
export const MOMENTS = Object.keys(DUE) as [Moment, ...Moment[]];
export type Term = { label: string; due_when: Moment; due_on: string | null; percent_bp: number };
/** "30% when the order is confirmed, 70% after the goods are checked" */
export const termsText = (terms: Term[]) =>
  terms.map((t) => `${t.percent_bp / 100}% ${t.due_when === "date" ? `on ${t.due_on}` : DUE[t.due_when]}`).join(", ");

/** The cells of one line of a file or a spreadsheet. Text in quotes may hold the separator: "Bell, brass",5,"1,250" */
function cellsOf(row: string) {
  const by = ["\t", ";", "|", ","].find((x) => row.includes(x));
  if (!by) return [row];
  const cells = [""];
  let quoted = false;
  for (const c of row)
    if (c === '"') quoted = !quoted;
    else if (c === by && !quoted) cells.push("");
    else cells[cells.length - 1] += c;
  return cells.map((c) => c.trim());
}
export type BillLine = { name: string; quantity: number; unit_cost_minor: number };
/**
 * Reads lines copied from a bill, a message or a spreadsheet: a name, a quantity and a price for one, separated by tabs,
 * commas or several spaces. A line it cannot read is given back as it is, never guessed.
 */
export function readLines(text: string): { lines: BillLine[]; unread: string[] } {
  const lines: BillLine[] = [],
    unread: string[] = [];
  for (const [i, raw] of text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    const row = raw.trim();
    // The headings of a spreadsheet are not a line of goods.
    if (!row || (!i && !/\d/.test(row) && /\b(qty|quantity|units|price|rate|cost)\b/i.test(row))) continue;
    // Three clear cells say it exactly. Otherwise "Bell 2024,5,250" would read as 2024 pieces for 5,250.
    const cells = cellsOf(row),
      each = /^(?:₹|rs\.?|inr|\$|usd)?\s*([\d,]*\d(?:\.\d{1,2})?)\s*(?:\/-)?$/i.exec(cells[2] ?? ""),
      m =
        cells.length === 3 && each && /^\d{1,6}$/.test(cells[1]!)
          ? [row, cells[0]!, cells[1]!, each[1]!]
          : /^(.*?)[\s,;|x×:]+(\d{1,6})[\s,;|x×@]+(?:₹|rs\.?|inr|\$|usd)?\s*([\d,]*\d(?:\.\d{1,2})?)\s*(?:\/-)?$/i.exec(
              row,
            ),
      name = m?.[1]?.replace(/^[\s\-*•\d.)]*(?=[A-Za-z\u0900-\u0d7f])/, "").replace(/[\s,;|:-]+$/, ""),
      price = m && Number(m[3]!.replaceAll(",", ""));
    if (m && name && price && Number(m[2]) > 0)
      lines.push({ name, quantity: Number(m[2]), unit_cost_minor: Math.round(price * 100) });
    else unread.push(row);
  }
  return { lines, unread };
}
export const goodsTotal = (lines: { quantity: number | null; unit_cost_minor: number | null }[]) =>
  lines.reduce((n, l) => n + (l.quantity ?? 0) * (l.unit_cost_minor ?? 0), 0);
