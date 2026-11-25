import { db } from "../db";

/** Writes one message to a chat and updates the chat list preview. */
export async function logMessage(waContactId: string, m: {
  direction: "in" | "out"; body: string; type?: string; waMessageId?: string | null; status?: string | null; source: string; payload?: unknown;
}) {
  const now = new Date();
  const msg = await db.waMessage.create({
    data: {
      waContactId, direction: m.direction, type: m.type || "text", body: m.body, waMessageId: m.waMessageId || null,
      status: m.status ?? (m.direction === "out" ? "sent" : null), source: m.source, payload: (m.payload as any) ?? undefined,
    },
  });
  await db.waContact.update({
    where: { id: waContactId },
    data: {
      lastMessageAt: now,
      lastMessagePreview: (m.direction === "out" ? "You: " : "") + m.body.slice(0, 90),
      ...(m.direction === "in" ? { lastInboundAt: now, unread: { increment: 1 } } : {}),
    },
  });
  return msg;
}

/** Finds or creates the WhatsApp contact for a number, linking the email contact with the same name when obvious. */
export async function upsertContact(phone: string, name?: string | null, tags: string[] = []) {
  const existing = await db.waContact.findUnique({ where: { phone } });
  if (existing) {
    if (!existing.name && name) return db.waContact.update({ where: { id: existing.id }, data: { name } });
    return existing;
  }
  return db.waContact.create({ data: { phone, name: name || null, tags } });
}

const OPEN_MS = 24 * 3600 * 1000;
/** WhatsApp lets you write freely only within 24 hours of the person's last message. */
export const windowOpen = (lastInboundAt: Date | null | undefined) => !!lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < OPEN_MS;
