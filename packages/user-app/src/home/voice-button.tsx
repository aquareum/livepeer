"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

function request(body: object, keepalive = false) {
  return fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
}

export function VoiceButton({ signIn }: { signIn?: (() => void) | undefined }) {
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);
  const [caption, setCaption] = useState("");
  useEffect(() => {
    const stop = () => cleanup.current?.();
    window.addEventListener("pagehide", stop);
    return () => { window.removeEventListener("pagehide", stop); stop(); };
  }, []);
  async function toggle() {
    if (cleanup.current) { cleanup.current(); return; }
    if (signIn) { signIn(); return; }
    let closed = false;
    let stream: MediaStream | undefined;
    let peer: RTCPeerConnection | undefined;
    let ticket: string | undefined;
    let generation = 0;
    let speaking: SpeechSynthesisUtterance | undefined;
    const history: {role: "user" | "assistant"; content: string}[] = [];
    function interrupt() {
      generation++;
      if (speaking) { speaking = undefined; window.speechSynthesis.cancel(); }
    }
    const stop = () => {
      interrupt();
      closed = true;
      clearTimeout(timer);
      peer?.close();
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
      setCaption("");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (closed) { stream.getTracks().forEach(track => track.stop()); return; }
      const opened = await request({ action: "open", ref: crypto.randomUUID() });
      if (!opened.ok) throw new Error("Voice session unavailable");
      const session = await opened.json();
      ticket = session.ticket;
      if (closed) { await request({ action: "close", ticket }); return; }
      const pc = new RTCPeerConnection({ iceServers: session.iceServers });
      peer = pc;
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      const channel = pc.createDataChannel("oai-events");
      channel.onopen = () => setStatus("Listening…");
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
          setCaption(content);
          setStatus("Thinking…");
          try {
            const reply = await request({ action: "turn", ticket, messages: history.slice(-16) });
            if (closed || turn !== generation) return;
            if (!reply.ok) throw new Error("Could not get a voice reply.");
            const { answer } = await reply.json();
            if (closed || turn !== generation) return;
            if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty voice reply.");
            history.push({ role: "assistant", content: answer });
            setCaption(answer);
            setStatus("Speaking…");
            speaking = new SpeechSynthesisUtterance(answer);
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
      pc.onconnectionstatechange = () => {
        if (!closed && pc.connectionState === "failed") { stop(); setStatus("Voice connection failed."); }
      };
      await pc.setLocalDescription(await pc.createOffer());
      if (pc.iceGatheringState !== "complete") await new Promise<void>(resolve => {
        const timeout = setTimeout(resolve, 3000);
        pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(timeout); resolve(); } };
      });
      if (closed) return;
      const answer = await request({ action: "offer", ticket, sdp: pc.localDescription?.sdp });
      if (!answer.ok) throw new Error("Voice connection unavailable");
      if (!closed) await pc.setRemoteDescription({ type: "answer", sdp: await answer.text() });
    } catch (err) {
      if (!closed) { stop(); setStatus(err instanceof Error ? err.message : "Microphone unavailable"); }
    }
  }
  return <>
    {caption && <span title={caption} className="max-w-44 truncate text-xs">{caption}</span>}
    {status && <span role="status" className="text-xs">{status}</span>}
    <button type="button" aria-label={active ? "Hang up voice call" : "Speak to chat"} aria-pressed={active} onClick={() => void toggle()}
      className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-hover">
      {active ? <Square size={18} /> : <Mic size={18} />}
    </button>
  </>;
}
