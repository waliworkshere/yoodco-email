import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { resolveHandoff, sendChatReply, simulateIncoming } from "@/app/actions/whatsapp";
import { SubmitButton } from "@/components/buttons";
import { Empty, Flash } from "@/components/ui";
import { formatPhone } from "@/lib/whatsapp/shared";
import { windowOpen } from "@/lib/whatsapp/store";
import { InboxLive } from "./InboxLive";

export const metadata = { title: "WhatsApp inbox" };
const SRC: Record<string, string> = { bot: "Bot", broadcast: "Bulk message", series: "Weekly series", reminder: "Meeting reminder", inbox: "" };
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: env.displayTimezone, hour: "numeric", minute: "2-digit" });
/** WhatsApp formatting: *bold*, _italic_, ~strike~ (text escaped first). */
const waHtml = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|\s)_([^_\n]+)_/g, "$1<i>$2</i>").replace(/~([^~\n]+)~/g, "<s>$1</s>");
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: env.displayTimezone, month: "short", day: "numeric" });

export default async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const acct = await db.waAccount.findFirst({ select: { sandbox: true } });
  if (!acct) redirect("/whatsapp");
  const q = (sp.q || "").trim();
  const chats = await db.waContact.findMany({
    where: { lastMessageAt: { not: null }, ...(sp.view === "human" ? { tags: { has: "needs-human" } } : {}), ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || "~" } }] } : {}) },
    orderBy: { lastMessageAt: "desc" }, take: 200,
  });
  const active = sp.c ? await db.waContact.findUnique({ where: { id: sp.c } }) : null;
  const msgs = active ? await db.waMessage.findMany({ where: { waContactId: active.id }, orderBy: { createdAt: "asc" }, take: 400 }) : [];
  const open = active ? windowOpen(active.lastInboundAt) : false;
  const lastBot = [...msgs].reverse().find((m) => m.direction === "out");
  const quick = lastBot?.type === "interactive" ? (lastBot.body || "").split("\n").filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, "")) : [];
  const now = Date.now();

  return (
    <>
      <div className="page-head">
        <div className="title"><h1>Inbox</h1><p className="muted">Every WhatsApp chat in one place, shared by the team. Labels show what the bot, the weekly series or a bulk message sent.</p></div>
      </div>
      <Flash sp={sp} />
      <InboxLive activeId={active?.id || null} unread={active?.unread || 0} />
      {acct.sandbox ? (
        <form action={simulateIncoming} className="wa-sim card">
          <span className="small">Practice: message your number as a new person</span>
          <input className="input" name="name" placeholder="Name" defaultValue="Sarah Cohen" style={{ width: 150 }} />
          <input className="input" name="phone" placeholder="+1 312 555 0199" defaultValue="+1 312 555 0199" style={{ width: 170 }} />
          <input className="input" name="text" placeholder="hi" defaultValue="hi" style={{ width: 160 }} />
          <SubmitButton className="btn btn-sm btn-go">Send as them</SubmitButton>
          <span className="small faint">Try “hi”, “join” or “call” to trigger the example bots.</span>
        </form>
      ) : null}
      <section className="card wa-chat">
        <div className="wa-list">
          <form className="filters" action="/whatsapp/inbox" style={{ padding: 10 }}>
            <input className="input" name="q" defaultValue={q} placeholder="Search" style={{ width: "100%" }} />
            <Link className="chip" href="/whatsapp/inbox" aria-current={sp.view !== "human" ? "true" : undefined}>All</Link>
            <Link className="chip" href="/whatsapp/inbox?view=human" aria-current={sp.view === "human" ? "true" : undefined}>Needs a person</Link>
          </form>
          {chats.length ? chats.map((c) => (
            <Link key={c.id} href={`/whatsapp/inbox?c=${c.id}${sp.view ? `&view=${sp.view}` : ""}`} aria-current={active?.id === c.id ? "true" : undefined}>
              <span className="wa-av">{(c.name || "#")[0].toUpperCase()}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="t"><span>{c.name || formatPhone(c.phone)}</span><span className="small faint" style={{ fontWeight: 400 }}>{c.lastMessageAt ? (now - c.lastMessageAt.getTime() < 86_400_000 ? time(c.lastMessageAt) : day(c.lastMessageAt)) : ""}</span></span>
                <span className="p"><span>{c.tags.includes("needs-human") ? "🙋 " : ""}{c.lastMessagePreview}</span>{c.unread ? <span className="wa-unread">{c.unread}</span> : null}</span>
              </span>
            </Link>
          )) : <Empty title="No chats yet">When people message your number or reply to a bulk message, chats appear here.</Empty>}
        </div>
        {active ? (
          <div className="wa-thread">
            <div className="head">
              <span className="wa-av">{(active.name || "#")[0].toUpperCase()}</span>
              <div style={{ flex: 1 }}>
                <b>{active.name || "Unknown"}</b>
                <div className="small muted">{formatPhone(active.phone)} {active.tags.map((t) => <span key={t} className="tagchip">{t}</span>)}{active.optedIn ? "" : <span className="tagchip" style={{ color: "var(--bad)" }}>unsubscribed</span>}</div>
              </div>
              {active.tags.includes("needs-human") ? <form action={resolveHandoff}><input type="hidden" name="contactId" value={active.id} /><SubmitButton className="btn btn-sm">Mark handled</SubmitButton></form> : null}
            </div>
            <div className="wa-msgs" id="wa-msgs">
              {msgs.map((m) => (
                <div key={m.id} className={`wa-msg ${m.direction}`}>
                  {m.direction === "out" && SRC[m.source || ""] ? <div className="src">{SRC[m.source || ""]}</div> : null}
                  <div dangerouslySetInnerHTML={{ __html: waHtml(m.body || "") }} />
                  <div className="tm">{day(m.createdAt)} {time(m.createdAt)} {m.direction === "out" ? <span className={m.status === "read" ? "tick-read" : ""}>{m.status === "failed" ? "⚠ failed" : m.status === "sent" ? "✓" : "✓✓"}</span> : null}</div>
                </div>
              ))}
            </div>
            {open ? (
              <form action={sendChatReply} className="wa-compose">
                <input type="hidden" name="contactId" value={active.id} />
                <input className="input" name="text" placeholder="Type a reply…" autoComplete="off" autoFocus />
                <SubmitButton className="btn btn-go">Send</SubmitButton>
              </form>
            ) : (
              <div className="wa-closed">It's been over 24 hours since {active.name?.split(" ")[0] || "they"} last wrote, so WhatsApp only allows approved templates now. <Link href="/whatsapp/broadcasts/new">Send a template</Link>.</div>
            )}
            {acct.sandbox ? (
              <form action={simulateIncoming} className="wa-sim">
                <input type="hidden" name="contactId" value={active.id} />
                <span className="small">Reply as {active.name?.split(" ")[0] || "them"}:</span>
                {quick.map((o) => <button key={o} name="quick" value={o} className="btn btn-sm">{o}</button>)}
                <input className="input" name="text" placeholder="Type their message" style={{ flex: 1, minWidth: 160, width: "auto" }} />
                <SubmitButton className="btn btn-sm">Send as them</SubmitButton>
              </form>
            ) : null}
          </div>
        ) : (
          <div className="wa-thread" style={{ display: "grid", placeItems: "center" }}><p className="muted">Choose a chat</p></div>
        )}
      </section>
    </>
  );
}
