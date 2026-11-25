import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { decrypt } from "@/lib/crypto";
import { getAccount } from "@/lib/whatsapp/client";
import { receiveMessage, receiveStatus } from "@/lib/whatsapp/inbound";
import { refreshStats } from "@/lib/whatsapp/broadcast";

export const runtime = "nodejs";
export const maxDuration = 30;

// Meta checks the webhook URL with a GET request
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === env.whatsappVerifyToken) {
    return new Response(p.get("hub.challenge") || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

function validSignature(raw: string, header: string | null, secret: string) {
  if (!header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(header));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const raw = await req.text();
  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true });
  }
  const acct = await getAccount();
  if (!acct || acct.sandbox) return NextResponse.json({ ok: true });
  const row = await db.waAccount.findUnique({ where: { id: acct.id } });
  const secret = row?.appSecretEnc ? decrypt(row.appSecretEnc) : process.env.META_APP_SECRET || "";
  if (secret && !validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== "messages") continue;
      const v = change.value || {};
      if (v.metadata?.phone_number_id !== acct.phoneNumberId) continue;
      try {
        const touched = new Set<string>();
        for (const st of v.statuses || []) (await receiveStatus(st)).forEach((b) => touched.add(b));
        for (const b of touched) await refreshStats(b);
        for (const m of v.messages || []) {
          const text: string =
            m.text?.body || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || m.button?.text || m.image?.caption || m.video?.caption || m.document?.caption || "";
          await receiveMessage(acct, {
            from: m.from,
            profileName: v.contacts?.find((c: any) => c.wa_id === m.from)?.profile?.name || null,
            text,
            replyId: m.interactive?.button_reply?.id || m.interactive?.list_reply?.id,
            type: m.type,
            waMessageId: m.id,
            payload: m,
          });
        }
      } catch (e) {
        console.error("whatsapp webhook error", e);
      }
    }
  }
  return NextResponse.json({ ok: true });
}
