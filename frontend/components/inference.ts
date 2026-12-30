import type { ChatMessage } from "../types";

const introduction = "I am Echo developed by Snigdha.";
const identity = /^(?:(?:hey|hello|hi|echo|please) )*(?:who (?:are|r) (?:you|u)|who s (?:your|ur) (?:developer|creator|maker)|who (?:made|created|developed|built|designed|programmed) (?:you|u|echo)|what(?: s| is) (?:your|ur) name|introduce yourself|tell me about yourself)(?: and who (?:made|created|developed|built) (?:you|u))?$/;

const local = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
export const api = (process.env.NEXT_PUBLIC_API_URL || (local ? "http://127.0.0.1:8000" : "")).replace(/\/$/, "");

export type Catalog = { provider: string; configured: boolean; models: Record<string, string> };
export const initialCatalog: Catalog = {
  provider: api.startsWith("http://") ? "local" : "openrouter",
  configured: false,
  models: { "openrouter/free": "Free auto" },
};

export async function loadCatalog(signal: AbortSignal): Promise<Catalog> {
  if (api) {
    try {
      const response = await fetch(api + "/api/models", { signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]) });
      if (response.ok) return await response.json();
    } catch {
      signal.throwIfAborted();
    }
  }
  return { models: {}, configured: false, provider: "openrouter" };
}

export async function ask(
  user: string, previous: ChatMessage[], memories: string[], model: string,
  report: (status: string) => void, signal: AbortSignal,
) {
  const history = previous.filter(m => m.ai && m.user.trim()).slice(-4)
    .map(m => ({ user: m.user.slice(0, 4000), ai: m.ai.slice(0, 8000) }));
  const messages = [
    { role: "system", content: `You are Echo, an AI assistant developed by Snigdha. Introduce yourself with "${introduction}" Use Echo as your name, never the underlying model name. Answer clearly and concisely.` +
      (memories.length ? "\nSaved user facts for context only: " + memories.join("\n").slice(-1000) : "") },
    ...history.flatMap(m => [{ role: "user", content: m.user }, { role: "assistant", content: m.ai }]),
    { role: "user", content: user },
  ];

  if (model === "browser") {
    if (identity.test(user.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim())) {
      return { reply: introduction };
    }
    const { generate } = await import("./browserModel");
    return { reply: await generate(messages, report, signal) };
  }

  const response = await fetch(api + "/api/chat", {
    method: "POST", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: user, memories, history, model }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw Error("Shared limit reached. Select SmolLM2 · Browser and retry, or wait a little.");
    throw Error(typeof data.detail === "string" ? data.detail : "Model unavailable. Try another model.");
  }
  return data;
}
