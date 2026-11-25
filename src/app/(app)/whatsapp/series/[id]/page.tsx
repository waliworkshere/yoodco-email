import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getAccount, listTemplates } from "@/lib/whatsapp/client";
import { deleteSeries, fastForwardSeries, saveSeries } from "@/app/actions/whatsapp";
import { ConfirmButton, SubmitButton } from "@/components/buttons";
import { Flash, fmtDate, fmtNum, Kpi } from "@/components/ui";
import { formatPhone } from "@/lib/whatsapp/shared";
import type { SeriesStep } from "@/lib/whatsapp/series";
import { StepsEditor } from "./StepsEditor";

export const metadata = { title: "Weekly series" };

export default async function SeriesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const s = await db.waSeries.findUnique({ where: { id } });
  if (!s) notFound();
  const acct = await getAccount();
  const templates = acct ? (await listTemplates(acct).catch(() => [])).filter((t) => t.status === "APPROVED") : [];
  const members = await db.waSeriesMember.findMany({ where: { seriesId: id }, include: { waContact: true }, orderBy: { joinedAt: "desc" }, take: 300 });
  const steps = (s.steps as unknown as SeriesStep[]) || [];
  const receiving = members.filter((m) => !m.finishedAt).length;
  const sentTotal = members.reduce((a, m) => a + m.nextStep, 0);
  const tagged = await db.waContact.count({ where: { tags: { has: s.tag }, optedIn: true } });
  return (
    <>
      <div className="page-head">
        <div className="title"><h1>{s.name}</h1><p className="muted">{s.isActive ? "Running" : "Paused"} · every {s.intervalDays === 7 ? "week" : `${s.intervalDays} days`} at {s.sendHour}:00 {env.displayTimezone.replace(/_/g, " ")} · join tag <span className="tagchip">{s.tag}</span></p></div>
        <div className="actions">
          {acct?.sandbox && s.isActive ? <form action={fastForwardSeries}><input type="hidden" name="id" value={id} /><SubmitButton className="btn">Send next message now (practice)</SubmitButton></form> : null}
          <form action={deleteSeries}><input type="hidden" name="id" value={id} /><ConfirmButton confirm="Delete this series? Members stop getting it.">Delete</ConfirmButton></form>
        </div>
      </div>
      <Flash sp={sp} />
      <div className="kpis">
        <Kpi label="Receiving" value={fmtNum(receiving)} highlight />
        <Kpi label="Finished" value={fmtNum(members.length - receiving)} />
        <Kpi label="Messages sent" value={fmtNum(sentTotal)} />
        <Kpi label={`Tagged “${s.tag}”`} value={fmtNum(tagged)} sub="opted in" />
      </div>
      <form action={saveSeries} className="stack">
        <input type="hidden" name="id" value={id} />
        <section className="card">
          <div className="card-head"><h2>Settings</h2></div>
          <div className="card-body fields-3 fields">
            <div className="field"><label>Name</label><input className="input" name="name" defaultValue={s.name} /></div>
            <div className="field"><label>Join tag</label><input className="input" name="tag" defaultValue={s.tag} /><p className="hint">Anyone with this tag gets the series.</p></div>
            <div className="field"><label>Rhythm</label>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <span className="small">every</span><input className="input" name="intervalDays" type="number" min={1} max={60} defaultValue={s.intervalDays} style={{ width: 80 }} /><span className="small">days at</span>
                <select className="select" name="sendHour" defaultValue={s.sendHour} style={{ width: 100 }}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</select>
              </div>
            </div>
            <label className="row span-2"><input type="checkbox" name="isActive" defaultChecked={s.isActive} /> <b>Running</b> <span className="small muted">(when switched on, everyone already tagged joins)</span></label>
          </div>
        </section>
        <StepsEditor initial={steps} templates={templates} />
        <div><SubmitButton className="btn btn-go btn-lg">Save series</SubmitButton></div>
      </form>
      <section className="card">
        <div className="card-head"><h2>People</h2><p>Latest 300</p></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Number</th><th>Progress</th><th>Next message</th><th>Note</th></tr></thead>
          <tbody>{members.map((m) => (
            <tr key={m.id}>
              <td><a href={`/whatsapp/inbox?c=${m.waContactId}`}>{m.waContact.name || "—"}</a></td>
              <td className="num">{formatPhone(m.waContact.phone)}</td>
              <td className="num">{m.nextStep} of {steps.length}</td>
              <td className="small">{m.finishedAt ? (m.waContact.optedIn ? "Finished" : "Unsubscribed") : fmtDate(m.nextAt)}</td>
              <td className="small" style={{ color: "var(--bad)" }}>{m.lastError}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </>
  );
}
