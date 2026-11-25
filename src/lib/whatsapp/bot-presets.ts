import type { FlowEdge, FlowNode } from "./flow-types";

export type Preset = { key: string; name: string; desc: string; keywords: string[]; matchType: string; nodes: FlowNode[]; edges: FlowEdge[] };
const e = (source: string, target: string, sourceHandle = "next"): FlowEdge => ({ id: `${source}-${sourceHandle}-${target}`, source, target, sourceHandle });

export const PRESETS: Preset[] = [
  {
    key: "blank", name: "Start from scratch", desc: "An empty bot with just a start point.",
    keywords: ["hi"], matchType: "exact",
    nodes: [{ id: "start", type: "start", position: { x: 0, y: 0 }, data: {} }], edges: [],
  },
  {
    key: "menu", name: "Welcome menu", desc: "Greets people and offers: book a call, programs, talk to the team.",
    keywords: ["hi", "hello", "menu", "info"], matchType: "contains",
    nodes: [
      { id: "start", type: "start", position: { x: 0, y: 0 }, data: {} },
      { id: "welcome", type: "choices", position: { x: 0, y: 130 }, data: { text: "Hi {first_name}! 👋 Thanks for reaching out. What can we help you with?", options: ["Book a call", "Our programs", "Talk to the team"] } },
      { id: "book", type: "message", position: { x: -380, y: 380 }, data: { text: "Great, pick a time that suits you here: https://your-booking-link\nYou'll get a calendar invite with the video link right away." } },
      { id: "programs", type: "message", position: { x: 0, y: 380 }, data: { text: "Here's an overview of what we offer: https://your-site/programs\nReply *call* any time to book a quick intro call." } },
      { id: "human", type: "handoff", position: { x: 380, y: 380 }, data: { text: "Thanks! Someone from the team will reply here shortly. 🙏" } },
    ],
    edges: [e("start", "welcome"), e("welcome", "book", "opt-0"), e("welcome", "programs", "opt-1"), e("welcome", "human", "opt-2")],
  },
  {
    key: "weekly", name: "Weekly chapter sign-up", desc: "Someone texts JOIN, the bot asks their name and adds them to the weekly series.",
    keywords: ["join", "chapter", "subscribe"], matchType: "contains",
    nodes: [
      { id: "start", type: "start", position: { x: 0, y: 0 }, data: {} },
      { id: "q1", type: "question", position: { x: 0, y: 130 }, data: { text: "Welcome! 📖 What's your first name?", saveAs: "first_name" } },
      { id: "t", type: "tag", position: { x: 0, y: 270 }, data: { tag: "weekly-chapter" } },
      { id: "done", type: "message", position: { x: 0, y: 390 }, data: { text: "You're in, {first_name}! ✅ A new chapter arrives here every week. Reply STOP any time to leave." } },
    ],
    edges: [e("start", "q1"), e("q1", "t"), e("t", "done")],
  },
  {
    key: "lead", name: "Qualify a lead", desc: "Asks about their business and goal, saves the answers and tags them as a lead.",
    keywords: ["call", "demo", "pricing"], matchType: "contains",
    nodes: [
      { id: "start", type: "start", position: { x: 0, y: 0 }, data: {} },
      { id: "q1", type: "question", position: { x: 0, y: 130 }, data: { text: "Happy to help! What's the name of your business?", saveAs: "company" } },
      { id: "q2", type: "question", position: { x: 0, y: 270 }, data: { text: "And what's the #1 thing you want to improve in the next 90 days?", saveAs: "goal" } },
      { id: "t", type: "tag", position: { x: 0, y: 410 }, data: { tag: "lead" } },
      { id: "done", type: "message", position: { x: 0, y: 530 }, data: { text: "Thanks! Pick a time for a short call here: https://your-booking-link — we'll come prepared to talk about {goal}." } },
    ],
    edges: [e("start", "q1"), e("q1", "q2"), e("q2", "t"), e("t", "done")],
  },
];
