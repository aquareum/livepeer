"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

function request(body: object, keepalive = false) {
  return fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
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
    const handledCalls = new Set<string>();
    let turnId = "";
    let playbackEnd = 0;
    let playbackStart = 0;
    let playbackItem = "";
    const queued = new Set<AudioBufferSourceNode>();
    function interrupt() {
      generation++;
      if (queued.size && audio && playbackItem && socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "conversation.item.truncate", item_id: playbackItem, content_index: 0,
          audio_end_ms: Math.max(0, Math.floor((audio.currentTime - playbackStart) * 1000)) }));
      }
      for (const source of queued) source.stop();
      queued.clear();
      playbackEnd = 0;
      playbackItem = "";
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
      channel.onopen = () => {
        void audio?.resume();
        for (const line of thread.history.slice(-16)) {
          channel.send(JSON.stringify({ type: "conversation.item.create", item: {
            type: "message", role: line.role, content: [{ type: line.role === "user" ? "input_text" : "text", text: line.content.slice(0, 2000) }],
          }}));
        }
        setStatus("Listening...");
      };
      channel.onclose = () => { if (!closed) { stop(); setStatus("Voice call ended."); } };
      channel.onmessage = async event => {
        if (closed) return;
        const message = JSON.parse(event.data);
        if (message.type === "input_audio_buffer.speech_started") {
          interrupt();
          setStatus("Listening…");
        }
        if (message.type === "conversation.item.input_audio_transcription.completed" && message.transcript?.trim()) {
          const content = message.transcript.trim();
          const turn = generation;
          turnId = crypto.randomUUID();
          thread.append(turnId, "user", content);
          setStatus("Thinking...");
          try {
            const saved = await request({ action: "voiceLine", ticket, conversationId: thread.id,
              turnId, history: thread.deviceHistory, role: "user", text: content });
            if (!saved.ok) throw new Error();
            if (closed || turn !== generation) return;
            channel.send(JSON.stringify({ type: "response.create" }));
          } catch { if (!closed) setStatus("Could not save your voice turn."); }
        }
        if (message.type === "response.done") {
          for (const item of message.response?.output ?? []) {
            if (item.type !== "function_call" || item.name !== "generate_image" || !item.call_id || handledCalls.has(item.call_id)) continue;
            handledCalls.add(item.call_id);
            let submitted = false;
            try {
              const { prompt } = JSON.parse(item.arguments);
              const result = await request({ action: "generateImage", conversationId: thread.id, ticket, prompt });
              if (result.ok) {
                const { conversation } = await result.json();
                thread.replace(conversation);
                submitted = true;
              }
            } catch { /* The model receives the failed submission below. */ }
            if (closed || channel.readyState !== WebSocket.OPEN) return;
            channel.send(JSON.stringify({ type: "conversation.item.create", item: { type: "function_call_output",
              call_id: item.call_id, output: JSON.stringify({ submitted, destination: "current chat" }) } }));
            channel.send(JSON.stringify({ type: "response.create", response: { tool_choice: "none" } }));
          }
        }
        if (message.type === "response.audio.delta" && audio && message.delta) {
          const bytes = atob(message.delta);
          const buffer = audio.createBuffer(1, bytes.length / 2, 24000);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < samples.length; i++) {
            const value = bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8);
            samples[i] = ((value << 16) >> 16) / 32768;
          }
          const source = audio.createBufferSource();
          source.buffer = buffer;
          source.connect(audio.destination);
          const start = Math.max(audio.currentTime, playbackEnd);
          if (playbackItem !== message.item_id) { playbackItem = message.item_id; playbackStart = start; }
          playbackEnd = start + buffer.duration;
          queued.add(source);
          source.onended = () => { queued.delete(source); source.disconnect(); if (!closed && !queued.size) setStatus("Listening..."); };
          source.start(start);
          setStatus("Speaking...");
        }
        if (message.type === "response.audio_transcript.done" && message.transcript?.trim() && turnId) {
          const text = message.transcript.trim();
          thread.append(turnId + "-reply", "agent", text);
          const saved = await request({ action: "voiceLine", ticket, conversationId: thread.id, history: thread.deviceHistory, turnId, role: "agent", text });
          if (!saved.ok && !closed) setStatus("Could not save the spoken reply.");
        }
        if (message.type === "error") setStatus("Voice runner could not complete this turn.");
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
