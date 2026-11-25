"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveTemplate, uploadWaMedia } from "@/app/actions/whatsapp";
import { countVars, type TplComponent } from "@/lib/whatsapp/shared";
import { WaPreview } from "@/components/WaPreview";

type Btn = { type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER"; text: string; url?: string; phone_number?: string };

const QUICK = [
  { l: "Weekly chapter", name: "weekly_chapter", cat: "MARKETING" as const, h: "This week's chapter 📖", b: "Hi {{1}}, here's chapter {{2}}: *{{3}}*.\n\nA 4-minute read to start your week strong: {{4}}\n\nReply with your biggest takeaway.", ex: ["Sarah", "12", "Measure what matters", "https://example.com/ch12"], btn: [{ type: "QUICK_REPLY" as const, text: "Book a call" }] },
  { l: "Event invite", name: "event_invite", cat: "MARKETING" as const, h: "", b: "Hi {{1}} 👋 You're invited to {{2}} on {{3}}.\n\nSeats are limited, tap below to save yours.", ex: ["David", "the Founders Breakfast", "Thursday 8am"], btn: [{ type: "QUICK_REPLY" as const, text: "I'm in" }, { type: "QUICK_REPLY" as const, text: "Can't make it" }] },
  { l: "Meeting reminder", name: "meeting_reminder", cat: "UTILITY" as const, h: "", b: "Hi {{1}}, a quick reminder of our call on {{2}}. Join here: {{3}}", ex: ["Sarah", "Tuesday, Dec 2, 10:00 AM", "https://zoom.us/j/123"], btn: [] },
  { l: "Follow-up after email", name: "email_follow_up", cat: "MARKETING" as const, h: "", b: "Hi {{1}}, it's {{2}} from {{3}}. I sent you an email this week about growing your team's results. Is it OK if I share a 2-minute summary here?", ex: ["Sarah", "Lionel", "Yood"], btn: [{ type: "QUICK_REPLY" as const, text: "Yes, send it" }, { type: "QUICK_REPLY" as const, text: "Not now" }] },
];

export function TemplateBuilder({ businessName }: { businessName: string }) {
  const router = useRouter();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<"MARKETING" | "UTILITY">("MARKETING");
  const [language, setLanguage] = useState("en_US");
  const [headerType, setHeaderType] = useState<"NONE" | "TEXT" | "IMAGE">("NONE");
  const [headerText, setHeaderText] = useState("");
  const [headerFile, setHeaderFile] = useState<File | null>(null);
  const [headerPreview, setHeaderPreview] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  const [footer, setFooter] = useState("Reply STOP to unsubscribe");
  const [buttons, setButtons] = useState<Btn[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nVars = countVars(body);

  const insert = (s: string) => {
    const el = ref.current;
    if (!el) return setBody(body + s);
    const a = el.selectionStart, b = el.selectionEnd;
    setBody(body.slice(0, a) + s + body.slice(b));
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + s.length; });
  };
  const wrap = (ch: string) => {
    const el = ref.current;
    if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    setBody(body.slice(0, a) + ch + body.slice(a, b) + ch + body.slice(b));
  };

  const submit = async () => {
    setErr(null);
    const clean = name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_|_$/g, "");
    if (!clean) return setErr("Give the template a name.");
    if (!body.trim()) return setErr("Write the message.");
    if (nVars && examples.slice(0, nVars).some((x) => !x?.trim())) return setErr("Fill in an example for every blank. Meta needs them to approve.");
    if (headerType === "IMAGE" && !headerFile) return setErr("Choose a sample image for the header.");
    setBusy(true);
    try {
      const components: TplComponent[] = [];
      if (headerType === "TEXT" && headerText.trim()) components.push({ type: "HEADER", format: "TEXT", text: headerText.trim() });
      if (headerType === "IMAGE" && headerFile) {
        const fd = new FormData();
        fd.append("file", headerFile);
        fd.append("purpose", "template-sample");
        const r = await uploadWaMedia(fd);
        if (!r.ok) throw new Error(r.error);
        components.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [r.id] } });
      }
      components.push({ type: "BODY", text: body.trim(), ...(nVars ? { example: { body_text: [examples.slice(0, nVars)] } } : {}) });
      if (footer.trim()) components.push({ type: "FOOTER", text: footer.trim() });
      const btns = buttons.filter((b) => b.text.trim());
      if (btns.length) components.push({ type: "BUTTONS", buttons: btns.map((b) => (b.type === "URL" ? { type: "URL", text: b.text, url: b.url } : b.type === "PHONE_NUMBER" ? { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone_number } : { type: "QUICK_REPLY", text: b.text })) });
      const r = await saveTemplate({ name: clean, category, language, components });
      if (!r.ok) throw new Error(r.error);
      router.push("/whatsapp/templates?notice=" + encodeURIComponent("Template submitted."));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="wa-split">
      <div className="stack">
        <section className="card"><div className="card-body stack">
          <span className="label">Start from an example</span>
          <div className="row">
            {QUICK.map((q) => (
              <button key={q.l} type="button" className="chip" onClick={() => { setBody(q.b); setExamples(q.ex); setCategory(q.cat); setButtons(q.btn); if (q.h) { setHeaderType("TEXT"); setHeaderText(q.h); } else setHeaderType("NONE"); if (!name) setName(q.name); }}>{q.l}</button>
            ))}
          </div>
        </div></section>

        <section className="card"><div className="card-body stack">
          <div className="fields">
            <div className="field span-2">
              <label>Template name</label>
              <input className="input mono" value={name} onChange={(e) => setName(e.target.value)} placeholder="weekly_chapter" />
              <p className="hint">Lowercase letters, numbers and _ only. Only you see it.</p>
            </div>
            <div className="field">
              <label>Type</label>
              <div className="picks">
                <button type="button" className="pick" aria-pressed={category === "MARKETING"} onClick={() => setCategory("MARKETING")}><b>Marketing</b><span className="small muted">Chapters, offers, invites</span></button>
                <button type="button" className="pick" aria-pressed={category === "UTILITY"} onClick={() => setCategory("UTILITY")}><b>Utility</b><span className="small muted">Reminders, confirmations</span></button>
              </div>
            </div>
            <div className="field">
              <label>Language</label>
              <select className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="en_US">English (US)</option><option value="en">English</option><option value="en_GB">English (UK)</option><option value="he">Hebrew</option><option value="es">Spanish</option><option value="fr">French</option><option value="ar">Arabic</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label>Header (optional)</label>
            <div className="row">
              {(["NONE", "TEXT", "IMAGE"] as const).map((h) => <button key={h} type="button" className="chip" aria-pressed={headerType === h} onClick={() => setHeaderType(h)}>{h === "NONE" ? "None" : h === "TEXT" ? "Title" : "Image"}</button>)}
            </div>
            {headerType === "TEXT" ? <input className="input" maxLength={60} value={headerText} onChange={(e) => setHeaderText(e.target.value)} placeholder="This week's chapter 📖" /> : null}
            {headerType === "IMAGE" ? <><input type="file" accept="image/jpeg,image/png" onChange={(e) => { const f = e.target.files?.[0] || null; setHeaderFile(f); setHeaderPreview(f ? URL.createObjectURL(f) : null); }} /><p className="hint">A sample for Meta's review. You pick the real image each time you send.</p></> : null}
          </div>

          <div className="field">
            <label>Message</label>
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => insert(`{{${nVars + 1}}}`)}>+ Add a blank (e.g. first name)</button>
              <button type="button" className="btn btn-sm" onClick={() => wrap("*")}><b>B</b></button>
              <button type="button" className="btn btn-sm" onClick={() => wrap("_")}><i>I</i></button>
            </div>
            <textarea ref={ref} className="textarea" style={{ minHeight: 170 }} maxLength={1024} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi {{1}}, …" />
            <p className="hint">{body.length}/1024 · *bold* _italic_</p>
          </div>

          {nVars ? (
            <div className="field">
              <label>Example values (for Meta's review)</label>
              <div className="fields">
                {Array.from({ length: nVars }).map((_, i) => (
                  <div key={i} className="row" style={{ flexWrap: "nowrap" }}>
                    <span className="mono faint">{`{{${i + 1}}}`}</span>
                    <input className="input" value={examples[i] || ""} onChange={(e) => { const n = [...examples]; n[i] = e.target.value; setExamples(n); }} placeholder={i === 0 ? "Sarah" : "…"} />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="field"><label>Footer (optional)</label><input className="input" maxLength={60} value={footer} onChange={(e) => setFooter(e.target.value)} /></div>

          <div className="field">
            <label>Buttons (optional, up to 3)</label>
            {buttons.map((b, i) => (
              <div key={i} className="row">
                <select className="select" style={{ width: 170 }} value={b.type} onChange={(e) => { const n = [...buttons]; n[i] = { ...b, type: e.target.value as Btn["type"] }; setButtons(n); }}>
                  <option value="QUICK_REPLY">Quick reply</option><option value="URL">Open website</option><option value="PHONE_NUMBER">Call number</option>
                </select>
                <input className="input" style={{ flex: 1, width: "auto" }} maxLength={25} value={b.text} placeholder="Button text" onChange={(e) => { const n = [...buttons]; n[i] = { ...b, text: e.target.value }; setButtons(n); }} />
                {b.type === "URL" ? <input className="input" style={{ flex: 1, width: "auto" }} value={b.url || ""} placeholder="https://" onChange={(e) => { const n = [...buttons]; n[i] = { ...b, url: e.target.value }; setButtons(n); }} /> : null}
                {b.type === "PHONE_NUMBER" ? <input className="input" style={{ flex: 1, width: "auto" }} value={b.phone_number || ""} placeholder="+13125550100" onChange={(e) => { const n = [...buttons]; n[i] = { ...b, phone_number: e.target.value }; setButtons(n); }} /> : null}
                <button type="button" className="btn btn-sm btn-danger" onClick={() => setButtons(buttons.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            {buttons.length < 3 ? <div><button type="button" className="btn btn-sm" onClick={() => setButtons([...buttons, { type: "QUICK_REPLY", text: "" }])}>+ Add button</button></div> : null}
          </div>
        </div></section>
        {err ? <p className="small" style={{ color: "var(--bad)" }}>{err}</p> : null}
        <div><button className="btn btn-go btn-lg" onClick={submit} disabled={busy}>{busy ? "Submitting…" : "Submit for approval"}</button></div>
      </div>
      <div className="sticky stack">
        <span className="label">Preview</span>
        <WaPreview data={{ headerType, headerText, headerImageUrl: headerPreview, body, footer, buttons, businessName }} vars={examples} />
      </div>
    </div>
  );
}
