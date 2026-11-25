/**
 * Turns whatever people type into WhatsApp's format: digits with country code, no "+".
 * Numbers without a country code get the default one (US/Canada "1" unless WA_DEFAULT_COUNTRY is set).
 */
export function normalizePhone(input: unknown, defaultCountry = process.env.WA_DEFAULT_COUNTRY || "1"): string | null {
  if (input === null || input === undefined) return null;
  let p = String(input).trim();
  if (!p) return null;
  p = p.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const plus = p.startsWith("+") || p.startsWith("00");
  p = p.replace(/^00/, "").replace(/\D/g, "");
  if (!p) return null;
  if (!plus) {
    if (defaultCountry === "1" && p.length === 10) p = "1" + p;
    else if (defaultCountry !== "1" && p.startsWith("0")) p = defaultCountry + p.slice(1);
    else if (defaultCountry === "968" && /^[79]\d{7}$/.test(p)) p = "968" + p;
  }
  if (p.length < 8 || p.length > 15) return null;
  return p;
}
