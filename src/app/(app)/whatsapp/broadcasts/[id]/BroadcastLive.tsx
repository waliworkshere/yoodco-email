"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { kickBroadcast } from "@/app/actions/whatsapp";

/** Refreshes the numbers while sending, and nudges big lists along while the page is open. */
export function BroadcastLive({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!["SENDING", "SCHEDULED"].includes(status)) return;
    const t = setInterval(() => router.refresh(), 3000);
    const k = setInterval(() => kickBroadcast(id), 45_000);
    return () => { clearInterval(t); clearInterval(k); };
  }, [id, status, router]);
  return null;
}
