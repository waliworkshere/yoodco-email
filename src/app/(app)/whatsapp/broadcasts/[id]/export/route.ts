import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const b = await db.waBroadcast.findUniqueOrThrow({ where: { id } });
  const rows = await db.waBroadcastRecipient.findMany({ where: { broadcastId: id }, orderBy: { name: "asc" } });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = ["name,phone,status,replied_at,error", ...rows.map((r) => [r.name, r.phone, r.status, r.repliedAt?.toISOString() ?? "", r.error].map(esc).join(","))].join("\n");
  return new Response("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${b.name.replace(/[^\w .-]/g, "")}.csv"` } });
}
