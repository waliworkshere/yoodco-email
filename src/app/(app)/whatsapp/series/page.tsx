import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSeries } from "@/app/actions/whatsapp";
import { SubmitButton } from "@/components/buttons";
import { Empty, Flash, fmtNum } from "@/components/ui";

export const metadata = { title: "Weekly series" };

export default async function SeriesList({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (!(await db.waAccount.count())) redirect("/whatsapp");
  const list = await db.waSeries.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { members: true } } } });
  const active = await db.waSeriesMember.groupBy({ by: ["seriesId"], where: { finishedAt: null }, _count: true });
  return (
    <>
      <div className="page-head">
        <div className="title"><h1>Weekly series</h1><p className="muted">A message that goes out on a rhythm, by itself: chapter 1 the week someone joins, chapter 2 the next week, and so on. People join by getting the series tag, from an import, by hand, or when a bot tags them after they text “JOIN”.</p></div>
      </div>
      <Flash sp={sp} />
      {list.length ? (
        <section className="card"><div className="table-wrap"><table>
          <thead><tr><th>Series</th><th>Join tag</th><th>Rhythm</th><th className="num">Messages</th><th className="num">Receiving</th><th className="num">Joined</th><th>Status</th></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.id}>
              <td><Link href={`/whatsapp/series/${s.id}`}>{s.name}</Link></td>
              <td><span className="tagchip">{s.tag}</span></td>
              <td className="small">Every {s.intervalDays === 7 ? "week" : `${s.intervalDays} days`} at {s.sendHour}:00</td>
              <td className="num">{(s.steps as unknown[]).length}</td>
              <td className="num">{fmtNum(active.find((a) => a.seriesId === s.id)?._count ?? 0)}</td>
              <td className="num">{fmtNum(s._count.members)}</td>
              <td>{s.isActive ? "Running" : "Paused"}</td>
            </tr>
          ))}</tbody>
        </table></div></section>
      ) : (
        <section className="card"><Empty title="No series yet">Turn your book into a weekly WhatsApp habit for your community.</Empty></section>
      )}
      <section className="card">
        <div className="card-head"><h2>New series</h2></div>
        <form action={createSeries} className="card-body row" style={{ alignItems: "flex-end" }}>
          <div className="field"><label htmlFor="n">Name</label><input className="input" id="n" name="name" defaultValue="Weekly chapter: 52 Principles" style={{ width: 300 }} /></div>
          <div className="field"><label htmlFor="t">Join tag</label><input className="input" id="t" name="tag" defaultValue="weekly-chapter" style={{ width: 200 }} /></div>
          <SubmitButton>Create</SubmitButton>
        </form>
      </section>
    </>
  );
}
