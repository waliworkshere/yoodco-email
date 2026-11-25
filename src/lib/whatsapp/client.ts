import { db } from "../db";
import { decrypt } from "../crypto";
import { randomToken } from "../crypto";
import type { Template, TplComponent } from "./shared";

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v23.0";
const BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** The connected number, ready to send with. `sandbox` = practice number: nothing leaves Yood. */
export type WaAcct = {
  id: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  token: string;
  appId: string | null;
  sandbox: boolean;
};

export class GraphError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

export async function graph<T = any>(path: string, token: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path.startsWith("http") ? path : `${BASE}/${path.replace(/^\//, "")}`, {
    ...rest,
    method: rest.method || (json !== undefined ? "POST" : "GET"),
    headers: { Authorization: `Bearer ${token}`, ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers || {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const e = data?.error || {};
    throw new GraphError(e.error_user_msg || e.message || `WhatsApp request failed (${res.status})`, e.code);
  }
  return data as T;
}

export async function getAccount(): Promise<WaAcct | null> {
  const a = await db.waAccount.findFirst({ orderBy: { createdAt: "asc" } });
  if (!a) return null;
  return {
    id: a.id,
    wabaId: a.wabaId,
    phoneNumberId: a.phoneNumberId,
    displayPhone: a.displayPhone,
    verifiedName: a.verifiedName,
    token: a.sandbox ? "" : decrypt(a.accessTokenEnc),
    appId: a.appId,
    sandbox: a.sandbox,
  };
}

// ── Setup helpers ───────────────────────────────────────────────────────
export async function inspectToken(token: string) {
  // Works with the token itself when no app token is around
  const r = await graph<{ data: any }>(`debug_token?input_token=${encodeURIComponent(token)}`, token);
  return r.data as { app_id?: string; is_valid?: boolean; expires_at?: number; granular_scopes?: { scope: string; target_ids?: string[] }[] };
}
export const getPhoneInfo = (phoneNumberId: string, token: string) =>
  graph<{ display_phone_number: string; verified_name: string; quality_rating?: string }>(`${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, token);
export const findPhoneNumbers = (wabaId: string, token: string) =>
  graph<{ data: { id: string; display_phone_number: string; verified_name: string }[] }>(`${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name`, token);
export const subscribeApp = (wabaId: string, token: string) => graph(`${wabaId}/subscribed_apps`, token, { method: "POST" });
export const registerPhone = (phoneNumberId: string, token: string, pin: string) =>
  graph(`${phoneNumberId}/register`, token, { json: { messaging_product: "whatsapp", pin } });

// ── Templates ───────────────────────────────────────────────────────────
export async function listTemplates(acct: WaAcct): Promise<Template[]> {
  if (acct.sandbox) {
    const a = await db.waAccount.findUnique({ where: { id: acct.id } });
    return ((a?.sandboxTemplates as Template[]) || []).slice().reverse();
  }
  const r = await graph<{ data: Template[] }>(`${acct.wabaId}/message_templates?limit=250&fields=id,name,status,category,language,components`, acct.token);
  return r.data;
}

export async function createTemplate(acct: WaAcct, t: { name: string; category: string; language: string; components: TplComponent[] }) {
  if (acct.sandbox) {
    const a = await db.waAccount.findUnique({ where: { id: acct.id } });
    const list = ((a?.sandboxTemplates as Template[]) || []).filter((x) => !(x.name === t.name && x.language === t.language));
    const tpl: Template = { id: `practice_${randomToken(6)}`, status: "APPROVED", ...t };
    await db.waAccount.update({ where: { id: acct.id }, data: { sandboxTemplates: [...list, tpl] as any } });
    return { id: tpl.id, status: "APPROVED" };
  }
  return graph<{ id: string; status: string }>(`${acct.wabaId}/message_templates`, acct.token, { json: t });
}

export async function deleteTemplate(acct: WaAcct, name: string) {
  if (acct.sandbox) {
    const a = await db.waAccount.findUnique({ where: { id: acct.id } });
    const list = ((a?.sandboxTemplates as Template[]) || []).filter((x) => x.name !== name);
    await db.waAccount.update({ where: { id: acct.id }, data: { sandboxTemplates: list as any } });
    return;
  }
  await graph(`${acct.wabaId}/message_templates?name=${encodeURIComponent(name)}`, acct.token, { method: "DELETE" });
}

/** Sample image for template review (resumable upload through the app). Returns a header handle. */
export async function uploadTemplateSample(acct: WaAcct, file: Blob, filename: string) {
  if (acct.sandbox) return `practice-sample-${randomToken(4)}`;
  if (!acct.appId) throw new Error("Reconnect WhatsApp so Yood knows your Meta app ID, then try again.");
  const s = await graph<{ id: string }>(
    `${acct.appId}/uploads?file_name=${encodeURIComponent(filename)}&file_length=${file.size}&file_type=${encodeURIComponent(file.type || "image/jpeg")}`,
    acct.token,
    { method: "POST" },
  );
  const res = await fetch(`${BASE}/${s.id}`, { method: "POST", headers: { Authorization: `OAuth ${acct.token}`, file_offset: "0" }, body: file });
  const data = await res.json();
  if (!res.ok || !data.h) throw new GraphError(data?.error?.message || "Upload failed");
  return data.h as string;
}

export async function uploadMedia(acct: WaAcct, file: Blob, filename: string) {
  if (acct.sandbox) return `practice-media-${randomToken(4)}`;
  const fd = new FormData();
  fd.append("messaging_product", "whatsapp");
  fd.append("file", file, filename);
  const r = await graph<{ id: string }>(`${acct.phoneNumberId}/media`, acct.token, { method: "POST", body: fd });
  return r.id;
}

// ── Sending ─────────────────────────────────────────────────────────────
async function send(acct: WaAcct, to: string, payload: Record<string, unknown>): Promise<string> {
  if (acct.sandbox) {
    if (to.endsWith("0000")) throw new GraphError("Practice: this number isn't on WhatsApp (numbers ending in 0000 always fail).", 131026);
    return `wamid.practice.${randomToken(10)}`;
  }
  const r = await graph<{ messages: { id: string }[] }>(`${acct.phoneNumberId}/messages`, acct.token, {
    json: { messaging_product: "whatsapp", recipient_type: "individual", to, ...payload },
  });
  return r.messages?.[0]?.id || "";
}

export const sendText = (acct: WaAcct, to: string, body: string) => send(acct, to, { type: "text", text: { body, preview_url: /https?:\/\//.test(body) } });
export const sendImage = (acct: WaAcct, to: string, link: string, caption?: string) => send(acct, to, { type: "image", image: { link, ...(caption ? { caption } : {}) } });
export const sendButtons = (acct: WaAcct, to: string, body: string, buttons: { id: string; title: string }[]) =>
  send(acct, to, {
    type: "interactive",
    interactive: { type: "button", body: { text: body }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
  });
export const sendList = (acct: WaAcct, to: string, body: string, button: string, rows: { id: string; title: string }[]) =>
  send(acct, to, {
    type: "interactive",
    interactive: { type: "list", body: { text: body }, action: { button: button.slice(0, 20) || "Options", sections: [{ title: "Options", rows: rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24) })) }] } },
  });
export const sendTemplate = (acct: WaAcct, to: string, name: string, language: string, components: unknown[] = []) =>
  send(acct, to, { type: "template", template: { name, language: { code: language }, ...(components.length ? { components } : {}) } });

export async function markRead(acct: WaAcct, messageId: string) {
  if (acct.sandbox) return;
  await graph(`${acct.phoneNumberId}/messages`, acct.token, { json: { messaging_product: "whatsapp", status: "read", message_id: messageId } }).catch(() => null);
}
