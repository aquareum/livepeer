"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

function request(body: object, keepalive = false) {
  return fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
}

// Browser voices have names and locales but no standardized gender field.
const preferredVoices = ["Samantha", "Aria", "Jenny", "Ava", "Serena", "Sonia", "Zira", "Victoria", "Google UK English Female"];

function conversationalVoice(voices: SpeechSynthesisVoice[]) {
  const english = voices.filter(voice => /^en(?:-|_|$)/i.test(voice.lang));
  for (const name of preferredVoices) {
    const match = english.find(voice => voice.name.toLowerCase().includes(name.toLowerCase()));
    if (match) return match;
  }
  return english.find(voice => /female/i.test(voice.name)) ?? null;
}

export interface VoiceThread {
  id: string;
  deviceHistory: import("@livepeer/api-client/types").HistoryEntry[];
  history: { role: "user" | "assistant"; content: string }[];
  replace(conversation: import("@livepeer/api-client/types").Conversation): void;
  append(id: string, role: "user" | "agent", text: string): void;
}

export function VoiceButton({ signIn, thread }: { signIn?: (() => void) | undefined; thread?: VoiceThread | undefined }) {
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => {
    const stop = () => cleanup.current?.();
    window.addEventListener("pagehide", stop);
    return () => { window.removeEventListener("pagehide", stop); stop(); };
  }, []);
  useEffect(() => {
    if (!thread || window.location.hash !== "#start-voice") return;
    const pending = setTimeout(() => {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      void toggle();
    }, 0);
    return () => clearTimeout(pending);
  }, [thread?.id]);
  async function toggle() {
    if (cleanup.current) { cleanup.current(); return; }
    if (signIn) { signIn(); return; }
    if (!thread) {
      setActive(true);
      try {
        const reply = await request({ action: "startChat" });
        if (!reply.ok) throw new Error();
        const { id } = await reply.json();
        window.location.assign("/chat/" + encodeURIComponent(id) + "#start-voice");
      } catch { setActive(false); setStatus("Could not open voice chat."); }
      return;
    }
    let closed = false;
    let stream: MediaStream | undefined;
    let socket: WebSocket | undefined;
    let audio: AudioContext | undefined;
    let ticket: string | undefined;
    let generation = 0;
    let speaking: SpeechSynthesisUtterance | undefined;
    const history: {role: "user" | "assistant"; content: string}[] = [...thread.history];
    function interrupt() {
      generation++;
      if (speaking) { speaking = undefined; window.speechSynthesis.cancel(); }
    }
    const stop = () => {
      interrupt();
      closed = true;
      clearTimeout(timer);
      socket?.close();
      if (audio) void audio.close().catch(() => {});
      stream?.getTracks().forEach(track => track.stop());
      if (ticket) void request({ action: "close", ticket }, true).catch(() => {});
      ticket = undefined;
      cleanup.current = null;
      setActive(false);
      setStatus("");
    };
    const timer = setTimeout(() => { stop(); setStatus("Ten-minute call ended."); }, 600000);
    cleanup.current = stop;
    setActive(true);
    setStatus("Connecting microphone…");
    try {
      if (!("speechSynthesis" in window)) throw new Error("This browser does not support spoken replies.");
      window.speechSynthesis.getVoices(); // Start loading system voices before the first reply.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (closed) { stream.getTracks().forEach(track => track.stop()); return; }
      const opened = await request({ action: "open", ref: crypto.randomUUID() });
      if (!opened.ok) throw new Error("Voice session unavailable");
      const session = await opened.json();
      ticket = session.ticket;
      if (closed) { await request({ action: "close", ticket }); return; }
      audio = new AudioContext({ sampleRate: 24000 });
      await audio.audioWorklet.addModule("/voice-pcm.js");
      if (closed) return;
      const source = audio.createMediaStreamSource(stream);
      const capture = new AudioWorkletNode(audio, "voice-pcm");
      const mute = audio.createGain();
      mute.gain.value = 0;
      source.connect(capture).connect(mute).connect(audio.destination);
      const channel = new WebSocket("wss://" + location.host + "/api/voice/socket", ["realtime", "ticket." + ticket]);
      socket = channel;
      capture.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (closed || channel.readyState !== WebSocket.OPEN) return;
        if (channel.bufferedAmount > 96000) { stop(); setStatus("Audio connection is too slow."); return; }
        channel.send(JSON.stringify({ type: "input_audio_buffer.append", audio: btoa(String.fromCharCode(...new Uint8Array(data))) }));
      };
      channel.onopen = () => { void audio?.resume(); setStatus("Listening…"); };
      channel.onclose = () => { if (!closed) { stop(); setStatus("Voice call ended."); } };
      channel.onmessage = async event => {
        if (closed) return;
        const message = JSON.parse(event.data);
        if (message.type === "input_audio_buffer.speech_started") {
          interrupt();
          setStatus("Listening…");
        }
        if (message.type === "conversation.item.input_audio_transcription.completed" && message.transcript?.trim()) {
          interrupt();
          const turn = generation;
          const content = message.transcript.trim();
          history.push({ role: "user", content });
          const turnId = crypto.randomUUID();
          thread.append(turnId, "user", content);
          setStatus("Thinking…");
          try {
            const reply = await request({ action: "turn", ticket, conversationId: thread.id, turnId, history: thread.deviceHistory, messages: history.slice(-16) });
            if (closed || turn !== generation) return;
            if (!reply.ok) throw new Error("Could not get a voice reply.");
            const { answer, conversation } = await reply.json();
            if (closed || turn !== generation) return;
            if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty voice reply.");
            history.push({ role: "assistant", content: answer });
            if (conversation) thread.replace(conversation);
            else thread.append(turnId + "-reply", "agent", answer);
            setStatus("Speaking…");
            speaking = new SpeechSynthesisUtterance(answer);
            speaking.voice = conversationalVoice(window.speechSynthesis.getVoices());
            speaking.lang = speaking.voice?.lang ?? "en-US";
            speaking.rate = 0.98;
            speaking.onend = () => { if (!closed && turn === generation) { speaking = undefined; setStatus("Listening…"); } };
            speaking.onerror = () => { if (!closed && turn === generation) setStatus("Playback unavailable. Listening…"); };
            window.speechSynthesis.speak(speaking);
          } catch {
            if (!closed && turn === generation) setStatus("Reply failed. Speak to try again.");
          }
        }
        if (message.type === "conversation.item.input_audio_transcription.failed") {
          stop(); setStatus("Transcription failed. Try again.");
        }
      };
      channel.onerror = () => { if (!closed) { stop(); setStatus("Voice connection failed."); } };
    } catch (err) {
      if (!closed) { stop(); setStatus(err instanceof Error ? err.message : "Microphone unavailable"); }
    }
  }
  return <>
    {status && <span role="status" className="text-xs">{status}</span>}
    <button type="button" aria-label={active ? "Hang up voice call" : "Speak to chat"} aria-pressed={active} onClick={() => void toggle()}
      className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-hover">
      {active ? <Square size={18} /> : <Mic size={18} />}
    </button>
  </>;
}
