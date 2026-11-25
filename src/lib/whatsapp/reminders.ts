import { db } from "../db";
import { env } from "../env";
import { getAccount, sendTemplate, sendText, type WaAcct } from "./client";
import { logMessage, upsertContact, windowOpen } from "./store";
import { normalizePhone } from "./phone";

function when(d: Date) {
  return d.toLocaleString("en-US", { timeZone: env.displayTimezone, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * Meeting reminders on WhatsApp: when a booked meeting has a phone number and starts within
 * the reminder window, send the reminder template (or a plain message if the chat is open).
 * Template variables: {{1}} first name, {{2}} date and time, {{3}} video/location link.
 */
export async function sendDueReminders(acct?: WaAcct | null) {
  acct = acct ?? (await getAccount());
  if (!acct) return 0;
  const a = await db.waAccount.findUnique({ where: { id: acct.id } });
  if (!a || a.reminderHours <= 0) return 0;
  const now = new Date();
  const due = await db.meeting.findMany({
    where: { status: "BOOKED", phone: { not: null }, reminderSentAt: null, startsAt: { gt: now, lte: new Date(now.getTime() + a.reminderHours * 3600_000) } },
    take: 20,
  });
  let n = 0;
  for (const m of due) {
    const phone = normalizePhone(m.phone);
    if (!phone || !m.startsAt) {
      await db.meeting.update({ where: { id: m.id }, data: { reminderSentAt: now } });
      continue;
    }
    const contact = await upsertContact(phone, m.name);
    const first = (m.name || "").split(/\s+/)[0] || "there";
    const link = m.location || "the link in your calendar invite";
    const text = `Hi ${first}, a quick reminder of our call on ${when(m.startsAt)}. Join here: ${link}`;
    try {
      let id: string;
      if (windowOpen(contact.lastInboundAt) || !a.reminderTemplate) {
        if (!windowOpen(contact.lastInboundAt) && !acct.sandbox) throw new Error("Choose a reminder template in WhatsApp settings.");
        id = await sendText(acct, phone, text);
      } else {
        id = await sendTemplate(acct, phone, a.reminderTemplate, a.reminderLanguage || "en_US", [
          { type: "body", parameters: [first, when(m.startsAt), link].map((t) => ({ type: "text", text: t })) },
        ]);
      }
      await logMessage(contact.id, { direction: "out", body: text, waMessageId: id, source: "reminder", status: acct.sandbox ? "delivered" : "sent" });
      await db.meeting.update({ where: { id: m.id }, data: { reminderSentAt: new Date() } });
      n++;
    } catch (e: any) {
      await db.meeting.update({ where: { id: m.id }, data: { reminderSentAt: new Date(), notes: [m.notes, `WhatsApp reminder failed: ${e?.message || e}`].filter(Boolean).join("\n") } });
    }
  }
  return n;
}
