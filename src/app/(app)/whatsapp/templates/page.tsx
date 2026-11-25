import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccount, listTemplates } from "@/lib/whatsapp/client";
import { removeTemplate } from "@/app/actions/whatsapp";
import { ConfirmButton } from "@/components/buttons";
import { Badge, Empty, Flash } from "@/components/ui";
import { WaPreview, templateToPreview } from "@/components/WaPreview";

export const metadata = { title: "WhatsApp templates" };
const TONE: Record<string, "good" | "warn" | "bad" | "neutral"> = { APPROVED: "good", PENDING: "warn", REJECTED: "bad", PAUSED: "warn", DISABLED: "bad" };

export default async function Templates({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const acct = await getAccount();
  if (!acct) redirect("/whatsapp");
  let error = "";
  const templates = await listTemplates(acct).catch((e) => { error = e.message; return []; });
  return (
    <>
      <div className="page-head">
        <div className="title">
          <h1>Message templates</h1>
          <p className="muted">WhatsApp requires an approved template to start a conversation or send in bulk. Meta usually approves in minutes. {acct.sandbox ? "On the practice number they're approved instantly." : ""}</p>
        </div>
        <div className="actions"><Link className="btn btn-primary" href="/whatsapp/templates/new">New template</Link></div>
      </div>
      <Flash sp={{ ...sp, ...(error ? { error } : {}) }} />
      {templates.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 20 }}>
          {templates.map((t) => (
            <section key={t.id} className="card">
              <div className="card-head">
                <div><h3 className="mono">{t.name}</h3><p>{t.category.toLowerCase()} · {t.language}</p></div>
                <Badge tone={TONE[t.status] || "neutral"}>{t.status.toLowerCase()}</Badge>
              </div>
              <div className="card-body stack">
                <WaPreview data={templateToPreview(t, acct.verifiedName || undefined)} />
                <div className="actions">
                  {t.status === "APPROVED" ? <Link className="btn btn-sm" href={`/whatsapp/broadcasts/new?t=${encodeURIComponent(t.name)}`}>Send in bulk</Link> : null}
                  <form action={removeTemplate}><input type="hidden" name="name" value={t.name} /><ConfirmButton className="btn btn-sm btn-danger" confirm={`Delete template ${t.name}?`}>Delete</ConfirmButton></form>
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <section className="card"><Empty title="No templates yet" actions={<><Link className="btn btn-primary" href="/whatsapp/templates/new">New template</Link></>}>Write your message once, then send it to as many people as you like.</Empty></section>
      )}
    </>
  );
}
