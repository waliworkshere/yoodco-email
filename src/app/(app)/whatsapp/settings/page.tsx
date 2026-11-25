import Link from "next/link";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getAccount, listTemplates } from "@/lib/whatsapp/client";
import { disconnectWhatsApp, saveWaSettings } from "@/app/actions/whatsapp";
import { ConfirmButton, SubmitButton } from "@/components/buttons";
import { Flash } from "@/components/ui";
import { formatPhone } from "@/lib/whatsapp/shared";
import { redirect } from "next/navigation";

export const metadata = { title: "WhatsApp settings" };

export default async function WaSettings({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const row = await db.waAccount.findFirst();
  if (!row) redirect("/whatsapp");
  const acct = await getAccount();
  const templates = await listTemplates(acct!).catch(() => []);
  const approved = templates.filter((t) => t.status === "APPROVED");
  return (
    <>
      <div className="page-head"><div className="title"><h1>WhatsApp settings</h1></div></div>
      <Flash sp={sp} />
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2>Connected number</h2></div>
          <div className="card-body stack">
            <p><b>{row.verifiedName}</b> · {row.displayPhone ? formatPhone(row.displayPhone) : ""} {row.sandbox ? <span className="badge plain">Practice</span> : <span className="badge" style={{ color: "var(--green-ink)" }}>Live</span>}</p>
            {row.sandbox ? (
              <p className="muted small">Messages stay inside Yood. When you're ready, connect the real number: contacts, chats, templates you recreate and bots all carry over.</p>
            ) : (
              <>
                <p className="muted small">Paste these in Meta → WhatsApp → Configuration → Webhook if replies stop arriving:</p>
                <div className="field"><label>Callback URL</label><input className="input mono" readOnly value={`${env.appUrl}/api/whatsapp/webhook`} /></div>
                <div className="field"><label>Verify token</label><input className="input mono" readOnly value={env.whatsappVerifyToken} /></div>
              </>
            )}
            <div className="actions">
              <Link className="btn" href="/whatsapp/connect">{row.sandbox ? "Connect real number" : "Change number"}</Link>
              <form action={disconnectWhatsApp}><ConfirmButton confirm="Disconnect this number? Contacts, chats and bots are kept.">Disconnect</ConfirmButton></form>
            </div>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h2>Meeting reminders</h2><p>For calls booked from your campaigns</p></div>
          <form action={saveWaSettings} className="card-body stack">
            <p className="muted small">The booking page asks for an optional WhatsApp number. Yood sends a reminder before the call with the time and the Zoom link, which cuts no-shows.</p>
            <div className="field">
              <label htmlFor="rt">Reminder template</label>
              <select className="select" id="rt" name="reminderTemplate" defaultValue={row.reminderTemplate ? `${row.reminderTemplate}|${row.reminderLanguage}` : ""}>
                <option value="">None (plain message only when the chat is open)</option>
                {approved.map((t) => <option key={t.id} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
              </select>
              <p className="hint">A Utility template with three blanks: {"{{1}}"} first name, {"{{2}}"} date and time, {"{{3}}"} join link.</p>
            </div>
            <div className="field" style={{ maxWidth: 220 }}>
              <label htmlFor="rh">Hours before the call</label>
              <input className="input" id="rh" name="reminderHours" type="number" min={0} max={72} defaultValue={row.reminderHours} />
              <p className="hint">0 turns reminders off.</p>
            </div>
            <div><SubmitButton>Save</SubmitButton></div>
          </form>
        </section>
      </div>
    </>
  );
}
