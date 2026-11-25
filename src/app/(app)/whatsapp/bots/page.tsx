import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createBot, deleteBot, toggleBot } from "@/app/actions/whatsapp";
import { PRESETS } from "@/lib/whatsapp/bot-presets";
import { ConfirmButton, SubmitButton } from "@/components/buttons";
import { Flash, fmtNum } from "@/components/ui";

export const metadata = { title: "Auto-reply bots" };

export default async function Bots({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (!(await db.waAccount.count())) redirect("/whatsapp");
  const flows = await db.waFlow.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <>
      <div className="page-head">
        <div className="title"><h1>Auto-reply bots</h1><p className="muted">When someone texts a word like “hi”, “join” or “call”, a bot answers instantly, day or night: a menu, questions, a booking link, a tag. Anything it can't handle goes to the inbox for a person.</p></div>
      </div>
      <Flash sp={sp} />
      {flows.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 20 }}>
          {flows.map((f) => (
            <section key={f.id} className="card">
              <div className="card-head">
                <div><h3><Link href={`/whatsapp/bots/${f.id}`}>{f.name}</Link></h3><p>{fmtNum(f.runs)} conversations</p></div>
                <form action={toggleBot}><input type="hidden" name="id" value={f.id} /><button className="toggle" aria-pressed={f.isActive} aria-label={f.isActive ? "Turn off" : "Turn on"} /></form>
              </div>
              <div className="card-body stack">
                <div>{f.matchType === "any" ? <span className="tagchip">Replies to any message</span> : f.keywords.map((k) => <span key={k} className="tagchip">{k}</span>)}</div>
                <div className="actions">
                  <Link className="btn btn-sm" href={`/whatsapp/bots/${f.id}`}>Edit</Link>
                  <form action={deleteBot}><input type="hidden" name="id" value={f.id} /><ConfirmButton className="btn btn-sm btn-danger" confirm={`Delete ${f.name}?`}>Delete</ConfirmButton></form>
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : null}
      <section className="card">
        <div className="card-head"><h2>New bot</h2><p>Start from a ready-made one and change the words</p></div>
        <div className="card-body picks">
          {PRESETS.map((p) => (
            <form key={p.key} action={createBot}>
              <input type="hidden" name="preset" value={p.key} />
              <SubmitButton className="pick"><b>{p.name}</b><span className="small muted">{p.desc}</span></SubmitButton>
            </form>
          ))}
        </div>
      </section>
    </>
  );
}
