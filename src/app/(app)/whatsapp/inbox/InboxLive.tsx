"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { markChatRead } from "@/app/actions/whatsapp";

/** Keeps the inbox live (new messages every few seconds), marks the open chat read, scrolls to the newest message. */
export function InboxLive({ activeId, unread }: { activeId: string | null; unread: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 4000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    if (activeId && unread) markChatRead(activeId).then(() => router.refresh());
  }, [activeId, unread, router]);
  useEffect(() => {
    const el = document.getElementById("wa-msgs");
    if (el) el.scrollTop = el.scrollHeight;
  });
  return null;
}
