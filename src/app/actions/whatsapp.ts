"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import {
  createTemplate, deleteTemplate, findPhoneNumbers, getAccount, getPhoneInfo, graph, inspectToken, listTemplates,
  registerPhone, sendText, subscribeApp, uploadMedia, uploadTemplateSample,
} from "@/lib/whatsapp/client";
import { audienceWhere, runBroadcast } from "@/lib/whatsapp/broadcast";
import { receiveMessage } from "@/lib/whatsapp/inbound";
import { logMessage, upsertContact, windowOpen } from "@/lib/whatsapp/store";
import { normalizePhone } from "@/lib/whatsapp/phone";
import { parseWaSheet } from "@/lib/whatsapp/import";
import { PRESETS } from "@/lib/whatsapp/bot-presets";
import { joinSeriesForTags, syncSeriesMembers, type SeriesStep } from "@/lib/whatsapp/series";
import type { Template, TplComponent, VarSource } from "@/lib/whatsapp/shared";
import type { FlowEdge, FlowNode } from "@/lib/whatsapp/flow-types";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const go = (path: string, params: Record<string, string>) => redirect(`${path}?${new URLSearchParams(params)}`);
type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown) => ({ ok: false as const, error: String((e as Error)?.message || e) });

// ── Connect ─────────────────────────────────────────────────────────────
const PRACTICE_TEMPLATES: Template[] = [
  {
    id: "practice_weekly", name: "weekly_chapter", status: "APPROVED", category: "MARKETING", language: "en_US",
    components: [
      { type: "HEADER", format: "TEXT", text: "This week's chapter 📖" },
      { type: "BODY", text: "Hi {{1}}, here's chapter {{2}}: *{{3}}*.\n\nA 4-minute read to start your week strong: {{4}}\n\nReply with your biggest takeaway, I read every one.", example: { body_text: [["Sarah", "12", "Measure what matters", "https://example.com/ch12"]] } },
      { type: "FOOTER", text: "Reply STOP to unsubscribe" },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Book a call" }, { type: "QUICK_REPLY", text: "Send me more" }] },
    ],
  },
  {
    id: "practice_event", name: "event_invite", status: "APPROVED", category: "MARKETING", language: "en_US",
    components: [
      { type: "BODY", text: "Hi {{1}} 👋 You're invited to {{2}} on {{3}}.\n\nSeats are limited, tap below to save yours.", example: { body_text: [["David", "the Founders Breakfast", "Thursday 8am"]] } },
      { type: "FOOTER", text: "Reply STOP to unsubscribe" },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "I'm in" }, { type: "QUICK_REPLY", text: "Can't make it" }] },
    ],
  },
  {
    id: "practice_reminder", name: "meeting_reminder", status: "APPROVED", category: "UTILITY", language: "en_US",
    components: [{ type: "BODY", text: "Hi {{1}}, a quick reminder of our call on {{2}}. Join here: {{3}}", example: { body_text: [["Sarah", "Tuesday, Dec 2, 10:00 AM", "https://zoom.us/j/123"]] } }],
  },
];

export async function connectPractice(form: FormData) {
  await requireAdmin();
  if (await db.waAccount.count()) go("/whatsapp", { error: "A number is already connected. Disconnect it first." });
  await db.waAccount.create({
    data: {
      wabaId: "practice", phoneNumberId: `practice-${Date.now()}`, displayPhone: "+1 312 555 0147", verifiedName: str(form, "name") || "Yood",
      accessTokenEnc: encrypt("practice"), sandbox: true, sandboxTemplates: PRACTICE_TEMPLATES as any, reminderTemplate: "meeting_reminder", reminderLanguage: "en_US",
    },
  });
  revalidatePath("/", "layout");
  go("/whatsapp", { notice: "Practice number ready. Messages stay inside Yood, so try everything freely." });
}

export async function lookupNumbers(token: string): Promise<Result<{ appId?: string; wabas: { id: string; name: string; phones: { id: string; display_phone_number: string; verified_name: string }[] }[] }>> {
  await requireAdmin();
  try {
    token = token.trim();
    const info = await inspectToken(token);
    if (!info.is_valid) throw new Error("This token isn't valid or has expired. Generate a new one in Meta.");
    const ids = Array.from(new Set((info.granular_scopes || []).filter((s) => s.scope.startsWith("whatsapp_business")).flatMap((s) => s.target_ids || [])));
    const wabas = [];
    for (const id of ids) {
      try {
        const w = await graph<{ id: string; name?: string }>(`${id}?fields=id,name`, token);
        const phones = await findPhoneNumbers(id, token);
        wabas.push({ id, name: w.name || id, phones: phones.data });
      } catch {
        /* not a WhatsApp account id */
      }
    }
    return { ok: true, appId: info.app_id, wabas };
  } catch (e) {
    return fail(e);
  }
}

