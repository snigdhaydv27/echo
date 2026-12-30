import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2 } from "lucide-react";

export type VoiceOptions = { uri: string; rate: number; pitch: number; language: string };
export function savedVoice(): VoiceOptions {
  const defaults = { uri: "", rate: 1, pitch: 1, language: "" };
  try {
    const value = JSON.parse(localStorage.getItem("echo_voice") || "{}");
    return { ...defaults, ...value };
  } catch { return defaults; }
}

export function VoiceSettings({ options, change }: {
  options: VoiceOptions; change: (options: VoiceOptions) => void;
}) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const refresh = () => setVoices(synth.getVoices());
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => synth.removeEventListener("voiceschanged", refresh);
  }, []);
  function update(part: Partial<VoiceOptions>) {
    const next = { ...options, ...part };
    change(next);
    try { localStorage.setItem("echo_voice", JSON.stringify(next)); } catch {}
  }
  return <div className="voice-settings">
    <label>Reading voice
      <select value={options.uri} onChange={e => update({ uri: e.target.value })}>
        <option value="">Device default</option>
        {voices.map((v, i) => <option key={i} value={v.voiceURI}>{v.name} · {v.lang}</option>)}
      </select>
    </label>
    {(["rate", "pitch"] as const).map(key => <label key={key}>
      {key === "rate" ? "Speed" : "Pitch"} <span>{options[key].toFixed(1)}×</span>
      <input type="range" min="0.5" max="2" step="0.1" value={options[key]}
        onChange={e => update({ [key]: Number(e.target.value) })} />
    </label>)}
    <label>Dictation language
      <select value={options.language} onChange={e => update({ language: e.target.value })}>
        <option value="">Browser default</option>
        {["en-IN", "hi-IN", "en-US", "en-GB", "bn-IN", "es-ES", "fr-FR", "de-DE", "ja-JP"].map(lang =>
          <option key={lang} value={lang}>{new Intl.DisplayNames(["en"], { type: "language" }).of(lang)}</option>)}
      </select>
    </label>
    <p className="hint">Your browser may send speech or text to its voice service. Dictation fills the message box for review before sending.</p>
  </div>;
}

interface Recognition {
  lang: string;
  onresult: (event: {results: ArrayLike<ArrayLike<{ transcript: string }>>}) => void;
  onerror: (event: {error: string}) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}
type VoiceWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function useVoice(options: VoiceOptions, append: (text: string) => void) {
  const [reading, setReading] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const mic = useRef<Recognition | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  useEffect(() => {
    function cleanup() {
      const active = mic.current;
      mic.current = null;
      active?.abort();
      if (speech.current) {
        speech.current = null;
        window.speechSynthesis.cancel();
      }
    }
    window.addEventListener("pagehide", cleanup);
    return () => { window.removeEventListener("pagehide", cleanup); cleanup(); };
  }, []);

  function stopReading() {
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
    setReading(null);
  }

  function read(index: number, text: string) {
    stopReading();
    setNotice("");
    if (reading === index) return;
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      setNotice("Read aloud is unavailable in this browser.");
      return;
    }
    const voice = synth.getVoices().find(v => v.voiceURI === options.uri);
    // Short utterances avoid browser timeouts on long answers.
    const chunks = text.replace(/\s+/g, " ").trim().match(/.{1,160}(?:\s|$)|.{1,160}/gu) || [];
    function next() {
      const chunk = chunks.shift();
      if (!chunk) { stopReading(); return; }
      const part = new SpeechSynthesisUtterance(chunk);
      speech.current = part;
      if (voice) { part.voice = voice; part.lang = voice.lang; }
      part.rate = options.rate;
      part.pitch = options.pitch;
      part.onend = () => { if (speech.current === part) next(); };
      part.onerror = () => {
        if (speech.current !== part) return;
        stopReading();
        setNotice("Playback failed. Try a different reading voice in Settings.");
      };
      synth.speak(part);
    }
    setReading(index);
    next();
  }

  function dictate() {
    if (mic.current) { mic.current.stop(); return; }
    const browser = window as VoiceWindow;
    const Recognizer = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognizer) { setNotice("Dictation is unavailable here. Try Chrome or Safari."); return; }
    stopReading();
    setNotice("");
    try {
      const active = new Recognizer();
      mic.current = active;
      active.lang = options.language || navigator.language;
      active.onresult = e => {
        if (mic.current === active) append(Array.from(e.results, r => r[0].transcript).join(" ").trim());
      };
      active.onerror = e => {
        if (mic.current !== active) return;
        setNotice(e.error === "not-allowed" ? "Allow microphone access in your browser to dictate." :
          e.error === "no-speech" ? "No speech detected. Try again." : "Dictation failed. Check your microphone and connection.");
      };
      active.onend = () => {
        if (mic.current === active) { mic.current = null; setListening(false); }
      };
      setListening(true);
      active.start();
    } catch {
      mic.current = null;
      setListening(false);
      setNotice("Could not start the microphone.");
    }
  }

  return {
    listening, notice, stopReading,
    microphone: <button type="button" className="voice-button" aria-pressed={listening}
      aria-label={listening ? "Stop dictation" : "Dictate message"} title={listening ? "Stop dictation" : "Dictate message"}
      onClick={dictate}>{listening ? <Square size={16} fill="currentColor"/> : <Mic size={19}/>}</button>,
    playback: (index: number) => <button type="button" disabled={listening} className="voice-button"
      aria-label={reading === index ? "Stop reading" : "Read aloud"} title={reading === index ? "Stop reading" : "Read aloud"}
      onClick={e => read(index, e.currentTarget.closest(".answer")?.querySelector<HTMLElement>(".reply")?.innerText || "")}>
      {reading === index ? <Square size={15} fill="currentColor"/> : <Volume2 size={17}/>}
    </button>,
  };
}
