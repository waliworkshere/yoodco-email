"use client";
import { useState } from "react";
import { bodyOf, countVars, type Template, type VarSource } from "@/lib/whatsapp/shared";
import type { SeriesStep } from "@/lib/whatsapp/series";

/** The ordered messages of a series. Each is an approved template with its blanks filled. */
export function StepsEditor({ initial, templates }: { initial: SeriesStep[]; templates: Template[] }) {
  const [steps, setSteps] = useState<SeriesStep[]>(initial);
  const tplFor = (s: SeriesStep) => templates.find((t) => t.name === s.templateName && t.language === s.language);
  const make = (t: Template, prev?: SeriesStep): SeriesStep => {
    const n = countVars(bodyOf(t));
    const vm: VarSource[] = Array.from({ length: n }, (_, i) => prev?.variableMap[i] ?? (i === 0 ? { type: "firstName", fallback: "there" } : { type: "text", value: "" }));
    return { templateName: t.name, language: t.language, variableMap: vm, components: t.components };
  };
  const addStep = () => {
    const last = steps[steps.length - 1];
    const t = (last && tplFor(last)) || templates[0];
    if (!t) return;
    const s = make(t, last);
    // Count up numbers, e.g. chapter 12 → 13
    s.variableMap = s.variableMap.map((v) => (v.type === "text" && /^\d+$/.test(v.value || "") ? { ...v, value: String(Number(v.value) + 1) } : v.type === "text" ? { ...v, value: "" } : v));
    setSteps([...steps, s]);
  };
  const set = (i: number, s: SeriesStep) => setSteps(steps.map((x, j) => (j === i ? s : x)));

  return (
    <section className="card">
      <input type="hidden" name="steps" value={JSON.stringify(steps)} />
      <div className="card-head"><h2>Messages, in order</h2><p>Message 1 goes out at the first send time after someone joins</p></div>
      <div className="card-body stack">
        {!templates.length ? <p className="muted">Create and get a template approved first (e.g. “weekly_chapter” with blanks for name, chapter number, title and link).</p> : null}
        {steps.map((s, i) => {
          const t = tplFor(s);
          const body = t ? bodyOf(t) : "";
          return (
            <div key={i} className="card" style={{ boxShadow: "none" }}>
              <div className="card-head">
                <b>Message {i + 1}{i === 0 ? " · when they join" : ` · ${i} ${i === 1 ? "interval" : "intervals"} later`}</b>
                <div className="row">
                  <select className="select" style={{ width: 220 }} value={`${s.templateName}|${s.language}`} onChange={(e) => { const nt = templates.find((x) => `${x.name}|${x.language}` === e.target.value); if (nt) set(i, make(nt, s)); }}>
                    {!t ? <option value={`${s.templateName}|${s.language}`}>{s.templateName} (not approved)</option> : null}
                    {templates.map((x) => <option key={x.id} value={`${x.name}|${x.language}`}>{x.name}</option>)}
                  </select>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>Remove</button>
                </div>
              </div>
              <div className="card-body stack">
                <p className="small muted" style={{ whiteSpace: "pre-wrap" }}>{body}</p>
                {s.variableMap.map((v, k) => (
                  <div key={k} className="row" style={{ flexWrap: "nowrap" }}>
                    <span className="mono" style={{ width: 42, color: "var(--green-ink)", fontWeight: 700 }}>{`{{${k + 1}}}`}</span>
                    <select className="select" style={{ width: 170 }} value={v.type} onChange={(e) => { const vm = [...s.variableMap]; vm[k] = { type: e.target.value as VarSource["type"], value: "", fallback: v.fallback }; set(i, { ...s, variableMap: vm }); }}>
                      <option value="firstName">First name</option><option value="name">Full name</option><option value="text">This text</option>
                    </select>
                    {v.type === "text" ? <input className="input" value={v.value || ""} placeholder="e.g. 12, chapter title or link" onChange={(e) => { const vm = [...s.variableMap]; vm[k] = { ...v, value: e.target.value }; set(i, { ...s, variableMap: vm }); }} />
                      : <input className="input" value={v.fallback || ""} placeholder="If no name" onChange={(e) => { const vm = [...s.variableMap]; vm[k] = { ...v, fallback: e.target.value }; set(i, { ...s, variableMap: vm }); }} />}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {templates.length ? <div><button type="button" className="btn" onClick={addStep}>+ Add message</button></div> : null}
      </div>
    </section>
  );
}
