import type { WaContact, WaFlow } from "@prisma/client";
import { db } from "../db";
import { sendButtons, sendImage, sendList, sendText, type WaAcct } from "./client";
import { logMessage } from "./store";
import { joinSeriesForTags } from "./series";
import type { FlowEdge, FlowNode } from "./flow-types";

type Input = { text: string; replyId?: string };
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** {name}, {first_name}, {phone} and any saved answer like {area} */
function fill(text: string, c: WaContact) {
  const attrs = (c.attributes as Record<string, unknown>) || {};
  return text.replace(/\{(\w+)\}/g, (_, k) =>
    k === "name" ? c.name || "" : k === "first_name" ? (c.name || "").split(/\s+/)[0] : k === "phone" ? c.phone : String(attrs[k] ?? ""),
  );
}

const nodesOf = (f: WaFlow) => (f.nodes as unknown as FlowNode[]) || [];
const edgesOf = (f: WaFlow) => (f.edges as unknown as FlowEdge[]) || [];
function nextOf(flow: WaFlow, nodeId: string, handle = "next") {
  return edgesOf(flow).find((e) => e.source === nodeId && (e.sourceHandle || "next") === handle)?.target ?? null;
}

/** Picks the bot for an incoming message: keyword match first, then an open conversation, then the default bot. */
export async function handleInbound(acct: WaAcct, contact: WaContact, input: Input) {
  const flows = await db.waFlow.findMany({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  if (!flows.length) return null;
  const text = norm(input.text || "");
  const keywordFlow = flows.find((f) => {
    const kws = f.keywords.map(norm).filter(Boolean);
    if (f.matchType === "exact") return kws.includes(text);
    if (f.matchType === "contains") return kws.some((k) => text.includes(k));
    return false;
  });
  if (keywordFlow) return startFlow(acct, contact, keywordFlow);
  const session = await db.waFlowSession.findUnique({ where: { waContactId: contact.id } });
  if (session) {
    const flow = flows.find((f) => f.id === session.flowId);
    if (flow) return continueFlow(acct, contact, flow, session.nodeId, input);
  }
  const fallback = flows.find((f) => f.matchType === "any");
  if (fallback) return startFlow(acct, contact, fallback);
  return null;
}

async function startFlow(acct: WaAcct, contact: WaContact, flow: WaFlow) {
  await db.waFlow.update({ where: { id: flow.id }, data: { runs: { increment: 1 } } });
  const start = nodesOf(flow).find((n) => n.type === "start");
  if (!start) return flow.name;
  await run(acct, contact, flow, nextOf(flow, start.id));
  return flow.name;
}

async function continueFlow(acct: WaAcct, contact: WaContact, flow: WaFlow, nodeId: string, input: Input) {
  const node = nodesOf(flow).find((n) => n.id === nodeId);
  if (!node) return endSession(contact);
  if (node.type === "choices") {
    const opts = node.data.options || [];
    let idx = -1;
    if (input.replyId?.startsWith(node.id + ":")) idx = Number(input.replyId.split(":")[1]);
    if (idx < 0) idx = opts.findIndex((o) => norm(o) === norm(input.text || ""));
    if (idx < 0 && /^\d+$/.test(input.text?.trim() || "")) {
      const n = Number(input.text.trim()) - 1;
      if (n >= 0 && n < opts.length) idx = n;
    }
    await run(acct, contact, flow, idx < 0 ? node.id : nextOf(flow, node.id, `opt-${idx}`));
    return flow.name;
  }
  if (node.type === "question" && node.data.saveAs) {
    const key = node.data.saveAs.trim().toLowerCase().replace(/\s+/g, "_");
    const attributes = { ...((contact.attributes as Record<string, unknown>) || {}), [key]: input.text };
    contact = await db.waContact.update({ where: { id: contact.id }, data: { attributes: attributes as any } });
  }
  await run(acct, contact, flow, nextOf(flow, node.id));
  return flow.name;
}

const endSession = (c: WaContact) => db.waFlowSession.deleteMany({ where: { waContactId: c.id } }).then(() => null);
const wait = (c: WaContact, flow: WaFlow, nodeId: string) =>
  db.waFlowSession.upsert({ where: { waContactId: c.id }, create: { waContactId: c.id, flowId: flow.id, nodeId }, update: { flowId: flow.id, nodeId } });

async function addTag(contact: WaContact, tag: string) {
  const tags = Array.from(new Set([...contact.tags, tag]));
  const c = await db.waContact.update({ where: { id: contact.id }, data: { tags } });
  await joinSeriesForTags(c);
  return c;
}

async function run(acct: WaAcct, contact: WaContact, flow: WaFlow, nodeId: string | null) {
  const nodes = nodesOf(flow);
  for (let step = 0; step < 15 && nodeId; step++) {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) break;
    const text = fill(node.data.text || "", contact);
    switch (node.type) {
      case "start":
        nodeId = nextOf(flow, node.id);
        continue;
      case "message": {
        if (node.data.imageUrl) {
          const id = await sendImage(acct, contact.phone, node.data.imageUrl, text || undefined);
          await logMessage(contact.id, { direction: "out", type: "image", body: text || "[image]", waMessageId: id, source: "bot" });
        } else if (text) {
          const id = await sendText(acct, contact.phone, text);
          await logMessage(contact.id, { direction: "out", body: text, waMessageId: id, source: "bot" });
        }
        if (!acct.sandbox) await new Promise((r) => setTimeout(r, 600)); // keep message order
        nodeId = nextOf(flow, node.id);
        continue;
      }
      case "tag":
        if (node.data.tag) contact = await addTag(contact, node.data.tag.trim());
        nodeId = nextOf(flow, node.id);
        continue;
      case "choices": {
        const opts = (node.data.options || []).filter(Boolean);
        const body = text || "Please choose:";
        const items = opts.map((o, i) => ({ id: `${node.id}:${i}`, title: o }));
        const id = opts.length <= 3 ? await sendButtons(acct, contact.phone, body, items) : await sendList(acct, contact.phone, body, node.data.buttonText || "Options", items);
        await logMessage(contact.id, { direction: "out", type: "interactive", body: `${body}\n${opts.map((o, i) => `${i + 1}. ${o}`).join("\n")}`, waMessageId: id, source: "bot" });
        await wait(contact, flow, node.id);
        return;
      }
      case "question": {
        const id = await sendText(acct, contact.phone, text || "?");
        await logMessage(contact.id, { direction: "out", body: text || "?", waMessageId: id, source: "bot" });
        await wait(contact, flow, node.id);
        return;
      }
      case "handoff": {
        if (text) {
          const id = await sendText(acct, contact.phone, text);
          await logMessage(contact.id, { direction: "out", body: text, waMessageId: id, source: "bot" });
        }
        await addTag(contact, "needs-human");
        await endSession(contact);
        return;
      }
    }
  }
  await endSession(contact);
}