export async function connectNumber(input: { token: string; wabaId: string; phoneNumberId: string; appSecret?: string; pin?: string }): Promise<Result<{ phone: string; name: string; temporary: boolean }>> {
  await requireAdmin();
  try {
    const token = input.token.trim(), wabaId = input.wabaId.trim(), phoneId = input.phoneNumberId.trim();
    if (!token || !wabaId || !phoneId) throw new Error("Fill in the token and both IDs.");
    const info = await getPhoneInfo(phoneId, token);
    const tokenInfo = await inspectToken(token).catch(() => null);
    await subscribeApp(wabaId, token).catch(() => null);
    if (/^\d{6}$/.test(input.pin || "")) {
      await registerPhone(phoneId, token, input.pin!).catch((e) => {
        if (!/already registered/i.test(e.message)) throw e;
      });
    }
    const data = {
      wabaId, phoneNumberId: phoneId, accessTokenEnc: encrypt(token), appId: tokenInfo?.app_id ?? null,
      appSecretEnc: input.appSecret?.trim() ? encrypt(input.appSecret.trim()) : null,
      displayPhone: info.display_phone_number, verifiedName: info.verified_name, sandbox: false,
    };
    const existing = await db.waAccount.findFirst();
    if (existing) await db.waAccount.update({ where: { id: existing.id }, data });
    else await db.waAccount.create({ data });
    revalidatePath("/", "layout");
    const exp = tokenInfo?.expires_at || 0;
    return { ok: true, phone: info.display_phone_number, name: info.verified_name, temporary: exp > 0 && exp * 1000 - Date.now() < 3 * 86_400_000 };
  } catch (e) {
    return fail(e);
  }
}

export async function disconnectWhatsApp() {
  await requireAdmin();
  await db.waAccount.deleteMany();
  revalidatePath("/", "layout");
  go("/whatsapp", { notice: "WhatsApp disconnected. Contacts, chats and bots are kept." });
}

export async function saveWaSettings(form: FormData) {
  await requireAdmin();
  const a = await db.waAccount.findFirstOrThrow();
  const [name, language] = str(form, "reminderTemplate").split("|");
  await db.waAccount.update({
    where: { id: a.id },
    data: { reminderTemplate: name || null, reminderLanguage: language || null, reminderHours: Math.max(0, Math.min(72, Number(str(form, "reminderHours")) || 0)) },
  });
  go("/whatsapp/settings", { notice: "Saved." });
}

// ── Templates ───────────────────────────────────────────────────────────
export async function getTemplates(): Promise<Result<{ templates: Template[] }>> {
  await requireUser();
  try {
    const acct = await getAccount();
    return { ok: true, templates: acct ? await listTemplates(acct) : [] };
  } catch (e) {
    return fail(e);
  }
}

