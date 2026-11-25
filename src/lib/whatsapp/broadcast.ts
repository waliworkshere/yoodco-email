import { db } from "../db";
import { getAccount, sendTemplate, type WaAcct } from "./client";
import { bodyOf, fillBody, resolveVar, type TplComponent, type VarSource } from "./shared";
import { logMessage } from "./store";

type Recip = { name: string | null; phone: string; attributes: unknown };

/** The `components` part of a template send: header media + body variables. */
export function buildComponents(b: { variableMap: unknown; headerMediaId: string | null; headerType: string | null }, r: Recip) {
  const comps: unknown[] = [];
  if (b.headerMediaId && b.headerType && b.headerType !== "TEXT") {
    const kind = b.headerType.toLowerCase();
    comps.push({ type: "header", parameters: [{ type: kind, [kind]: { id: b.headerMediaId } }] });
  }
  const vars = (b.variableMap as VarSource[]) || [];
  if (vars.length) comps.push({ type: "body", parameters: vars.map((v) => ({ type: "text", text: resolveVar(v, { name: r.name, phone: r.phone, attributes: r.attributes as any }) })) });
  return comps;
}

export function renderBody(components: unknown, variableMap: unknown, r: Recip) {
  const vars = ((variableMap as VarSource[]) || []).map((v) => resolveVar(v, { name: r.name, phone: r.phone, attributes: r.attributes as any }));
  return fillBody(bodyOf({ components: components as TplComponent[] }), vars);
}

export async function refreshStats(broadcastId: string) {
  const rows = await db.waBroadcastRecipient.groupBy({ by: ["status"], where: { broadcastId }, _count: true });
  const n = (s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  const replied = await db.waBroadcastRecipient.count({ where: { broadcastId, repliedAt: { not: null } } });
  const read = n("READ"), delivered = n("DELIVERED") + read, sent = n("SENT") + delivered, failed = n("FAILED"), pending = n("PENDING");
  const b = await db.waBroadcast.update({ where: { id: broadcastId }, data: { sent, delivered, read, failed, replied } });
  if (b.status === "SENDING" && pending === 0) await db.waBroadcast.update({ where: { id: broadcastId }, data: { status: sent === 0 && failed > 0 ? "FAILED" : "COMPLETED" } });
}

/** Sends pending recipients of one broadcast for up to `budgetMs`. 10 at a time, like Meta recommends for bursts. */
export async function runBroadcast(broadcastId: string, budgetMs: number, acct?: WaAcct | null) {
  const started = Date.now();
  acct = acct ?? (await getAccount());
  const b = await db.waBroadcast.findUnique({ where: { id: broadcastId } });
  if (!b || !acct) return 0;
  if (b.status === "SCHEDULED") {
    if (b.scheduledAt && b.scheduledAt > new Date()) return 0;
    await db.waBroadcast.update({ where: { id: b.id }, data: { status: "SENDING" } });
  }
  if (b.status !== "SENDING" && b.status !== "SCHEDULED") return 0;
  let done = 0;
  while (Date.now() - started < budgetMs) {
    const batch = await db.waBroadcastRecipient.findMany({ where: { broadcastId, status: "PENDING" }, take: 60 });
    if (!batch.length) break;
    for (let i = 0; i < batch.length; i += 10) {
      await Promise.all(
        batch.slice(i, i + 10).map(async (r) => {
          try {
            const wamid = await sendTemplate(acct!, r.phone, b.templateName, b.templateLanguage, buildComponents(b, r));
            // Practice numbers act like a real send: delivered at once, most get read a moment later.
            const status = acct!.sandbox ? (Math.random() < 0.72 ? "READ" : "DELIVERED") : "SENT";
            await db.waBroadcastRecipient.update({ where: { id: r.id }, data: { status, waMessageId: wamid, error: null } });
            if (r.waContactId) await logMessage(r.waContactId, { direction: "out", type: "template", body: renderBody(b.templateComponents, b.variableMap, r), waMessageId: wamid, status: status.toLowerCase(), source: "broadcast" });
          } catch (e: any) {
            await db.waBroadcastRecipient.update({ where: { id: r.id }, data: { status: "FAILED", error: String(e?.message || e).slice(0, 300) } });
          }
          done++;
        }),
      );
      if (Date.now() - started > budgetMs) break;
    }
    await refreshStats(broadcastId);
  }
  await refreshStats(broadcastId);
  return done;
}

/** Called by the sender every pass: starts scheduled broadcasts and keeps big ones going. */
export async function sendDueBroadcasts(budgetMs = 15_000) {
  const acct = await getAccount();
  if (!acct) return 0;
  const due = await db.waBroadcast.findMany({
    where: { OR: [{ status: "SENDING" }, { status: "SCHEDULED", scheduledAt: { lte: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 5,
  });
  let n = 0;
  const per = Math.max(4000, Math.floor(budgetMs / Math.max(due.length, 1)));
  for (const b of due) n += await runBroadcast(b.id, per, acct);
  return n;
}

/** Contacts a broadcast would reach: opted in, matching any of the tags (all when none given). */
export function audienceWhere(tags: string[]) {
  return { optedIn: true, ...(tags.length ? { tags: { hasSome: tags } } : {}) };
}
