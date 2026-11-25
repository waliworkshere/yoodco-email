import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getAccount, listTemplates } from "@/lib/whatsapp/client";
import { BroadcastWizard } from "./BroadcastWizard";

export const metadata = { title: "New bulk message" };

export default async function NewBroadcast({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const acct = await getAccount();
  if (!acct) redirect("/whatsapp");
  const [templates, tagRows, optedIn, attrRows, sample] = await Promise.all([
    listTemplates(acct).catch(() => []),
    db.$queryRaw<{ tag: string; n: bigint }[]>`SELECT unnest(tags) AS tag, count(*) AS n FROM "WaContact" WHERE "optedIn" GROUP BY 1 ORDER BY 2 DESC LIMIT 50`,
    db.waContact.count({ where: { optedIn: true } }),
    db.$queryRaw<{ k: string }[]>`SELECT DISTINCT jsonb_object_keys(attributes) AS k FROM "WaContact" LIMIT 40`,
    db.waContact.findFirst({ where: { optedIn: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return (
    <>
      <div className="page-head"><div className="title"><h1>New bulk message</h1><p className="muted">Four short steps.</p></div></div>
      <BroadcastWizard
        templates={templates.filter((t) => t.status === "APPROVED")}
        tags={tagRows.map((t) => ({ tag: t.tag, n: Number(t.n) }))}
        optedIn={optedIn}
        attributes={attrRows.map((r) => r.k)}
        sample={sample ? { name: sample.name, phone: sample.phone, attributes: sample.attributes as Record<string, unknown> } : { name: "Sarah Cohen", phone: "13125550100", attributes: {} }}
        businessName={acct.verifiedName || "Yood"}
        fromPhone={acct.displayPhone || ""}
        initialTemplate={sp.t || ""}
        sandbox={acct.sandbox}
      />
    </>
  );
}
