import { useVoice, type VoiceOptions } from "./Voice";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, AudioLines, Check, Code2, Copy, Feather, Lightbulb, Square } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "../types";
import type { Catalog } from "./inference";

interface Props {
  messages: ChatMessage[];
  busy: boolean;
  loading: boolean;
  send: (message: string, retry?: boolean) => void;
  status: string;
  stop: () => void;
  model: string;
  setModel: (id: string) => void;
  catalog: Catalog;
  voice: VoiceOptions;
}

const ideas = [
  { icon: Feather, label: "Write", prompt: "Help me write a clear introduction for " },
  { icon: Code2, label: "Code", prompt: "Explain this code step by step:\n" },
  { icon: Lightbulb, label: "Brainstorm", prompt: "Suggest five creative ideas for " },
];

export default function ChatArea({ messages, busy, loading, send, status, stop, model, setModel, catalog, voice }: Props) {
  const [input, setInput] = useState("");
  const [copied, setCopied] = useState(-1);
  const bottom = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const audio = useVoice(voice, transcript => {
    setInput(old => [old.trimEnd(), transcript].filter(Boolean).join(" ").slice(0, 4000));
    field.current?.focus();
  });
  useEffect(() => { bottom.current?.scrollIntoView(); }, [messages, loading]);

  return (
    <section className={messages.length ? "conversation" : "conversation welcome"}>
      {!messages.length ? (
        <div className="hero">
          <AudioLines size={42} strokeWidth={1.6}/>
          <h2>What’s on your mind?</h2>
        </div>
      ) : <div className="flex-1 overflow-y-auto" aria-live="polite">
        <div className="wrap space-y-9 py-6">
          {messages.map((m, i) => (
            <div key={i}>
              <p className="bubble">{m.user}</p>
              <div className="flex gap-3">
                <AudioLines className="mt-1 size-5 shrink-0 text-[var(--accent)]" />
                {m.ai ? <div className="answer">
                  <div className="reply"><Markdown remarkPlugins={[remarkGfm]} components={{
                    img: () => null,
                    a: props => <a {...props} target="_blank" rel="noreferrer"/>,
                  }}>{m.ai}</Markdown></div>
                  <div className="mt-2 flex items-center">
                  <button className="voice-button" aria-label="Copy answer" onClick={async () => {
                    try { await navigator.clipboard.writeText(m.ai); setCopied(i); setTimeout(() => setCopied(-1), 1800); }
                    catch { window.prompt("Copy answer", m.ai); }
                  }}>{copied === i ? <Check size={15}/> : <Copy size={15}/>}</button>
                  {audio.playback(i)}
                  </div>
                </div> : loading && i === messages.length - 1 ? <span className="animate-pulse">{status}</span> :
                  <div role="alert">{m.error || "Reply interrupted."}
                    {i === messages.length - 1 && <button className="ml-3 underline" disabled={busy} onClick={() => send(m.user, true)}>Retry</button>}
                  </div>}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
      </div>}
      <div className="wrap pb-5">
        <form className="composer" onSubmit={e => {
          e.preventDefault();
          if (audio.listening) return;
          if (!busy && input.trim()) {
            audio.stopReading();
            send(input.trim());
            setInput("");
          }
        }}>
          <textarea ref={field} aria-label="Message Echo" rows={2} maxLength={4000} value={input}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }} onChange={e => setInput(e.target.value)}
            placeholder={busy && !loading ? "Waiting for another chat…" : "Message Echo…"} />
          <div className="flex items-center justify-between gap-2">
            <select aria-label="Model" value={model} disabled={busy} onChange={e => setModel(e.target.value)}>
              {catalog.provider !== "openrouter" && <option value="server">{catalog.provider === "local" ? "Qwen · Local" : "Hugging Face"}</option>}
              <option value="browser">SmolLM2 · Browser</option>
              {catalog.provider === "openrouter" && catalog.configured && <optgroup label="OpenRouter · Free">
                {Object.entries(catalog.models).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </optgroup>}
            </select>
            {audio.microphone}
            {loading ? <button type="button" aria-label="Stop" className="send" onClick={stop}><Square size={15} fill="currentColor"/></button> :
              <button type="submit" aria-label="Send" disabled={busy || audio.listening || !input.trim()} className="send"><ArrowUp size={21}/></button>}
          </div>
        </form>
        <p className="hint text-center" role="status">
          {audio.listening ? "Listening… Speak now, then review your message." : audio.notice ||
            (model === "browser" ? "Runs on your device · About 390 MB on first use" :
              catalog.provider === "openrouter" ? "Free via OpenRouter · Shared daily limit" : "Echo can make mistakes. Check important details.")}
        </p>
        {!messages.length && <div className="ideas">{ideas.map(({ icon: Icon, label, prompt }) =>
          <button key={label} onClick={() => { setInput(prompt); field.current?.focus(); }}><Icon size={15}/>{label}</button>)}</div>}
      </div>
    </section>
  );
}
