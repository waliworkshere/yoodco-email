import { db } from "../db";
import { markRead, sendText, type WaAcct } from "./client";
import { handleInbound } from "./flow-engine";
import { logMessage, upsertContact } from "./store";

const STOP_WORDS = ["stop", "unsubscribe", "stop all", "cancel"];
const START_WORDS = ["start", "unstop"];

/** Handles one incoming WhatsApp message: saves it, honours STOP/START, credits the broadcast, runs bots. */
export async function receiveMessage(acct: WaAcct, m: { from: string; profileName?: string | null; text: string; replyId?: string; type?: string; waMessageId?: string; payload?: unknown }) {
  let contact = await upsertContact(m.from, m.profileName, ["whatsapp-inbound"]);
  await logMessage(contact.id, { direction: "in", type: m.type || "text", body: m.text || `[${m.type || "message"}]`, waMessageId: m.waMessageId, source: "customer", payload: m.payload });
  if (m.waMessageId) markRead(acct, m.waMessageId);

  // A reply within 3 days of a bulk message counts as a reply to it
  const recent = await db.waBroadcastRecipient.findFirst({
    where: { waContactId: contact.id, repliedAt: null, status: { in: ["SENT", "DELIVERED", "READ"] }, updatedAt: { gt: new Date(Date.now() - 3 * 86_400_000) } },
    orderBy: { updatedAt: "desc" },
  });
  if (recent) {
    await db.waBroadcastRecipient.update({ where: { id: recent.id }, data: { repliedAt: new Date(), status: "READ" } });
    await db.waBroadcast.update({ where: { id: recent.broadcastId }, data: { replied: { increment: 1 } } });
  }

  const word = (m.text || "").trim().toLowerCase();
  if (STOP_WORDS.includes(word)) {
    await db.waContact.update({ where: { id: contact.id }, data: { optedIn: false } });
    await db.waSeriesMember.updateMany({ where: { waContactId: contact.id, finishedAt: null }, data: { finishedAt: new Date() } });
    const body = "You won't get more messages from us. Reply START any time to join again.";
    const id = await sendText(acct, m.from, body).catch(() => "");
    await logMessage(contact.id, { direction: "out", body, waMessageId: id, source: "bot" });
    return { action: "unsubscribed" };
  }
  if (START_WORDS.includes(word)) contact = await db.waContact.update({ where: { id: contact.id }, data: { optedIn: true } });

  const bot = await handleInbound(acct, contact, { text: m.text, replyId: m.replyId }).catch((e) => {
    console.error("bot error", e);
    return null;
  });
  return { action: bot ? `bot: ${bot}` : "saved" };
}

const LOWER: Record<string, string[]> = { sent: ["PENDING"], delivered: ["PENDING", "SENT"], read: ["PENDING", "SENT", "DELIVERED"], failed: ["PENDING", "SENT"] };
const LOWER_MSG: Record<string, (string | null)[]> = { sent: [null], delivered: ["sent", null], read: ["sent", "delivered", null], failed: ["sent", null] };

/** Delivery/read ticks from Meta. Returns the broadcasts that changed. */
export async function receiveStatus(st: { id: string; status: string; errors?: { title?: string; error_data?: { details?: string } }[] }) {
  const lower = LOWER[st.status];
  if (!lower) return [];
  const err = st.errors?.[0] ? `${st.errors[0].title || ""} ${st.errors[0].error_data?.details || ""}`.trim() : null;
  const allowed = LOWER_MSG[st.status];
  await db.waMessage.updateMany({ where: { waMessageId: st.id, OR: allowed.map((s) => (s === null ? { status: null } : { status: s })) }, data: { status: st.status } });
  const rows = await db.waBroadcastRecipient.findMany({ where: { waMessageId: st.id, status: { in: lower as any } }, select: { id: true, broadcastId: true } });
  for (const r of rows) await db.waBroadcastRecipient.update({ where: { id: r.id }, data: { status: st.status.toUpperCase() as any, ...(err ? { error: err } : {}) } });
  return Array.from(new Set(rows.map((r) => r.broadcastId)));
}
