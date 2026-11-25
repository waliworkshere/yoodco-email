// Safe for both the browser and the server.

/** Counts {{1}}, {{2}} … placeholders in a template text. */
export function countVars(text?: string | null) {
  if (!text) return 0;
  const m = text.match(/\{\{\s*(\d+)\s*\}\}/g) || [];
  return new Set(m.map((x) => x.replace(/\D/g, ""))).size;
}

/** What fills one {{n}} in a template: a contact field or a fixed text. */
export type VarSource = { type: "name" | "firstName" | "phone" | "attribute" | "text"; value?: string; fallback?: string };

export type VarContact = { name?: string | null; phone: string; attributes?: Record<string, unknown> | null };

export function resolveVar(src: VarSource, c: VarContact) {
  let v = "";
  if (src.type === "name") v = c.name || "";
  else if (src.type === "firstName") v = (c.name || "").trim().split(/\s+/)[0] || "";
  else if (src.type === "phone") v = c.phone;
  else if (src.type === "attribute") v = String((c.attributes as Record<string, unknown> | undefined)?.[src.value || ""] ?? "");
  else v = src.value || "";
  return v.trim() || src.fallback || "-";
}

export type TplComponent = { type: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string; phone_number?: string }[]; example?: unknown };
export type Template = { id: string; name: string; status: string; category: string; language: string; components: TplComponent[] };

export const bodyOf = (t: Pick<Template, "components"> | null | undefined) => t?.components?.find((c) => c.type === "BODY")?.text || "";
export const headerOf = (t: Pick<Template, "components"> | null | undefined) => t?.components?.find((c) => c.type === "HEADER");

/** Fills {{n}} with values (for previews and the inbox log). */
export function fillBody(text: string, vars: string[]) {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => vars[Number(n) - 1] ?? `{{${n}}}`);
}

/** Pretty phone for display: +1 312 555 0100 */
export function formatPhone(p: string) {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.length === 11 && d.startsWith("968")) return `+968 ${d.slice(3, 7)} ${d.slice(7)}`;
  if (d.length === 12 && d.startsWith("971")) return `+971 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  if (d.length === 12 && d.startsWith("972")) return `+972 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  return d ? `+${d}` : "";
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING: "Waiting", SENT: "Sent", DELIVERED: "Delivered", READ: "Read", FAILED: "Failed",
  DRAFT: "Draft", SCHEDULED: "Scheduled", SENDING: "Sending", COMPLETED: "Completed", CANCELED: "Canceled",
};
