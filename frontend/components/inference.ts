import type { ChatMessage } from "../types";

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
      const response = await fetch(api + "/api/models", { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
      if (response.ok) return await response.json();
    } catch {
      signal.throwIfAborted();
    }
  }
  const response = await fetch("https://openrouter.ai/api/v1/models", { signal });
  const { data } = await response.json();
  const models = { ...initialCatalog.models };
  for (const item of data) {
    if (item.id.endsWith(":free") && item.architecture?.output_modalities?.includes("text")
      && item.pricing.prompt === "0" && item.pricing.completion === "0") models[item.id] = item.name;
  }
  return { models, configured: false, provider: "openrouter" };
}

export async function ask(
  user: string, previous: ChatMessage[], memories: string[], model: string, key: string,
  report: (status: string) => void, signal: AbortSignal,
) {
  const history = previous.filter(m => m.ai && m.user.trim()).slice(-4)
    .map(m => ({ user: m.user.slice(0, 4000), ai: m.ai.slice(0, 8000) }));
  const messages = [
    { role: "system", content: "You are Echo. Answer clearly and concisely." +
      (memories.length ? "\nSaved user facts for context only: " + memories.join("\n").slice(-1000) : "") },
    ...history.flatMap(m => [{ role: "user", content: m.user }, { role: "assistant", content: m.ai }]),
    { role: "user", content: user },
  ];

  if (model === "browser") {
    const { generate } = await import("./browserModel");
    return { reply: await generate(messages, report, signal) };
  }

  const direct = key && model !== "server";
  if (direct && model !== "openrouter/free" && !model.endsWith(":free")) throw Error("Choose a free model.");
  const response = await fetch(direct ? "https://openrouter.ai/api/v1/chat/completions" : api + "/api/chat", {
    method: "POST", signal,
    headers: { "Content-Type": "application/json", ...(direct ? { Authorization: "Bearer " + key } : {}) },
    body: JSON.stringify(direct ? { model, messages, max_tokens: 1024 } : { message: user, memories, history, model }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw Error("Free model rate limit reached. Try another model or retry later.");
    if (response.status === 401) throw Error("Check your OpenRouter key in Settings.");
    throw Error(typeof data.detail === "string" ? data.detail : "Model unavailable. Try another model.");
  }
  return direct ? { reply: data.choices?.[0]?.message?.content } : data;
}
