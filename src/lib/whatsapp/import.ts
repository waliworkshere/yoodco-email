import { readTable } from "../import";
import { normalizePhone } from "./phone";

export type WaImportRow = { phone: string; name: string | null; tags: string[]; attributes: Record<string, string> };

const PHONE = /^(phone|mobile|cell|whatsapp|wa|number|phone ?number|mobile ?number|tel|telephone)$/i;
const NAME = /^(name|full ?name|contact|contact ?name)$/i;
const FIRST = /^(first|first ?name|firstname|given ?name)$/i;
const LAST = /^(last|last ?name|lastname|surname|family ?name)$/i;
const TAGS = /^(tags?|groups?|labels?|segment)$/i;

/** Reads a CSV/Excel list with a phone column. Other columns become fields usable in messages. */
export async function parseWaSheet(buf: Buffer, filename: string) {
  const table = await readTable(buf, filename);
  const h = table.findIndex((r) => r.some((c) => c.trim()));
  if (h === -1) throw new Error("The file is empty.");
  const headers = table[h].map((x) => x.trim());
  const phoneCol = headers.findIndex((x) => PHONE.test(x));
  if (phoneCol === -1) throw new Error(`No phone column found. Name a column "phone" or "whatsapp". Found: ${headers.filter(Boolean).join(", ")}`);
  const rows: WaImportRow[] = [];
  const invalid: { rowNumber: number; reason: string }[] = [];
  const seen = new Set<string>();
  for (let r = h + 1; r < table.length; r++) {
    const cells = table[r] ?? [];
    if (!cells.some((c) => c && c.trim())) continue;
    const phone = normalizePhone(cells[phoneCol]);
    if (!phone) {
      invalid.push({ rowNumber: r + 1, reason: `Not a phone number: "${cells[phoneCol] || ""}"` });
      continue;
    }
    if (seen.has(phone)) continue;
    seen.add(phone);
    let name = "", first = "", last = "";
    const tags: string[] = [];
    const attributes: Record<string, string> = {};
    headers.forEach((hd, i) => {
      const v = (cells[i] ?? "").trim();
      if (!v || i === phoneCol || !hd) return;
      if (NAME.test(hd)) name = v;
      else if (FIRST.test(hd)) first = v;
      else if (LAST.test(hd)) last = v;
      else if (TAGS.test(hd)) tags.push(...v.split(/[,;|]/).map((t) => t.trim()).filter(Boolean));
      else attributes[hd.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")] = v;
    });
    if (first) attributes.first_name = first;
    rows.push({ phone, name: name || [first, last].filter(Boolean).join(" ") || null, tags, attributes });
  }
  return { rows, invalid };
}
