import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/auth";
import { ConnectWizard } from "./ConnectWizard";

export const metadata = { title: "Connect WhatsApp" };

export default async function ConnectPage() {
  await requireAdmin();
  return (
    <>
      <div className="page-head">
        <div className="title">
          <h1>Connect your WhatsApp number</h1>
          <p className="muted">Four steps, about 10 minutes, once. You'll need a Facebook login and a phone number that isn't on the WhatsApp app.</p>
        </div>
      </div>
      <ConnectWizard callbackUrl={`${env.appUrl}/api/whatsapp/webhook`} verifyToken={env.whatsappVerifyToken} />
    </>
  );
}
