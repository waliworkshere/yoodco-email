"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/whatsapp", "Overview"],
  ["/whatsapp/inbox", "Inbox"],
  ["/whatsapp/broadcasts", "Bulk messages"],
  ["/whatsapp/series", "Weekly series"],
  ["/whatsapp/bots", "Auto-reply bots"],
  ["/whatsapp/templates", "Templates"],
  ["/whatsapp/contacts", "Contacts"],
  ["/whatsapp/settings", "Settings"],
] as const;

export function WaTabs({ unread }: { unread: number }) {
  const p = usePathname() ?? "";
  return (
    <nav className="subtabs" aria-label="WhatsApp sections" data-tour="wa-tabs">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={(href === "/whatsapp" ? p === href : p.startsWith(href)) ? "page" : undefined}>
          {label}
          {href === "/whatsapp/inbox" && unread ? <span className="count">{unread}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
