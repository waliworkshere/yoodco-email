"use client";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, Handle, Position, addEdge, useEdgesState, useNodesState, useReactFlow,
  type Connection, type Edge, type Node, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { saveBot } from "@/app/actions/whatsapp";
import type { FlowEdge, FlowNode, FlowNodeData, FlowNodeType } from "@/lib/whatsapp/flow-types";

type RFNode = Node<FlowNodeData & Record<string, unknown>, FlowNodeType>;
type Flow = { id: string; name: string; keywords: string[]; matchType: string; isActive: boolean; nodes: FlowNode[]; edges: FlowEdge[] };

const META: Record<FlowNodeType, { icon: string; label: string; hint: string }> = {
  start: { icon: "▶", label: "Start", hint: "The bot starts here when a keyword arrives." },
  message: { icon: "💬", label: "Send message", hint: "Sends text, with an optional image." },
  choices: { icon: "☰", label: "Buttons / menu", hint: "They tap an option. Up to 3 = buttons, 4–10 = a list." },
  question: { icon: "?", label: "Ask a question", hint: "Waits for the answer and saves it to the contact." },
  tag: { icon: "#", label: "Add tag", hint: "Tags the contact, e.g. “lead”. The tag “weekly-chapter” joins the weekly series." },
  handoff: { icon: "🙋", label: "Hand to a person", hint: "Ends the bot and flags the chat in the inbox." },
};

function Card({ type, data, selected, children }: { type: FlowNodeType; data: FlowNodeData; selected?: boolean; children?: React.ReactNode }) {
  const m = META[type];
  return (
    <div className={`flow-node ${type} ${selected ? "sel" : ""}`}>
      <div className="nh"><i>{m.icon}</i>{m.label}</div>
      <div className="nb">{type === "tag" ? <span className="tagchip">{data.tag || "…"}</span> : type === "start" ? "When a keyword arrives" : data.text || "Click to write…"}{type === "question" && data.saveAs ? `\n→ saved as {${data.saveAs}}` : ""}</div>
      {children}
    </div>
  );
}
const T = <Handle type="target" position={Position.Top} />;
const S = <Handle type="source" position={Position.Bottom} id="next" />;
const nodeTypes = {
  start: ({ data, selected }: NodeProps<RFNode>) => <Card type="start" data={data} selected={selected}>{S}</Card>,
  message: ({ data, selected }: NodeProps<RFNode>) => <Card type="message" data={data} selected={selected}>{T}{S}</Card>,
  question: ({ data, selected }: NodeProps<RFNode>) => <Card type="question" data={data} selected={selected}>{T}{S}</Card>,
  tag: ({ data, selected }: NodeProps<RFNode>) => <Card type="tag" data={data} selected={selected}>{T}{S}</Card>,
  handoff: ({ data, selected }: NodeProps<RFNode>) => <Card type="handoff" data={data} selected={selected}>{T}</Card>,
  choices: ({ data, selected }: NodeProps<RFNode>) => (
    <Card type="choices" data={data} selected={selected}>
      {T}
      {(data.options || []).map((o, i) => (
        <div key={i} className="opt">{o || "…"}<Handle type="source" position={Position.Right} id={`opt-${i}`} style={{ right: -16 }} /></div>
      ))}
    </Card>
  ),
};

