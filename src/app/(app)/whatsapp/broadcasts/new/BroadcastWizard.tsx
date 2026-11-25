"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { audienceCount, createBroadcast, uploadWaMedia } from "@/app/actions/whatsapp";
import { bodyOf, countVars, headerOf, resolveVar, type Template, type VarSource } from "@/lib/whatsapp/shared";
import { WaPreview, templateToPreview } from "@/components/WaPreview";

type Props = {
  templates: Template[]; tags: { tag: string; n: number }[]; optedIn: number; attributes: string[];
  sample: { name: string | null; phone: string; attributes: Record<string, unknown> }; businessName: string; fromPhone: string; initialTemplate: string; sandbox: boolean;
};
const STEPS = ["Message", "Who gets it", "Personalise", "Send"];

export function BroadcastWizard(p: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [tpl, setTpl] = useState<Template | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [count, setCount] = useState(p.optedIn);
  const [vars, setVars] = useState<VarSource[]>([]);
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const pick = (t: Template) => {
    setTpl(t);
    const n = countVars(bodyOf(t));
    setVars(Array.from({ length: n }, (_, i) => (i === 0 ? { type: "firstName", fallback: "there" } : { type: "text", value: "" })));
    setMediaId(null); setMediaPreview(null);
    setName(`${t.name.replace(/_/g, " ")} · ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}`);
  };
  useEffect(() => {
    const t = p.templates.find((x) => x.name === p.initialTemplate);
    if (t) pick(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { audienceCount(tags).then(setCount); }, [tags]);

  const header = headerOf(tpl);
  const needsMedia = !!header && ["IMAGE", "VIDEO", "DOCUMENT"].includes(header.format || "");
  const ok = [!!tpl, count > 0, (!needsMedia || !!mediaId) && vars.every((v) => (v.type !== "text" || v.value?.trim()) && (v.type !== "attribute" || v.value)), true][step];
  const sampleVars = useMemo(() => vars.map((v) => resolveVar(v, p.sample)), [vars, p.sample]);

  const upload = async (f: File) => {
    setUploading(true); setErr(null);
    const fd = new FormData(); fd.append("file", f); fd.append("purpose", "message");
    const r = await uploadWaMedia(fd);
    setUploading(false);
    if (!r.ok) return setErr(r.error);
    setMediaId(r.id); setMediaPreview(f.type.startsWith("image") ? URL.createObjectURL(f) : null);
  };
  const send = async () => {
    if (!tpl) return;
    setBusy(true); setErr(null);
    const r = await createBroadcast({ name, template: tpl, variableMap: vars, headerMediaId: mediaId, audienceTags: tags, scheduledAt: when === "later" && at ? new Date(at).toISOString() : null });
    if (!r.ok) { setBusy(false); return setErr(r.error); }
    router.push(`/whatsapp/broadcasts/${r.id}`);
  };

  return (
    <div className="stack">
      <div className="wa-steps">{STEPS.map((s, i) => <span key={s} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : ""}>{i < step ? "✓" : `${i + 1}.`} {s}</span>)}</div>
      <div className="wa-split">
        <section className="card"><div className="card-body stack">
          {step === 0 ? (
            <>
              <h2>Which message?</h2>
              <p className="muted small">Only templates approved by Meta can be sent in bulk.</p>
              {p.templates.length ? p.templates.map((t) => (
                <button key={t.id} type="button" className="pick" aria-pressed={tpl?.id === t.id} onClick={() => pick(t)}>
                  <b className="mono">{t.name}</b><span className="small muted" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{bodyOf(t)}</span>
                </button>
              )) : <p className="muted">No approved templates yet. <a href="/whatsapp/templates/new">Create one</a>.</p>}
            </>
          ) : null}

          {step === 1 ? (
            <>
              <h2>Who gets it?</h2>
              <div className="picks">
                <button type="button" className="pick" aria-pressed={!tags.length} onClick={() => setTags([])}><b>Everyone</b><span className="small muted">{p.optedIn} opted-in contacts</span></button>
                <button type="button" className="pick" aria-pressed={!!tags.length} onClick={() => !tags.length && p.tags[0] && setTags([p.tags[0].tag])}><b>People with a tag</b><span className="small muted">e.g. community, founders</span></button>
              </div>
              {tags.length || !p.tags.length ? (
                <div className="row">
                  {p.tags.length ? p.tags.map((t) => (
                    <button key={t.tag} type="button" className="chip" aria-pressed={tags.includes(t.tag)} onClick={() => setTags(tags.includes(t.tag) ? tags.filter((x) => x !== t.tag) : [...tags, t.tag])}>{t.tag} <span className="n">{t.n}</span></button>
                  )) : <p className="muted small">No tags yet. Add them on the Contacts page.</p>}
                </div>
              ) : null}
              <div className="wa-practice"><span><strong style={{ fontSize: 20 }}>{count}</strong> people will get this. People who replied STOP are skipped automatically.</span></div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              {needsMedia ? (
                <div className="field">
                  <label>{header?.format === "IMAGE" ? "Image" : header?.format === "VIDEO" ? "Video" : "Document"} for this message</label>
                  <input type="file" accept={header?.format === "IMAGE" ? "image/jpeg,image/png" : header?.format === "VIDEO" ? "video/mp4" : "application/pdf"} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                  <p className="hint">{uploading ? "Uploading…" : mediaId ? "Uploaded ✓" : "JPG/PNG, MP4 or PDF up to 16 MB."}</p>
                </div>
              ) : null}
              {vars.length ? (
                <>
                  <h2>Fill in the blanks</h2>
                  <p className="muted small">Choose what goes into each blank. The preview shows it for {p.sample.name || "your first contact"}.</p>
                  {vars.map((v, i) => (
                    <div key={i} className="row" style={{ alignItems: "flex-start" }}>
                      <span className="mono" style={{ width: 42, paddingTop: 10, color: "var(--green-ink)", fontWeight: 700 }}>{`{{${i + 1}}}`}</span>
                      <select className="select" style={{ width: 200 }} value={v.type} onChange={(e) => { const n = [...vars]; n[i] = { type: e.target.value as VarSource["type"], value: "", fallback: v.fallback }; setVars(n); }}>
                        <option value="firstName">First name</option><option value="name">Full name</option><option value="phone">Their number</option>
                        {p.attributes.length ? <option value="attribute">Column from my list</option> : null}
                        <option value="text">Same text for everyone</option>
                      </select>
                      {v.type === "text" ? <input className="input" style={{ flex: 1, width: "auto" }} value={v.value || ""} placeholder="e.g. 12 or https://…" onChange={(e) => { const n = [...vars]; n[i] = { ...v, value: e.target.value }; setVars(n); }} /> : null}
                      {v.type === "attribute" ? (
                        <select className="select" style={{ flex: 1, width: "auto" }} value={v.value || ""} onChange={(e) => { const n = [...vars]; n[i] = { ...v, value: e.target.value }; setVars(n); }}>
                          <option value="">Choose…</option>{p.attributes.map((k) => <option key={k}>{k}</option>)}
                        </select>
                      ) : null}
                      {v.type !== "text" && v.type !== "phone" ? <input className="input" style={{ width: 150 }} value={v.fallback || ""} placeholder="If empty" onChange={(e) => { const n = [...vars]; n[i] = { ...v, fallback: e.target.value }; setVars(n); }} /> : null}
                    </div>
                  ))}
                </>
              ) : !needsMedia ? <p className="muted">Nothing to personalise in this template. Continue.</p> : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <div className="field"><label>Name (only you see it)</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="picks">
                <button type="button" className="pick" aria-pressed={when === "now"} onClick={() => setWhen("now")}><b>Send now</b><span className="small muted">Starts within seconds</span></button>
                <button type="button" className="pick" aria-pressed={when === "later"} onClick={() => setWhen("later")}><b>Schedule</b><span className="small muted">Pick a date and time</span></button>
              </div>
              {when === "later" ? <input type="datetime-local" className="input" value={at} onChange={(e) => setAt(e.target.value)} /> : null}
              <table><tbody>
                <tr><td className="muted">Template</td><td className="mono">{tpl?.name}</td></tr>
                <tr><td className="muted">Recipients</td><td><b>{count}</b></td></tr>
                <tr><td className="muted">From</td><td>{p.fromPhone}{p.sandbox ? " (practice)" : ""}</td></tr>
              </tbody></table>
              <p className="small faint">{p.sandbox ? "Practice number: nothing is sent to real phones and nothing is charged." : "Meta charges a small fee per marketing message, billed to your Meta business account."}</p>
              {err ? <p className="small" style={{ color: "var(--bad)" }}>{err}</p> : null}
              <div><button className="btn btn-go btn-lg" disabled={busy || (when === "later" && !at)} onClick={send}>{busy ? "Starting…" : when === "now" ? `Send to ${count} people` : "Schedule"}</button></div>
            </>
          ) : null}

          {step < 3 ? (
            <div className="row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--line)", paddingTop: 16 }}>
              <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
              {err && step === 2 ? <span className="small" style={{ color: "var(--bad)" }}>{err}</span> : null}
              <button className="btn btn-primary" disabled={!ok} onClick={() => setStep(step + 1)}>Next</button>
            </div>
          ) : <div><button className="btn" onClick={() => setStep(2)}>Back</button></div>}
        </div></section>
        <div className="sticky stack">
          <span className="label">What they'll see</span>
          {tpl ? <WaPreview data={{ ...templateToPreview(tpl, p.businessName), ...(mediaPreview ? { headerImageUrl: mediaPreview } : {}) }} vars={sampleVars} /> : <div className="card"><div className="card-body muted">Choose a message</div></div>}
        </div>
      </div>
    </div>
  );
}