export async function saveTemplate(t: { name: string; category: string; language: string; components: TplComponent[] }): Promise<Result> {
  await requireUser();
  try {
    const acct = await getAccount();
    if (!acct) throw new Error("Connect WhatsApp first.");
    await createTemplate(acct, t);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function removeTemplate(form: FormData) {
  await requireUser();
  const acct = await getAccount();
  if (acct) {
    try {
      await deleteTemplate(acct, str(form, "name"));
    } catch (e) {
      go("/whatsapp/templates", { error: String((e as Error).message) });
    }
  }
  go("/whatsapp/templates", { notice: "Template deleted." });
}

export async function uploadWaMedia(form: FormData): Promise<Result<{ id: string }>> {
  await requireUser();
  try {
    const acct = await getAccount();
    if (!acct) throw new Error("Connect WhatsApp first.");
    const file = form.get("file") as File | null;
    if (!file) throw new Error("No file.");
    if (file.size > 16 * 1024 * 1024) throw new Error("File is too big (16 MB max).");
    const id = str(form, "purpose") === "template-sample" ? await uploadTemplateSample(acct, file, file.name) : await uploadMedia(acct, file, file.name);
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

// ── Contacts ────────────────────────────────────────────────────────────
const cleanTags = (s: string) => Array.from(new Set(s.split(/[,;]/).map((t) => t.trim()).filter(Boolean)));

export async function addWaContact(form: FormData) {
  await requireUser();
  const phone = normalizePhone(str(form, "phone"));
  if (!phone) go("/whatsapp/contacts", { error: "That doesn't look like a phone number. Include the country code, e.g. +1 312 555 0100." });
  const c = await db.waContact.upsert({
    where: { phone: phone! },
    create: { phone: phone!, name: str(form, "name") || null, tags: cleanTags(str(form, "tags")) },
    update: { name: str(form, "name") || undefined, tags: { push: cleanTags(str(form, "tags")) } },
  });
  await db.waContact.update({ where: { id: c.id }, data: { tags: Array.from(new Set(c.tags)) } }).then(joinSeriesForTags);
  go("/whatsapp/contacts", { notice: "Contact saved." });
}

export async function importWaContacts(form: FormData) {
  await requireUser();
  const file = form.get("file") as File | null;
  if (!file || !file.size) go("/whatsapp/contacts", { error: "Choose a CSV or Excel file." });
  let parsed;
  try {
    parsed = await parseWaSheet(Buffer.from(await file!.arrayBuffer()), file!.name);
  } catch (e) {
    return go("/whatsapp/contacts", { error: String((e as Error).message) });
  }
  const extra = cleanTags(str(form, "tags"));
  let created = 0, updated = 0;
  for (const r of parsed.rows) {
    const tags = Array.from(new Set([...r.tags, ...extra]));
    const ex = await db.waContact.findUnique({ where: { phone: r.phone } });
    const c = ex
      ? await db.waContact.update({ where: { id: ex.id }, data: { name: ex.name || r.name, tags: Array.from(new Set([...ex.tags, ...tags])), attributes: { ...((ex.attributes as object) || {}), ...r.attributes } } })
      : await db.waContact.create({ data: { phone: r.phone, name: r.name, tags, attributes: r.attributes } });
    ex ? updated++ : created++;
    if (tags.length) await joinSeriesForTags(c);
  }
  go("/whatsapp/contacts", { notice: `Imported ${created} new, updated ${updated}${parsed.invalid.length ? `, skipped ${parsed.invalid.length} rows without a valid number` : ""}.` });
}

const ids = (f: FormData) => f.getAll("id").map(String).filter(Boolean);

export async function bulkContacts(form: FormData) {
  await requireUser();
  const list = ids(form);
  const op = str(form, "op");
  const back = str(form, "back") || "/whatsapp/contacts";
  if (!list.length) go(back.split("?")[0], { error: "Select some contacts first." });
  if (op === "delete") {
    await db.waContact.deleteMany({ where: { id: { in: list } } });
    go(back.split("?")[0], { notice: `Deleted ${list.length} contacts.` });
  }
  const tag = str(form, "tag");
  if (!tag) go(back.split("?")[0], { error: "Type a tag to add." });
  for (const id of list) {
    const c = await db.waContact.findUnique({ where: { id } });
    if (!c) continue;
    const u = await db.waContact.update({ where: { id }, data: { tags: op === "untag" ? c.tags.filter((t) => t !== tag) : Array.from(new Set([...c.tags, tag])) } });
    if (op !== "untag") await joinSeriesForTags(u);
  }
  go(back.split("?")[0], { notice: `${op === "untag" ? "Removed" : "Added"} tag "${tag}" for ${list.length} contacts.` });
}

export async function toggleOptIn(id: string) {
  await requireUser();
  const c = await db.waContact.findUniqueOrThrow({ where: { id } });
  await db.waContact.update({ where: { id: c.id }, data: { optedIn: !c.optedIn } });
  revalidatePath("/whatsapp/contacts");
}

export async function addSampleContacts() {
  await requireUser();
  const acct = await getAccount();
  if (!acct?.sandbox) go("/whatsapp/contacts", { error: "Sample contacts are only for the practice number." });
  const names = ["Sarah Cohen", "David Levi", "Rachel Gold", "Michael Stein", "Leah Friedman", "Daniel Katz", "Hannah Rosen", "Josh Weiss", "Maya Klein", "Ethan Shapiro", "Noa Berger", "Ari Feldman", "Talia Adler", "Ben Kaplan", "Yael Mizrahi", "Sam Green", "Dana Roth", "Eli Brown", "Shira Baum", "Adam Sasson", "Lior Peretz", "Gabe Diamond", "Rivka Hart", "Jon Lerner", "Tamar Fox"];
  let n = 0;
  for (const [i, name] of names.entries()) {
    const phone = `1312555${String(1100 + i).padStart(4, "0")}`;
    const tags = [i % 3 === 0 ? "founders" : "community", ...(i % 2 === 0 ? ["weekly-chapter"] : []), ...(i < 6 ? ["vip"] : [])];
    const ex = await db.waContact.findUnique({ where: { phone } });
    if (ex) continue;
    const c = await db.waContact.create({ data: { phone, name, tags, attributes: { first_name: name.split(" ")[0], city: i % 4 ? "Chicago" : "Skokie" } } });
    await joinSeriesForTags(c);
    n++;
  }
  go("/whatsapp/contacts", { notice: `Added ${n} sample contacts with tags like community, founders and weekly-chapter.` });
}

// ── Bulk messages ───────────────────────────────────────────────────────
export async function audienceCount(tags: string[]) {
  await requireUser();
  return db.waContact.count({ where: audienceWhere(tags) });
}

export async function createBroadcast(input: {
  name: string; template: Template; variableMap: VarSource[]; headerMediaId?: string | null; audienceTags: string[]; scheduledAt?: string | null;
}): Promise<Result<{ id: string }>> {
  const user = await requireUser();
  try {
    const acct = await getAccount();
    if (!acct) throw new Error("Connect WhatsApp first.");
    const contacts = await db.waContact.findMany({ where: audienceWhere(input.audienceTags), select: { id: true, name: true, phone: true, attributes: true } });
    if (!contacts.length) throw new Error("No opted-in contacts match this audience.");
    const when = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const scheduled = !!when && when.getTime() > Date.now() + 60_000;
    const header = input.template.components.find((c) => c.type === "HEADER");
    const b = await db.waBroadcast.create({
      data: {
        name: input.name || input.template.name, templateName: input.template.name, templateLanguage: input.template.language,
        templateComponents: input.template.components as any, variableMap: input.variableMap as any, headerMediaId: input.headerMediaId || null,
        headerType: header?.format || null, audienceTags: input.audienceTags, status: scheduled ? "SCHEDULED" : "SENDING",
        scheduledAt: scheduled ? when : null, total: contacts.length, createdById: user.id,
      },
    });
    for (let i = 0; i < contacts.length; i += 500) {
      await db.waBroadcastRecipient.createMany({
        data: contacts.slice(i, i + 500).map((c) => ({ broadcastId: b.id, waContactId: c.id, phone: c.phone, name: c.name, attributes: c.attributes as any })),
      });
    }
    if (!scheduled) after(() => runBroadcast(b.id, 50_000).then(() => undefined));
    return { ok: true, id: b.id };
  } catch (e) {
    return fail(e);
  }
}

export async function kickBroadcast(id: string) {
  await requireUser();
  const b = await db.waBroadcast.findUnique({ where: { id } });
  if (b?.status === "SENDING") after(() => runBroadcast(id, 40_000).then(() => undefined));
  return b?.status ?? null;
}

export async function cancelBroadcast(form: FormData) {
  await requireUser();
  const id = str(form, "id");
  await db.waBroadcast.updateMany({ where: { id, status: { in: ["SCHEDULED", "SENDING"] } }, data: { status: "CANCELED" } });
  go(`/whatsapp/broadcasts/${id}`, { notice: "Stopped. Messages already sent stay sent." });
}

// ── Inbox ───────────────────────────────────────────────────────────────
export async function sendChatReply(form: FormData) {
  await requireUser();
  const id = str(form, "contactId");
  const text = str(form, "text");
  const back = `/whatsapp/inbox`;
  if (!text) go(back, { c: id });
  const acct = await getAccount();
  if (!acct) go(back, { c: id, error: "Connect WhatsApp first." });
  const c = await db.waContact.findUniqueOrThrow({ where: { id } });
  if (!windowOpen(c.lastInboundAt)) go(back, { c: id, error: "WhatsApp only allows free replies within 24 hours of their last message. Send an approved template from Bulk messages instead." });
  try {
    const wamid = await sendText(acct!, c.phone, text);
    await logMessage(c.id, { direction: "out", body: text, waMessageId: wamid, source: "inbox", status: acct!.sandbox ? "read" : "sent" });
  } catch (e) {
    go(back, { c: id, error: String((e as Error).message) });
  }
  go(back, { c: id });
}

export async function markChatRead(id: string) {
  await requireUser();
  await db.waContact.update({ where: { id }, data: { unread: 0 } });
}

export async function resolveHandoff(form: FormData) {
  await requireUser();
  const c = await db.waContact.findUniqueOrThrow({ where: { id: str(form, "contactId") } });
  await db.waContact.update({ where: { id: c.id }, data: { tags: c.tags.filter((t) => t !== "needs-human") } });
  go("/whatsapp/inbox", { c: c.id, notice: "Marked as handled." });
}

/** Practice number only: type a message as if the customer sent it, to test bots and the inbox. */
export async function simulateIncoming(form: FormData) {
  await requireUser();
  const acct = await getAccount();
  if (!acct?.sandbox) go("/whatsapp/inbox", { error: "Practice messages only work on the practice number." });
  const phone = normalizePhone(str(form, "phone")) || (str(form, "contactId") ? (await db.waContact.findUnique({ where: { id: str(form, "contactId") } }))?.phone : null);
  if (!phone) go("/whatsapp/inbox", { error: "Enter a phone number." });
  const text = str(form, "quick") || str(form, "text") || "hi";
  const replyId = str(form, "replyId") || undefined;
  const contact = await upsertContact(phone!, str(form, "name") || null, ["whatsapp-inbound"]);
  await receiveMessage(acct!, { from: phone!, profileName: str(form, "name") || null, text, replyId });
  go("/whatsapp/inbox", { c: contact.id });
}

// ── Bots ────────────────────────────────────────────────────────────────
export async function createBot(form: FormData) {
  await requireUser();
  const p = PRESETS.find((x) => x.key === str(form, "preset")) || PRESETS[0];
  const f = await db.waFlow.create({ data: { name: p.name, keywords: p.keywords, matchType: p.matchType, nodes: p.nodes as any, edges: p.edges as any } });
  redirect(`/whatsapp/bots/${f.id}`);
}

export async function saveBot(id: string, data: { name: string; keywords: string[]; matchType: string; isActive: boolean; nodes: FlowNode[]; edges: FlowEdge[] }): Promise<Result> {
  await requireUser();
  try {
    await db.waFlow.update({
      where: { id },
      data: { name: data.name.trim() || "Untitled bot", keywords: data.keywords, matchType: data.matchType, isActive: data.isActive, nodes: data.nodes as any, edges: data.edges as any },
    });
    revalidatePath("/whatsapp/bots");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleBot(form: FormData) {
  await requireUser();
  const f = await db.waFlow.findUniqueOrThrow({ where: { id: str(form, "id") } });
  await db.waFlow.update({ where: { id: f.id }, data: { isActive: !f.isActive } });
  revalidatePath("/whatsapp/bots");
}

export async function deleteBot(form: FormData) {
  await requireUser();
  await db.waFlow.delete({ where: { id: str(form, "id") } });
  go("/whatsapp/bots", { notice: "Bot deleted." });
}

// ── Weekly series ───────────────────────────────────────────────────────
export async function createSeries(form: FormData) {
  await requireUser();
  const s = await db.waSeries.create({
    data: { name: str(form, "name") || "Weekly chapter", tag: str(form, "tag") || "weekly-chapter", intervalDays: 7, sendHour: 9, steps: [] },
  });
  redirect(`/whatsapp/series/${s.id}`);
}

export async function saveSeries(form: FormData) {
  await requireUser();
  const id = str(form, "id");
  let steps: SeriesStep[] = [];
  try {
    steps = JSON.parse(str(form, "steps") || "[]");
  } catch {
    go(`/whatsapp/series/${id}`, { error: "Couldn't read the messages. Try again." });
  }
  const s = await db.waSeries.update({
    where: { id },
    data: {
      name: str(form, "name") || "Series", tag: str(form, "tag") || "weekly-chapter",
      intervalDays: Math.max(1, Math.min(60, Number(str(form, "intervalDays")) || 7)),
      sendHour: Math.max(0, Math.min(23, Number(str(form, "sendHour")) || 9)),
      steps: steps as any, isActive: form.get("isActive") === "on",
    },
  });
  const joined = await syncSeriesMembers(s);
  go(`/whatsapp/series/${id}`, { notice: s.isActive ? `Saved and running.${joined ? ` ${joined} people with the "${s.tag}" tag joined.` : ""}` : "Saved (paused)." });
}

export async function deleteSeries(form: FormData) {
  await requireUser();
  await db.waSeries.delete({ where: { id: str(form, "id") } });
  go("/whatsapp/series", { notice: "Series deleted." });
}

/** Practice only: send each member's next message now instead of waiting for the day. */
export async function fastForwardSeries(form: FormData) {
  await requireUser();
  const id = str(form, "id");
  const acct = await getAccount();
  if (!acct?.sandbox) go(`/whatsapp/series/${id}`, { error: "Only on the practice number." });
  await db.waSeriesMember.updateMany({ where: { seriesId: id, finishedAt: null }, data: { nextAt: new Date() } });
  const { sendDueSeries } = await import("@/lib/whatsapp/series");
  const n = await sendDueSeries(acct, 500);
  go(`/whatsapp/series/${id}`, { notice: `Sent ${n} messages (practice).` });
}
