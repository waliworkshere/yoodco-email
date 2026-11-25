import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { Empty, Flash, fmtDate, fmtNum } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/whatsapp/shared";

export const metadata = { title: "Bulk messages" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export default async function Broadcasts({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (!(await db.waAccount.count())) redirect("/whatsapp");
  const rows = await db.waBroadcast.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <div className="page-head">
        <div className="title"><h1>Bulk messages</h1><p className="muted">One approved template to many people, each personalised, each a private 1-to-1 chat (unlike a group, nobody sees anyone else's number).</p></div>
        <div className="actions"><Link className="btn btn-primary" href="/whatsapp/broadcasts/new">New bulk message</Link></div>
      </div>
      <Flash sp={sp} />
      <section className="card">
        {rows.length ? (
          <div className="table-wrap"><table>
            <thead><tr><th>Name</th><th>Template</th><th>Status</th><th>When</th><th className="num">Sent</th><th className="num">Delivered</th><th className="num">Read</th><th className="num">Replies</th><th className="num">Failed</th></tr></thead>
            <tbody>{rows.map((b) => (
              <tr key={b.id}>
                <td><Link href={`/whatsapp/broadcasts/${b.id}`}>{b.name}</Link>{b.audienceTags.length ? <div>{b.audienceTags.map((t) => <span key={t} className="tagchip">{t}</span>)}</div> : null}</td>
                <td className="mono small">{b.templateName}</td>
                <td>{STATUS_LABEL[b.status]}</td>
                <td className="small">{fmtDate(b.scheduledAt || b.createdAt)}</td>
                <td className="num">{fmtNum(b.sent)} / {fmtNum(b.total)}</td>
                <td className="num">{pct(b.delivered, b.sent)}</td>
                <td className="num">{pct(b.read, b.sent)}</td>
                <td className="num">{fmtNum(b.replied)}</td>
                <td className="num">{fmtNum(b.failed)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : (
          <Empty title="No bulk messages yet" actions={<><Link className="btn btn-primary" href="/whatsapp/broadcasts/new">New bulk message</Link></>}>Pick a template, choose who gets it, fill the blanks, send now or schedule.</Empty>
        )}
      </section>
    </>
  );
}
