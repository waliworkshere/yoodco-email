import type { WaContact, WaSeries } from "@prisma/client";
import { db } from "../db";
import { env } from "../env";
import { zonedDate, zonedToUtc } from "../meetings/time";
import { getAccount, sendTemplate, type WaAcct } from "./client";
import { buildComponents, renderBody } from "./broadcast";
import { logMessage } from "./store";
import type { VarSource } from "./shared";

export type SeriesStep = { templateName: string; language: string; variableMap: VarSource[]; components?: unknown };

/** The next time it is `hour`:00 in the workspace time zone, `addDays` days from `from` at the earliest. */
export function nextSendTime(from: Date, hour: number, addDays = 0, tz = env.displayTimezone) {
  const base = new Date(from.getTime() + addDays * 86_400_000);
  const d = zonedDate(base, tz);
  let at = zonedToUtc(d.year, d.month, d.day, hour * 60, tz);
  if (at.getTime() < from.getTime() + (addDays ? 0 : 60_000)) {
    const t = zonedDate(new Date(base.getTime() + 86_400_000), tz);
    at = zonedToUtc(t.year, t.month, t.day, hour * 60, tz);
  }
  return at;
}

/** Adds a contact to every active series whose tag they now have. */
export async function joinSeriesForTags(c: WaContact) {
  const series = await db.waSeries.findMany({ where: { isActive: true, tag: { in: c.tags } } });
  for (const s of series) {
    await db.waSeriesMember.upsert({
      where: { seriesId_waContactId: { seriesId: s.id, waContactId: c.id } },
      create: { seriesId: s.id, waContactId: c.id, nextAt: nextSendTime(new Date(), s.sendHour) },
      update: {},
    });
  }
}

/** When a series is switched on, everyone who already has its tag joins. */
export async function syncSeriesMembers(s: WaSeries) {
  if (!s.isActive) return 0;
  const contacts = await db.waContact.findMany({ where: { tags: { has: s.tag }, optedIn: true }, select: { id: true } });
  const next = nextSendTime(new Date(), s.sendHour);
  const r = await db.waSeriesMember.createMany({ data: contacts.map((c) => ({ seriesId: s.id, waContactId: c.id, nextAt: next })), skipDuplicates: true });
  return r.count;
}

/** Sends the due series messages (one step per member). */
export async function sendDueSeries(acct?: WaAcct | null, limit = 40) {
  acct = acct ?? (await getAccount());
  if (!acct) return 0;
  const due = await db.waSeriesMember.findMany({
    where: { finishedAt: null, nextAt: { lte: new Date() }, series: { isActive: true } },
    include: { series: true, waContact: true }, take: limit, orderBy: { nextAt: "asc" },
  });
  let n = 0;
  for (const m of due) {
    const steps = (m.series.steps as unknown as SeriesStep[]) || [];
    const step = steps[m.nextStep];
    if (!step || !m.waContact.optedIn) {
      await db.waSeriesMember.update({ where: { id: m.id }, data: { finishedAt: new Date() } });
      continue;
    }
    const b = { variableMap: step.variableMap, headerMediaId: null, headerType: null };
    try {
      const id = await sendTemplate(acct, m.waContact.phone, step.templateName, step.language, buildComponents(b, m.waContact));
      await logMessage(m.waContactId, { direction: "out", type: "template", body: renderBody(step.components || [], step.variableMap, m.waContact) || `[${step.templateName}]`, waMessageId: id, status: acct.sandbox ? "delivered" : "sent", source: "series" });
      const last = m.nextStep + 1 >= steps.length;
      await db.waSeriesMember.update({
        where: { id: m.id },
        data: { nextStep: m.nextStep + 1, lastError: null, ...(last ? { finishedAt: new Date() } : { nextAt: nextSendTime(new Date(), m.series.sendHour, m.series.intervalDays) }) },
      });
      n++;
    } catch (e: any) {
      await db.waSeriesMember.update({ where: { id: m.id }, data: { lastError: String(e?.message || e).slice(0, 300), nextAt: new Date(Date.now() + 6 * 3600_000) } });
    }
  }
  return n;
}
