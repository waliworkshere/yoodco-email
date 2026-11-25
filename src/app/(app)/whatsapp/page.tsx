import Link from "next/link";
import { db } from "@/lib/db";
import { connectPractice } from "@/app/actions/whatsapp";
import { Empty, Flash, fmtNum, fmtRelative, Kpi } from "@/components/ui";
import { SubmitButton } from "@/components/buttons";
import { formatPhone, STATUS_LABEL } from "@/lib/whatsapp/shared";

export const metadata = { title: "WhatsApp" };

export default async function WhatsAppHome({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const acct = await db.waAccount.findFirst();

  if (!acct) {
    return (
      <>
        <div className="page-head">
          <div className="title">
            <span className="eyebrow">New in Yood</span>
            <h1>WhatsApp</h1>
            <p className="muted">Bulk messages, a weekly series, auto-reply bots and a shared inbox, from your own WhatsApp Business number. It sits next to email, so a lead can get an email, reply, book a call and get the reminder on WhatsApp.</p>
          </div>
        </div>
        <Flash sp={sp} />
        <div className="grid-2">
          <section className="card">
            <div className="card-head"><h2>Try it now with a practice number</h2></div>
            <div className="card-body stack">
              <p className="muted">Works in one click. Messages stay inside Yood, so you can build templates, send to sample contacts, chat with your bots and watch the delivery ticks, without Meta or any cost.</p>
              <form action={connectPractice} className="stack">
                <div className="field">
                  <label htmlFor="name">Business name shown in chats</label>
                  <input className="input" id="name" name="name" defaultValue="Yood" />
                </div>
                <div><SubmitButton className="btn btn-go">Start with a practice number</SubmitButton></div>
              </form>
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h2>Connect your WhatsApp Business number</h2></div>
            <div className="card-body stack">
              <p className="muted">Uses Meta's official WhatsApp Cloud API, so your number stays safe from bans. About 10 minutes, once: create a free Meta app, paste a token, choose your number.</p>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18 }}>
                <li>The number can't be in use on the WhatsApp phone app at the same time.</li>
                <li>Meta bills a small fee per marketing message to your own Meta account (roughly 2.5¢ in the US).</li>
                <li>Only message people who opted in. Everyone can reply STOP.</li>
              </ul>
              <div><Link className="btn btn-primary" href="/whatsapp/connect">Connect my number</Link></div>
            </div>
          </section>
        </div>
      </>
    );
  }

  const since = new Date(Date.now() - 30 * 86_400_000);
  const [contacts, optedIn, out30, read30, in30, bots, series, members, recent, waiting, upcomingReminders] = await Promise.all([
    db.waContact.count(),
    db.waContact.count({ where: { optedIn: true } }),
    db.waMessage.count({ where: { direction: "out", createdAt: { gte: since } } }),
    db.waMessage.count({ where: { direction: "out", status: "read", createdAt: { gte: since } } }),
    db.waMessage.count({ where: { direction: "in", createdAt: { gte: since } } }),
    db.waFlow.count({ where: { isActive: true } }),
    db.waSeries.count({ where: { isActive: true } }),
    db.waSeriesMember.count({ where: { finishedAt: null, series: { isActive: true } } }),
    db.waBroadcast.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
    db.waContact.findMany({ where: { tags: { has: "needs-human" } }, orderBy: { lastMessageAt: "desc" }, take: 6 }),
    db.meeting.count({ where: { status: "BOOKED", phone: { not: null }, reminderSentAt: null, startsAt: { gt: new Date() } } }),
  ]);
  const readRate = out30 ? `${Math.round((read30 / out30) * 100)}%` : "–";

  return (
    <>
      <div className="page-head">
        <div className="title">
          <h1>WhatsApp</h1>
          <p className="muted">{acct.verifiedName} · {acct.displayPhone ? formatPhone(acct.displayPhone) : ""}{acct.sandbox ? " (practice)" : ""}</p>
        </div>
        <div className="actions">
          <Link className="btn" href="/whatsapp/contacts">Add contacts</Link>
          <Link className="btn btn-primary" href="/whatsapp/broadcasts/new">New bulk message</Link>
        </div>
      </div>
      <Flash sp={sp} />
      <div className="kpis">
        <Kpi label="Contacts" value={fmtNum(contacts)} sub={`${fmtNum(optedIn)} opted in`} />
        <Kpi label="Sent · 30 days" value={fmtNum(out30)} highlight />
        <Kpi label="Read rate" value={readRate} sub="blue ticks" />
        <Kpi label="Replies · 30 days" value={fmtNum(in30)} />
        <Kpi label="Weekly series" value={fmtNum(members)} sub={`${series} active series`} />
        <Kpi label="Bots on" value={fmtNum(bots)} />
      </div>

      <div className="grid-3-1">
        <section className="card">
          <div className="card-head"><h2>Recent bulk messages</h2><Link className="btn btn-sm" href="/whatsapp/broadcasts">All</Link></div>
          {recent.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Status</th><th className="num">Sent</th><th className="num">Read</th><th className="num">Replies</th></tr></thead>
                <tbody>
                  {recent.map((b) => (
                    <tr key={b.id}>
                      <td><Link href={`/whatsapp/broadcasts/${b.id}`}>{b.name}</Link><div className="small faint">{fmtRelative(b.createdAt)}</div></td>
                      <td>{STATUS_LABEL[b.status]}</td>
                      <td className="num">{fmtNum(b.sent)} / {fmtNum(b.total)}</td>
                      <td className="num">{b.sent ? `${Math.round((b.read / b.sent) * 100)}%` : "–"}</td>
                      <td className="num">{fmtNum(b.replied)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No bulk messages yet" actions={<><Link className="btn btn-primary" href="/whatsapp/broadcasts/new">New bulk message</Link></>}>Send an approved template to everyone, or to one tag like “community”.</Empty>
          )}
        </section>
        <div className="stack">
          <section className="card">
            <div className="card-head"><h2>Waiting for a person</h2></div>
            <div className="card-body stack">
              {waiting.length ? waiting.map((c) => (
                <Link key={c.id} href={`/whatsapp/inbox?c=${c.id}`} className="row" style={{ justifyContent: "space-between" }}>
                  <span>{c.name || formatPhone(c.phone)}</span><span className="small faint">{fmtRelative(c.lastMessageAt)}</span>
                </Link>
              )) : <p className="muted small">Nobody. When a bot hands a chat to the team, it shows here.</p>}
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h2>Meeting reminders</h2></div>
            <div className="card-body stack">
              <p className="muted small">{upcomingReminders ? `${upcomingReminders} booked meeting${upcomingReminders === 1 ? "" : "s"} will get a WhatsApp reminder ${acct.reminderHours}h before.` : `People who leave their WhatsApp number on the booking page get a reminder ${acct.reminderHours}h before the call.`}</p>
              <Link className="small" href="/whatsapp/settings">Reminder settings</Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
