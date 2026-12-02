import { env } from "@/lib/env";

/** Yood's mark, plus the client's logo when this is a client workspace (CLIENT_NAME / CLIENT_LOGO). */
export function Brand({ size = "sm" }: { size?: "sm" | "lg" }) {
  const client = env.client;
  return (
    <span className={`brand-in ${size}`}>
      <img src="/logo.png" alt="Yood" />
      <span>Yood<small>Outreach</small></span>
      {client ? (
        <>
          <span className="brand-x" aria-hidden>×</span>
          {client.logo ? <span className="client-tile"><img src={client.logo} alt={client.name} /></span> : null}
          <span>{client.name}<small>Workspace</small></span>
        </>
      ) : null}
    </span>
  );
}
