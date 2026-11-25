"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { connectNumber, lookupNumbers } from "@/app/actions/whatsapp";

type Phone = { id: string; display_phone_number: string; verified_name: string };
type Waba = { id: string; name: string; phones: Phone[] };

function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <input className="input mono" readOnly value={value} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn" onClick={() => { navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}>{done ? "Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

function Step({ n, title, open, done, onOpen, children }: { n: number; title: string; open: boolean; done: boolean; onOpen: () => void; children: ReactNode }) {
  return (
    <section className="card">
      <button type="button" onClick={onOpen} className="card-head" style={{ width: "100%", background: "none", border: 0, cursor: "pointer", textAlign: "left", font: "inherit", borderBottom: open ? undefined : 0 }}>
        <h2>{done ? "✓ " : `${n}. `}{title}</h2>
      </button>
      {open ? <div className="card-body stack">{children}</div> : null}
    </section>
  );
}

export function ConnectWizard({ callbackUrl, verifyToken }: { callbackUrl: string; verifyToken: string }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [token, setToken] = useState("");
  const [wabas, setWabas] = useState<Waba[] | null>(null);
  const [picked, setPicked] = useState({ wabaId: "", phoneNumberId: "" });
  const [manual, setManual] = useState(false);
  const [pin, setPin] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ phone: string; name: string; temporary: boolean } | null>(null);

  const find = async () => {
    setBusy(true); setErr(null);
    const r = await lookupNumbers(token);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setWabas(r.wabas);
    const first = r.wabas.find((w) => w.phones.length);
    if (first) { setPicked({ wabaId: first.id, phoneNumberId: first.phones[0].id }); setManual(false); } else setManual(true);
    setStep(3);
  };
  const connect = async () => {
    setBusy(true); setErr(null);
    const r = await connectNumber({ token, ...picked, appSecret: secret, pin });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setDone(r);
    router.refresh();
  };

  if (done) {
    return (
      <section className="card"><div className="card-body stack" style={{ alignItems: "center", textAlign: "center", padding: 40 }}>
        <h2>Your WhatsApp is connected</h2>
        <p className="muted">{done.phone} · {done.name}</p>
        {done.temporary ? <p className="small" style={{ color: "var(--warn)" }}>You used a temporary token. It stops working within 24 hours. Reconnect with a permanent token before going live.</p> : null}
        <div className="actions"><a className="btn" href="/whatsapp/contacts">Add contacts</a><a className="btn btn-primary" href="/whatsapp/templates/new">Create a template</a></div>
      </div></section>
    );
  }

  const phones = (wabas || []).flatMap((w) => w.phones.map((p) => ({ ...p, waba: w })));
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <Step n={1} title="Create a free Meta app" open={step === 1} done={step > 1} onOpen={() => setStep(1)}>
        <ol className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
          <li>Open <a href="https://developers.facebook.com/apps/creation/" target="_blank" rel="noreferrer">Meta for Developers</a> and log in with Facebook.</li>
          <li>Click <b>Create app</b>, choose <b>Connect with customers through WhatsApp</b>, then Next.</li>
          <li>Name it (e.g. your business name), pick or create your business portfolio, then <b>Create app</b>.</li>
          <li>Open <b>WhatsApp → API Setup</b>. Meta gives you a free test number right away.</li>
          <li>To use your own number, click <b>Add phone number</b> on the same page and confirm it by SMS.</li>
        </ol>
        <div><button className="btn btn-primary" onClick={() => setStep(2)}>I've done this</button></div>
      </Step>

      <Step n={2} title="Paste your access token" open={step === 2} done={step > 2} onOpen={() => setStep(2)}>
        <p className="muted small"><b>Permanent (recommended):</b> Business Settings → System users → Add (role Admin) → Assign assets: your app and WhatsApp account with full control → Generate new token, expiry <b>Never</b>, tick <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code>.<br /><b>Quick test:</b> WhatsApp → API Setup → Generate access token (works 24 hours).</p>
        <textarea className="textarea mono" style={{ minHeight: 90 }} value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="EAAG…" />
        {err && step === 2 ? <p className="small" style={{ color: "var(--bad)" }}>{err}</p> : null}
        <div><button className="btn btn-primary" disabled={busy || token.length < 20} onClick={find}>{busy ? "Looking…" : "Find my number"}</button></div>
      </Step>

      <Step n={3} title="Choose your number" open={step === 3} done={step > 3} onOpen={() => wabas && setStep(3)}>
        {!manual && phones.length ? (
          <div className="stack">
            {phones.map((p) => (
              <button key={p.id} type="button" className="pick" aria-pressed={picked.phoneNumberId === p.id} onClick={() => setPicked({ wabaId: p.waba.id, phoneNumberId: p.id })}>
                <b>{p.display_phone_number}</b><span className="small muted">{p.verified_name} · {p.waba.name}</span>
              </button>
            ))}
            <button type="button" className="btn-link small" onClick={() => setManual(true)}>My number isn't listed</button>
          </div>
        ) : (
          <div className="fields">
            <div className="field"><label>Phone number ID</label><input className="input mono" value={picked.phoneNumberId} onChange={(e) => setPicked({ ...picked, phoneNumberId: e.target.value.trim() })} /></div>
            <div className="field"><label>WhatsApp Business Account ID</label><input className="input mono" value={picked.wabaId} onChange={(e) => setPicked({ ...picked, wabaId: e.target.value.trim() })} /></div>
            <p className="hint span-2">Both are on WhatsApp → API Setup in your Meta app.</p>
          </div>
        )}
        <div className="field" style={{ maxWidth: 260 }}>
          <label>6-digit PIN (only if Meta shows your number as “Pending”)</label>
          <input className="input mono" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="Optional" />
        </div>
        <div><button className="btn btn-primary" disabled={!picked.phoneNumberId || !picked.wabaId} onClick={() => setStep(4)}>Continue</button></div>
      </Step>

      <Step n={4} title="Receive replies and delivery ticks" open={step === 4} done={false} onOpen={() => picked.phoneNumberId && setStep(4)}>
        <ol className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
          <li>In your Meta app open <b>WhatsApp → Configuration</b>.</li>
          <li>Under Webhook click <b>Edit</b>, paste the two values below, then <b>Verify and save</b>.</li>
          <li>Under Webhook fields click <b>Manage</b> and subscribe to <b>messages</b>.</li>
        </ol>
        <Copy label="Callback URL" value={callbackUrl} />
        <Copy label="Verify token" value={verifyToken} />
        <div className="field">
          <label>App secret (recommended)</label>
          <input className="input mono" value={secret} onChange={(e) => setSecret(e.target.value.trim())} placeholder="App settings → Basic → App secret" />
          <p className="hint">Lets Yood reject anything not really sent by Meta. Stored encrypted.</p>
        </div>
        {err && step === 4 ? <p className="small" style={{ color: "var(--bad)" }}>{err}</p> : null}
        <div><button className="btn btn-go btn-lg" disabled={busy} onClick={connect}>{busy ? "Connecting…" : "Connect my number"}</button></div>
      </Step>
    </div>
  );
}
