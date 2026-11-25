import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { addSampleContacts, addWaContact, bulkContacts, importWaContacts, toggleOptIn } from "@/app/actions/whatsapp";
import { SubmitButton } from "@/components/buttons";
import { Empty, Flash, fmtNum, fmtRelative } from "@/components/ui";
import { formatPhone } from "@/lib/whatsapp/shared";

export const metadata = { title: "WhatsApp contacts" };

export default async function WaContacts({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const acct = await db.waAccount.findFirst({ select: { sandbox: true } });
  if (!acct) redirect("/whatsapp");
  const q = (sp.q || "").trim();
  const tag = sp.tag || "";
  const where: Prisma.WaContactWhereInput = {
    ...(tag ? { tags: { has: tag } } : {}),
    ...(sp.out === "1" ? { optedIn: false } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || "~" } }] } : {}),
  };
  const [rows, total, all, tagRows] = await Promise.all([
    db.waContact.findMany({ where, orderBy: { createdAt: "desc" }, take: 500 }),
    db.waContact.count({ where }),
    db.waContact.count(),
    db.$queryRaw<{ tag: string; n: bigint }[]>`SELECT unnest(tags) AS tag, count(*) AS n FROM "WaContact" GROUP BY 1 ORDER BY 2 DESC LIMIT 30`,
  ]);
  const back = `/whatsapp/contacts?${new URLSearchParams({ ...(q ? { q } : {}), ...(tag ? { tag } : {}) })}`;

  return (
    <>
      <div className="page-head">
        <div className="title">
          <h1>WhatsApp contacts</h1>
          <p className="muted">Everyone you can message. Tags like “community” or “founders” let you send to a group; the tag “weekly-chapter” joins the weekly series.</p>
        </div>
      </div>
      <Flash sp={sp} />
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2>Import a list</h2><p>CSV or Excel with a phone column</p></div>
          <form action={importWaContacts} className="card-body stack">
            <input type="file" name="file" accept=".csv,.xlsx,.xls" required />
            <div className="field"><label htmlFor="it">Tag everyone in this file (optional)</label><input className="input" id="it" name="tags" placeholder="community, chicago" /></div>
            <p className="hint">Columns named name, first name, last name and tags are recognised. Any other column (city, company…) becomes a blank you can use in messages. Numbers without a country code are treated as US.</p>
            <div><SubmitButton>Import</SubmitButton></div>
          </form>
        </section>
        <section className="card">
          <div className="card-head"><h2>Add one person</h2></div>
          <form action={addWaContact} className="card-body stack">
            <div className="fields">
              <div className="field"><label htmlFor="n">Name</label><input className="input" id="n" name="name" /></div>
              <div className="field"><label htmlFor="p">WhatsApp number</label><input className="input" id="p" name="phone" placeholder="+1 312 555 0100" required /></div>
              <div className="field span-2"><label htmlFor="t">Tags</label><input className="input" id="t" name="tags" placeholder="vip, weekly-chapter" /></div>
            </div>
            <div className="actions">
              <SubmitButton>Add contact</SubmitButton>
              {acct.sandbox && all < 20 ? <button formAction={addSampleContacts} formNoValidate className="btn">Add 25 sample contacts</button> : null}
            </div>
          </form>
        </section>
      </div>

      <section className="card">
        <form className="filters" action="/whatsapp/contacts">
          <input className="input" name="q" defaultValue={q} placeholder="Search name or number" />
          {tag ? <input type="hidden" name="tag" value={tag} /> : null}
          <Link className="chip" href="/whatsapp/contacts" aria-current={!tag && sp.out !== "1" ? "true" : undefined}>All <span className="n">{fmtNum(all)}</span></Link>
          {tagRows.map((t) => (
            <Link key={t.tag} className="chip" href={`/whatsapp/contacts?tag=${encodeURIComponent(t.tag)}`} aria-current={tag === t.tag ? "true" : undefined}>{t.tag} <span className="n">{Number(t.n)}</span></Link>
          ))}
          <Link className="chip" href="/whatsapp/contacts?out=1" aria-current={sp.out === "1" ? "true" : undefined}>Unsubscribed</Link>
        </form>
        {rows.length ? (
          <form action={bulkContacts}>
            <input type="hidden" name="back" value={back} />
            <div className="filters">
              <span className="small muted">{fmtNum(total)} shown. With selected:</span>
              <input className="input" name="tag" placeholder="tag" style={{ width: 160 }} />
              <button className="btn btn-sm" name="op" value="tag">Add tag</button>
              <button className="btn btn-sm" name="op" value="untag">Remove tag</button>
              <button className="btn btn-sm btn-danger" name="op" value="delete">Delete</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th style={{ width: 30 }}></th><th>Name</th><th>Number</th><th>Tags</th><th>Subscribed</th><th>Last message</th></tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td><input type="checkbox" name="id" value={c.id} aria-label={`Select ${c.name || c.phone}`} /></td>
                      <td>{c.lastMessageAt ? <Link href={`/whatsapp/inbox?c=${c.id}`}>{c.name || "—"}</Link> : c.name || "—"}</td>
                      <td className="num">{formatPhone(c.phone)}</td>
                      <td>{c.tags.map((t) => <span key={t} className="tagchip">{t}</span>)}</td>
                      <td><button formAction={toggleOptIn.bind(null, c.id)} className="btn-link small">{c.optedIn ? "Yes" : "No (STOP)"}</button></td>
                      <td className="small muted">{c.lastMessageAt ? fmtRelative(c.lastMessageAt) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </form>
        ) : (
          <Empty title={all ? "No contacts match" : "No contacts yet"}>Import your list or add people one by one.</Empty>
        )}
      </section>
    </>
  );
}
