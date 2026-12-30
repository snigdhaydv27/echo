import { env, pipeline } from "@huggingface/transformers";

env.allowLocalModels = false;
function load(report: (s: string) => void) {
  return pipeline("text-generation", "onnx-community/SmolLM2-360M-Instruct-ONNX", {
    dtype: "q4", device: "wasm",
    progress_callback: event => {
      if (event.status === "progress" && event.file.endsWith(".onnx")) {
        report("Loading browser model · " + Math.round(event.progress) + "%");
      }
    },
  });
}

let instance: ReturnType<typeof load> | undefined;
export async function generate(messages: { role: string; content: string }[], report: (s: string) => void, signal: AbortSignal) {
  report("Loading browser model…");
  instance ??= load(report).catch(() => {
    instance = undefined;
    throw Error("Could not load the browser model. Check your connection or choose OpenRouter.");
  });
  const generator = await instance;
  signal.throwIfAborted();
  report("Writing on this device…");
  const result = await generator([messages[0], ...messages.slice(1).slice(-3)], {
    max_new_tokens: 192, do_sample: false, return_full_text: false,
  });
  const first = result[0];
  const output = (Array.isArray(first) ? first[0] : first).generated_text;
  return typeof output === "string" ? output : output.at(-1)?.content;
}