function Builder({ flow: initial, sandbox }: { flow: Flow; sandbox: boolean }) {
  const rf = useReactFlow();
  const [flow, setFlow] = useState(initial);
  const [nodes, setNodes, onNodesChange] = useNodesState<RFNode>(initial.nodes as RFNode[]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges.map((e) => ({ ...e, animated: true })) as Edge[]);
  const [sel, setSel] = useState<string | null>(null);
  const [kw, setKw] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const selected = nodes.find((n) => n.id === sel) || null;

  const onConnect = useCallback((c: Connection) =>
    setEdges((eds) => addEdge({ ...c, id: `${c.source}-${c.sourceHandle}-${c.target}`, animated: true }, eds.filter((e) => !(e.source === c.source && (e.sourceHandle || "next") === (c.sourceHandle || "next"))))), [setEdges]);

  const add = (type: FlowNodeType) => {
    const c = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    const id = `${type}-${Math.random().toString(36).slice(2, 8)}`;
    const data: FlowNodeData = type === "choices" ? { text: "", options: ["Option 1", "Option 2"], buttonText: "Options" } : type === "question" ? { text: "", saveAs: "answer" } : type === "tag" ? { tag: "interested" } : { text: "" };
    setNodes((ns) => [...ns, { id, type, position: { x: c.x - 125, y: c.y - 40 }, data: data as RFNode["data"] }]);
    setSel(id);
  };
  const update = (patch: Partial<FlowNodeData>) => sel && setNodes((ns) => ns.map((n) => (n.id === sel ? { ...n, data: { ...n.data, ...patch } } : n)));
  const remove = () => {
    if (!selected || selected.type === "start") return;
    setNodes((ns) => ns.filter((n) => n.id !== selected.id));
    setEdges((es) => es.filter((e) => e.source !== selected.id && e.target !== selected.id));
    setSel(null);
  };
  const warnings = useMemo(() => {
    const w: string[] = [];
    if (!edges.some((e) => e.source === "start")) w.push("Connect Start to your first step.");
    nodes.filter((n) => n.type === "choices").forEach((n) => (n.data.options || []).forEach((o, i) => {
      if (!edges.some((e) => e.source === n.id && e.sourceHandle === `opt-${i}`)) w.push(`Option “${o}” isn't connected to anything.`);
    }));
    return w;
  }, [nodes, edges]);

  const save = async () => {
    setSaving(true);
    const r = await saveBot(flow.id, {
      name: flow.name, keywords: flow.keywords, matchType: flow.matchType, isActive: flow.isActive,
      nodes: nodes.map((n) => ({ id: n.id, type: n.type as FlowNodeType, position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle || "next" })),
    });
    setSaving(false);
    setMsg(r.ok ? "Saved ✓" : r.error);
    setTimeout(() => setMsg(null), 2500);
  };
  const addKw = () => {
    const k = kw.trim();
    if (k && !flow.keywords.includes(k)) setFlow({ ...flow, keywords: [...flow.keywords, k] });
    setKw("");
  };

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row">
          <Link className="btn btn-sm" href="/whatsapp/bots">← Bots</Link>
          <input className="input" style={{ width: 260, fontWeight: 600 }} value={flow.name} onChange={(e) => setFlow({ ...flow, name: e.target.value })} />
          <button className="toggle" aria-pressed={flow.isActive} onClick={() => setFlow({ ...flow, isActive: !flow.isActive })} aria-label="Bot on or off" />
          <span className="small">{flow.isActive ? "Bot is on" : "Bot is off"}</span>
        </div>
        <div className="row">
          {msg ? <span className="small" style={{ color: msg.startsWith("Saved") ? "var(--green-ink)" : "var(--bad)" }}>{msg}</span> : null}
          {sandbox ? <Link className="btn btn-sm" href="/whatsapp/inbox">Test in inbox</Link> : null}
          <button className="btn btn-go" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
      <section className="card flow-wrap">
        <div className="flow-side">
          <span className="label">Add a step</span>
          {(["message", "choices", "question", "tag", "handoff"] as FlowNodeType[]).map((t) => (
            <button key={t} type="button" className="pick" onClick={() => add(t)} style={{ padding: 10 }}>
              <b>{META[t].icon} {META[t].label}</b><span className="small muted">{META[t].hint}</span>
            </button>
          ))}
          <p className="small faint">Drag from a dot to another block to connect them. Use {"{first_name}"} or any saved answer like {"{company}"} in texts.</p>
        </div>
        <div style={{ position: "relative", minWidth: 0 }}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            onNodeClick={(_, n) => setSel(n.id)} onPaneClick={() => setSel(null)} fitView fitViewOptions={{ padding: 0.25 }} deleteKeyCode={["Delete", "Backspace"]} proOptions={{ hideAttribution: true }}>
            <Background gap={20} color="#c9d8e2" />
            <Controls showInteractive={false} />
          </ReactFlow>
          {warnings.length ? <div className="flow-warn">{warnings.slice(0, 3).map((w) => <div key={w}>⚠ {w}</div>)}</div> : null}
        </div>
        <div className="flow-insp">
          {!selected || selected.type === "start" ? (
            <>
              <h3>When does this bot reply?</h3>
              {[["exact", "Message is exactly a keyword"], ["contains", "Message contains a keyword"], ["any", "Any message (welcome / default reply)"]].map(([v, l]) => (
                <button key={v} type="button" className="pick" aria-pressed={flow.matchType === v} onClick={() => setFlow({ ...flow, matchType: v })}>{l}</button>
              ))}
              {flow.matchType !== "any" ? (
                <div className="field">
                  <label>Keywords</label>
                  <div className="row" style={{ flexWrap: "nowrap" }}>
                    <input className="input" value={kw} onChange={(e) => setKw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addKw())} placeholder="e.g. price" />
                    <button className="btn" onClick={addKw}>Add</button>
                  </div>
                  <div>{flow.keywords.map((k) => <button key={k} type="button" className="tagchip" style={{ cursor: "pointer" }} onClick={() => setFlow({ ...flow, keywords: flow.keywords.filter((x) => x !== k) })}>{k} ✕</button>)}</div>
                  <p className="hint">Capital letters don't matter.</p>
                </div>
              ) : null}
              <p className="small muted">To test: turn the bot on, save, then text the keyword to your number{sandbox ? " (or use “Send as them” in the inbox)" : ""}.</p>
            </>
          ) : (
            <>
              <div className="row" style={{ justifyContent: "space-between" }}><h3>{META[selected.type].label}</h3><button className="btn btn-sm btn-danger" onClick={remove}>Delete</button></div>
              <p className="small muted">{META[selected.type].hint}</p>
              {selected.type !== "tag" ? (
                <div className="field"><label>{selected.type === "question" ? "Question" : "Message"}</label><textarea className="textarea" value={selected.data.text || ""} maxLength={1024} onChange={(e) => update({ text: e.target.value })} /></div>
              ) : null}
              {selected.type === "message" ? <div className="field"><label>Image link (optional)</label><input className="input" value={selected.data.imageUrl || ""} onChange={(e) => update({ imageUrl: e.target.value })} placeholder="https://…/photo.jpg" /></div> : null}
              {selected.type === "choices" ? (
                <div className="field">
                  <label>Options</label>
                  {(selected.data.options || []).map((o, i) => (
                    <div key={i} className="row" style={{ flexWrap: "nowrap" }}>
                      <input className="input" maxLength={(selected.data.options || []).length > 3 ? 24 : 20} value={o} onChange={(e) => { const opts = [...(selected.data.options || [])]; opts[i] = e.target.value; update({ options: opts }); }} />
                      <button className="btn btn-sm" onClick={() => { update({ options: (selected.data.options || []).filter((_, j) => j !== i) }); setEdges((es) => es.filter((e) => !(e.source === selected.id && e.sourceHandle?.startsWith("opt-")))); }}>✕</button>
                    </div>
                  ))}
                  {(selected.data.options || []).length < 10 ? <div><button className="btn btn-sm" onClick={() => update({ options: [...(selected.data.options || []), ""] })}>+ Add option</button></div> : null}
                  <p className="hint">Up to 20 letters each for 1–3 buttons, 24 for a list of 4–10.</p>
                </div>
              ) : null}
              {selected.type === "question" ? <div className="field"><label>Save the answer as</label><input className="input mono" value={selected.data.saveAs || ""} onChange={(e) => update({ saveAs: e.target.value })} /><p className="hint">Use it later as {`{${selected.data.saveAs || "answer"}}`} or as a column in bulk messages.</p></div> : null}
              {selected.type === "tag" ? <div className="field"><label>Tag</label><input className="input" value={selected.data.tag || ""} onChange={(e) => update({ tag: e.target.value })} /></div> : null}
            </>
          )}
        </div>
      </section>
    </>
  );
}

export function FlowBuilder(props: { flow: Flow; sandbox: boolean }) {
  return <ReactFlowProvider><Builder {...props} /></ReactFlowProvider>;
}
