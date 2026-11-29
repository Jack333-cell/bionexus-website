"use client";

import { useEffect, useRef, useState } from "react";
import Label from "../../components/Label";
import { AddToReport, ErrorBox, Markdown } from "../components";
import { api } from "../lib";

type Msg = { role: "user" | "assistant"; content: string; model?: string };

const EXAMPLES = [
  "Explain how CRISPR-Cas9 creates a gene knockout, step by step",
  "When should I use DESeq2 vs limma for RNA-seq?",
  "What does an E-value mean in BLAST results?",
];

export default function AssistantPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(next); setInput(""); setBusy(true); setErr(null);
    try {
      const r = await api<{ text: string; model: string; provider: string }>("chat", {
        json: { messages: next.slice(-11).map(({ role, content }) => ({ role, content })) },
      });
      setMsgs([...next, { role: "assistant", content: r.text, model: `${r.provider} ${r.model}` }]);
    } catch (e) { setErr(e as Error); }
    setBusy(false);
  }

  const lastAnswer = [...msgs].reverse().find((m) => m.role === "assistant");
  const lastQuestion = [...msgs].reverse().find((m) => m.role === "user");

  return (
    <>
      <h1 className="tools-title">💬 Ask AI</h1>
      <p className="small" style={{ marginTop: 0 }}>
        <Label kind="ai" /> Answers are AI-generated — use them to learn and plan, then verify with primary literature.
        For calculations, use the analysis tools.
      </p>
      <div className="chat">
        {msgs.length === 0 && (
          <div className="chat-examples">
            {EXAMPLES.map((e) => <button key={e} className="btn btn-outline" onClick={() => send(e)}>{e}</button>)}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.role === "assistant" ? <Markdown text={m.content} /> : <p>{m.content}</p>}
            {m.model && <p className="small">AI · {m.model}</p>}
          </div>
        ))}
        {busy && <div className="bubble assistant"><p className="small">Thinking…</p></div>}
        <ErrorBox error={err} />
        <div ref={end} />
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input className="input" placeholder="Ask a biotechnology or bioinformatics question…" value={input}
          maxLength={4000} onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !input.trim()}>Send</button>
      </form>
      <div className="row-wrap" style={{ margin: "12px 0 40px" }}>
        {msgs.length > 0 && <button className="btn btn-outline btn-sm" onClick={() => setMsgs([])}>New chat</button>}
        {lastAnswer && lastQuestion && (
          <AddToReport build={() => ({ title: lastQuestion.content.slice(0, 90), kind: "AI research assistant",
            computed: "", software: "", ai_text: lastAnswer.content, ai_model: lastAnswer.model || "", sources: [] })} />
        )}
      </div>
    </>
  );
}
