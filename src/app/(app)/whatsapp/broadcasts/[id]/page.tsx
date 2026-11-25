import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { cancelBroadcast } from "@/app/actions/whatsapp";
import { ConfirmButton } from "@/components/buttons";
import { Flash, fmtDate, fmtNum, Kpi } from "@/components/ui";
import { formatPhone, STATUS_LABEL } from "@/lib/whatsapp/shared";
import { BroadcastLive } from "./BroadcastLive";

export const metadata = { title: "Bulk message" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const FILTERS = ["", "PENDING", "SENT", "DELIVERED", "READ", "FAILED"] as const;

export default async function BroadcastPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const b = await db.waBroadcast.findUnique({ where: { id } });
  if (!b) notFound();
  const f = FILTERS.includes(sp.f as any) ? sp.f : "";
  const rows = await db.waBroadcastRecipient.findMany({
    where: { broadcastId: id, ...(f ? { status: f as any } : {}), ...(sp.f === "REPLIED" ? { repliedAt: { not: null } } : {}) },
    orderBy: { updatedAt: "desc" }, take: 500, include: { waContact: { select: { id: true } } },
  });
  const done = b.sent + b.failed;
  return (
    <>
      <div className="page-head">
        <div className="title">
          <h1>{b.name}</h1>
          <p className="muted"><span className="mono">{b.templateName}</span> · {STATUS_LABEL[b.status]} · {b.status === "SCHEDULED" ? `goes out ${fmtDate(b.scheduledAt)}` : `created ${fmtDate(b.createdAt)}`}{b.audienceTags.length ? ` · tags: ${b.audienceTags.join(", ")}` : " · everyone"}</p>
        </div>
        <div className="actions">
          <a className="btn" href={`/whatsapp/broadcasts/${id}/export`}>Export (.csv)</a>
          {["SCHEDULED", "SENDING"].includes(b.status) ? <form action={cancelBroadcast}><input type="hidden" name="id" value={id} /><ConfirmButton confirm="Stop this bulk message?">{b.status === "SCHEDULED" ? "Cancel" : "Stop"}</ConfirmButton></form> : null}
        </div>
      </div>
      <Flash sp={sp} />
      <BroadcastLive id={id} status={b.status} />
      {b.status === "SENDING" ? (
        <section className="card"><div className="card-body stack">
          <div className="row" style={{ justifyContent: "space-between" }}><b>Sending…</b><span className="num">{fmtNum(done)} / {fmtNum(b.total)}</span></div>
          <div className="bar-meter"><div style={{ width: `${b.total ? (done / b.total) * 100 : 0}%` }} /></div>
          <p className="small faint">You can leave this page; sending continues in the background.</p>
        </div></section>
      ) : null}
      <div className="kpis">
        <Kpi label="Recipients" value={fmtNum(b.total)} />
        <Kpi label="Sent" value={fmtNum(b.sent)} sub={pct(b.sent, b.total)} />
        <Kpi label="Delivered" value={fmtNum(b.delivered)} sub={pct(b.delivered, b.sent)} />
        <Kpi label="Read" value={fmtNum(b.read)} sub={pct(b.read, b.sent)} highlight />
        <Kpi label="Replied" value={fmtNum(b.replied)} sub={pct(b.replied, b.sent)} />
        <Kpi label="Failed" value={fmtNum(b.failed)} />
      </div>
      <section className="card">
        <div className="filters">
          {[...FILTERS, "REPLIED"].map((x) => <a key={x} className="chip" href={`/whatsapp/broadcasts/${id}${x ? `?f=${x}` : ""}`} aria-current={(sp.f || "") === x ? "true" : undefined}>{x ? (x === "REPLIED" ? "Replied" : STATUS_LABEL[x]) : "All"}</a>)}
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Number</th><th>Status</th><th>Replied</th><th>Note</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td>{r.waContact ? <a href={`/whatsapp/inbox?c=${r.waContact.id}`}>{r.name || "—"}</a> : r.name || "—"}</td>
              <td className="num">{formatPhone(r.phone)}</td>
              <td>{STATUS_LABEL[r.status]}</td>
              <td className="small">{r.repliedAt ? fmtDate(r.repliedAt) : ""}</td>
              <td className="small" style={{ color: "var(--bad)" }}>{r.error}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
