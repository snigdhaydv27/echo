import { MessageCircle, Plus, Search, Settings, X, AudioLines } from "lucide-react";
import { useState } from "react";
import type { ChatSession } from "../types";

interface Props {
  chats: ChatSession[];
  currentChatId: string;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  settings: () => void;
  close: () => void;
}

export default function Sidebar({ chats, currentChatId, onSelectChat, onNewChat, settings, close }: Props) {
  const [query, search] = useState("");
  const visible = chats.filter(c => c.messages.length && [c.title, ...c.messages.flatMap(m => [m.user, m.ai])]
    .some(text => text.toLowerCase().includes(query.toLowerCase())));
  return (
    <div className="rail">
      <div className="flex items-center justify-between">
        <div className="brand"><AudioLines size={28} />Echo</div>
        <button className="md:hidden" aria-label="Close chats" onClick={close}><X /></button>
      </div>
      <button className="primary" onClick={onNewChat}><Plus size={18}/>New chat</button>
      <label className="search"><Search size={16}/><input placeholder="Search chats" value={query} onChange={e => search(e.target.value)} /></label>
      <div className="label">Recent</div>
      <div className="flex-1 overflow-y-auto">
        {visible.map(chat => <button key={chat.id} onClick={() => onSelectChat(chat.id)}
          className={"row " + (currentChatId === chat.id ? "active" : "")}>
          <MessageCircle size={15} className="shrink-0"/><span className="truncate">{chat.title}</span>
        </button>)}
        {!visible.length && <p className="hint">{query ? "No matching chats" : "Your chats will appear here"}</p>}
      </div>
      <button className="row" onClick={settings}><Settings size={17}/>Settings</button>
    </div>
  );
}
