import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import type { FlowEdge, FlowNode } from "@/lib/whatsapp/flow-types";
import { FlowBuilder } from "./FlowBuilder";

export const metadata = { title: "Bot builder" };

export default async function BotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await db.waFlow.findUnique({ where: { id } });
  if (!f) notFound();
  const acct = await db.waAccount.findFirst({ select: { sandbox: true } });
  return (
    <FlowBuilder
      flow={{ id: f.id, name: f.name, keywords: f.keywords, matchType: f.matchType, isActive: f.isActive, nodes: f.nodes as unknown as FlowNode[], edges: f.edges as unknown as FlowEdge[] }}
      sandbox={!!acct?.sandbox}
    />
  );
}
