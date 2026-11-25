import { redirect } from "next/navigation";
import { getAccount } from "@/lib/whatsapp/client";
import { TemplateBuilder } from "./TemplateBuilder";

export const metadata = { title: "New template" };
export default async function NewTemplate() {
  const acct = await getAccount();
  if (!acct) redirect("/whatsapp");
  return (
    <>
      <div className="page-head"><div className="title"><h1>New message template</h1><p className="muted">Write it once, send it to everyone. {"{{1}}"}, {"{{2}}"} are filled in per person (e.g. their first name).</p></div></div>
      <TemplateBuilder businessName={acct.verifiedName || "Yood"} />
    </>
  );
}
