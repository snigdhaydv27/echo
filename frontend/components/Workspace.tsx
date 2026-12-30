import { useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import Sidebar from "./Sidebar";
import ChatArea from "./ChatArea";
import type { ChatSession } from "../types";

import { loadCatalog, ask, initialCatalog } from "./inference";
import { Download, Menu, Moon, Sun, Trash2, KeyRound, X } from "lucide-react";
function newChat(): ChatSession {
  return { id: uuid(), title: "New Chat", messages: [], updatedAt: Date.now() };
}

function read(key: string): unknown[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function initialChats() {
  const chats = read("echo_chats").filter((c): c is ChatSession =>
    !!c && typeof c === "object" && "id" in c && typeof c.id === "string" &&
    "title" in c && typeof c.title === "string" && "messages" in c &&
    Array.isArray(c.messages) && c.messages.every(m => typeof m?.user === "string" && typeof m.ai === "string")
  );
  return chats.length ? chats : [newChat()];
}

export default function Workspace() {
  const [chats, setChats] = useState(initialChats);
  const [id, setId] = useState(chats[0].id);
  const [facts, setFacts] = useState(() => read("echo_facts").filter((f): f is string =>
    typeof f === "string" && f.length <= 300).slice(-20));
  const [pending, setPending] = useState("");
  const [menu, setMenu] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const current = chats.find(c => c.id === id) || chats[0];

  useEffect(() => {
    try {
      localStorage.setItem("echo_facts", JSON.stringify(facts));
      localStorage.setItem("echo_chats", JSON.stringify(chats));
    } catch {
      queueMicrotask(() => setUnsaved(true));
    }
  }, [chats, facts]);

  function select(next: string) {
    setId(next);
    setMenu(false);
  }

  function create() {
    const chat = chats.find(c => !c.messages.length) || newChat();
    setChats([chat, ...chats.filter(c => c.id !== chat.id)]);
    select(chat.id);
  }

  function clear() {
    if (!confirm("Clear this conversation? Saved facts will remain.")) return;
    const remaining = chats.filter(c => c.id !== id);
    if (!remaining.length) remaining.push(newChat());
    setChats(remaining);
    select(remaining[0].id);
  }

  const [catalog, setCatalog] = useState(initialCatalog);
  const [model, setModel] = useState(initialCatalog.provider === "local" ? "server" : "browser");
  const [secret, setSecret] = useState("");
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem("echo_theme") === "dark"; } catch { return false; }
  });
  const [status, setStatus] = useState("");
  const settings = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    loadCatalog(abort.signal).then(data => {
      if (!data?.models || abort.signal.aborted) return;
      setCatalog(data);
      if (data.provider === "openrouter") {
        setModel(old => old === "server" ? (data.configured ? "openrouter/free" : "browser") : old);
      }
    }).catch(() => {});
    return () => abort.abort();
  }, []);

  function openSettings() {
    setMenu(false);
    settings.current?.showModal();
  }

  function exportChat() {
    const content = current.messages.map(m => "## You\n\n" + m.user + "\n\n## Echo\n\n" + m.ai).join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
    link.download = "Echo-" + id.slice(0, 8) + ".md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function send(user: string, retry = false) {
    if (pending || !user.trim()) return;
    if (model !== "server" && model !== "browser" && !secret && !(catalog.configured && catalog.provider === "openrouter")) {
      openSettings();
      return;
    }
    const previous = retry ? current.messages.slice(0, -1) : current.messages;
    const title = previous.length ? current.title : user.slice(0, 40);
    const updated = { ...current, title, updatedAt: Date.now(), messages: [...previous, { user, ai: "" }] };
    setChats([updated, ...chats.filter(c => c.id !== id)]);
    setPending(id);
    setStatus("Thinking…");
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort("timeout"), model === "browser" ? 600000 : 150000);
    let ai = "";
    let error = "Echo returned no text. Try a different model.";
    try {
      const data = await Promise.race([
        ask(user, previous, facts, model, secret, s => {
          if (!request.signal.aborted) setStatus(s);
        }, request.signal),
        new Promise<never>((_, reject) => request.signal.addEventListener("abort", () => reject(Error("Stopped")))),
      ]);
      if (typeof data.reply === "string" && data.reply.trim()) {
        ai = data.reply;
        const fact = data.memory || (user.match(/^remember(?: that)? (.{1,300})$/i)?.[1]);
        if (fact) setFacts(old => [...new Set([...old, fact])].slice(-20));
      }
    } catch (e) {
      if (request.signal.aborted) error = request.signal.reason === "timeout" ? "Echo timed out." : "Stopped.";
      else error = e instanceof Error && !(e instanceof TypeError) ? e.message : "Could not connect. Check your network and retry.";
    } finally {
      clearTimeout(timer);
      const turn = ai ? { user, ai } : { user, ai, error };
      setChats(old => old.map(c => c.id === id ? { ...c, messages: [...previous, turn] } : c));
      setPending("");
      controller.current = null;
    }
  }

  const needsKey = model !== "browser" && model !== "server" && !secret && !(catalog.provider === "openrouter" && catalog.configured);
  return (
    <div className={"shell " + (dark ? "night" : "")}>
      {menu && <button aria-label="Close menu" className="fixed inset-0 z-10 bg-black/30 md:hidden" onClick={() => setMenu(false)} />}
      <aside className={(menu ? "fixed inset-y-0 left-0 z-20" : "hidden") + " md:static md:block"}>
        <Sidebar chats={chats} currentChatId={id} onSelectChat={select} onNewChat={create}
          close={() => setMenu(false)} settings={openSettings} />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header>
          <button className="md:hidden" aria-label="Chats" onClick={() => setMenu(true)}><Menu size={20}/></button>
          <h1 className="flex-1 truncate">{current.title === "New Chat" ? "New chat" : current.title}</h1>
          {!!current.messages.length && <>
            <button aria-label="Export Markdown" title="Export Markdown" onClick={exportChat}><Download size={18}/></button>
            <button disabled={pending === id} aria-label="Clear chat" title="Clear chat" onClick={clear}><Trash2 size={18}/></button>
          </>}
          <button aria-label="API settings" title="API settings" onClick={openSettings}><KeyRound size={18}/></button>
          <button aria-label="Toggle theme" title="Toggle theme" onClick={() => {
            setDark(!dark);
            try { localStorage.setItem("echo_theme", dark ? "light" : "dark"); } catch {}
          }}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
        </header>
        {unsaved && <p role="alert">Browser storage unavailable. Changes may be lost on reload.</p>}
        <ChatArea key={id} messages={current.messages} busy={!!pending} loading={pending === id} send={send}
          status={status} stop={() => controller.current?.abort()} model={model} setModel={setModel}
          catalog={catalog} needsKey={needsKey} settings={openSettings} />
      </main>
      <dialog ref={settings}>
        <div className="flex items-center justify-between"><h2>Settings</h2>
          <button aria-label="Close settings" onClick={() => settings.current?.close()}><X size={20}/></button>
        </div>
        <form onSubmit={e => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("key") || "").trim();
          setSecret(value);
          if (value && (model === "server" || model === "browser")) setModel("openrouter/free");
          if (!value && model !== "server" && !catalog.configured) setModel("browser");
          settings.current?.close();
        }}>
          <label>OpenRouter API key
            <input type="password" name="key" autoComplete="off" placeholder="sk-or-…" defaultValue={secret}/>
          </label>
          <p className="hint">Optional. Your key stays in this tab and goes directly to OpenRouter with the conversation and saved facts. Only free models are available. <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">Get a key</a></p>
          <button className="primary">Save settings</button>
        </form>
        <p className="hint">Chats and facts stay in this browser profile. Start a message with “Remember that” to save a fact across chats.</p>
        {!!facts.length && <button disabled={!!pending} className="row" onClick={() => {
          if (confirm("Forget all saved facts? Chat transcripts will remain.")) setFacts([]);
        }}>Forget facts ({facts.length})</button>}
      </dialog>
    </div>
  );
}
