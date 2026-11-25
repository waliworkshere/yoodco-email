import { db } from "@/lib/db";
import { WaTabs } from "@/components/WaTabs";

export default async function WhatsAppLayout({ children }: { children: React.ReactNode }) {
  const [acct, unread] = await Promise.all([
    db.waAccount.findFirst({ select: { sandbox: true, displayPhone: true } }),
    db.waContact.aggregate({ _sum: { unread: true } }),
  ]);
  return (
    <>
      {acct ? <WaTabs unread={unread._sum.unread ?? 0} /> : null}
      {acct?.sandbox ? (
        <div className="wa-practice">
          <span><strong>Practice number.</strong> Everything works, but messages stay inside Yood. Nothing reaches real phones and nothing is charged.</span>
          <a className="btn btn-sm" href="/whatsapp/connect">Connect your real number</a>
        </div>
      ) : null}
      {children}
    </>
  );
}
