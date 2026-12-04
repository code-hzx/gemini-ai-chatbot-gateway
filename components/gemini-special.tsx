"use client";

import { createGateway, gateway } from "@ai-sdk/gateway";
import { experimental_useRealtime as useRealtime } from "@ai-sdk/react";
import { experimental_streamTranscribe as streamTranscribe } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type Props = { modelId: string; mode: string };
const field = "w-full rounded-md border border-input bg-background p-3 text-sm";

function endpoint(id: string) {
  return "/api/special?model=" + encodeURIComponent(id);
}

async function check(response: Response) {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "请求失败，请重新打开项目并确认登录状态。");
  }
  return response;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "请求失败，请重试。";
}

function VoiceChat({ modelId }: { modelId: string }) {
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const active = useRef(true);
  const mic = useRef<MediaStream | null>(null);
  const release = () => {
    mic.current?.getTracks().forEach(track => track.stop());
    mic.current = null;
  };
  const model = useMemo(() => gateway.experimental_realtime(modelId), [modelId]);
  const sessionConfig = useMemo(() => modelId.endsWith("extended-thinking")
    ? { providerOptions: { google: { thinkingConfig: { thinkingLevel: "LOW" } } } }
    : {}, [modelId]);
  const rt = useRealtime({ model, api: { token: endpoint(modelId) }, sessionConfig,
    onError: (e) => { release(); setError(message(e)); } });
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; release(); };
  }, []);
  useEffect(() => {
    if (rt.status === "error" || rt.status === "disconnected") release();
  }, [rt.status]);

  async function start() {
    setStarting(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      mic.current = stream;
      await rt.connect({ stream, capture: true });
    } catch (e) {
      release();
      if (active.current) setError(message(e));
    } finally {
      if (active.current) setStarting(false);
    }
  }
  const connected = rt.status === "connected";
  return <div className="grid gap-3">
    <Button type="button" disabled={starting || rt.status === "connecting" || rt.status === "closing"}
      onClick={() => { if (connected) { release(); rt.disconnect(); } else void start(); }}>
      {connected ? "结束语音对话" : starting || rt.status === "connecting" ? "正在连接…" : "开始语音对话"}
    </Button>
    <p role="status" className="text-sm">{connected ? "麦克风已开启，可以说话。" : error}</p>
    {rt.messages.map(m => <div key={m.id} className="whitespace-pre-wrap text-sm">
      {m.parts.map(p => p.type === "text" ? p.text : "").join("")}
    </div>)}
  </div>;
}

function LiveTranscript({ modelId }: { modelId: string }) {
  const [state, setState] = useState<"idle" | "starting" | "recording" | "finishing">("idle");
  const [committed, setCommitted] = useState("");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const session = useRef<{ abort: AbortController; stop: () => void } | null>(null);
  useEffect(() => () => { session.current?.abort.abort(); }, []);

  async function start() {
    if (session.current) return;
    const abort = new AbortController();
    const token = { abort, stop: () => {} };
    session.current = token;
    setState("starting"); setError(""); setCommitted(""); setPartial("");
    let mic: MediaStream | undefined;
    let context: AudioContext | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const release = () => { mic?.getTracks().forEach(track => track.stop()); };
    abort.signal.addEventListener("abort", release, { once: true });
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      abort.signal.throwIfAborted();
      context = new AudioContext({ sampleRate: 24000 });
      await context.resume();
      await context.audioWorklet.addModule("/gemini-pcm.js");
      const setup = await (await check(await fetch(endpoint(modelId), { method: "POST", signal: abort.signal }))).json();
      abort.signal.throwIfAborted();
      const recorder = new AudioWorkletNode(context, "gemini-microphone", { numberOfInputs: 1, numberOfOutputs: 0 });
      const source = context.createMediaStreamSource(mic);
      const audio = new ReadableStream<Uint8Array>({
        start(controller) {
          recorder.port.onmessage = ({ data }) => {
            if (data === "finished") { recorder.port.onmessage = null; controller.close(); }
            else if (data instanceof ArrayBuffer) controller.enqueue(new Uint8Array(data));
          };
        },
        cancel() { recorder.port.onmessage = null; release(); },
      });
      token.stop = () => {
        setState("finishing");
        source.disconnect();
        release();
        recorder.port.postMessage("finish");
        timeout = setTimeout(() => abort.abort(), 15000);
      };
      source.connect(recorder);
      const client = createGateway({ apiKey: setup.token });
      const result = streamTranscribe({ model: client.transcriptionModel(modelId), audio,
        inputAudioFormat: { type: "audio/pcm", rate: 24000 }, abortSignal: abort.signal });
      setState("recording");
      for await (const event of result.fullStream) {
        if (abort.signal.aborted) break;
        if (event.type === "transcript-delta") setPartial(v => v + event.delta);
        if (event.type === "transcript-partial") setPartial(event.text);
        if (event.type === "transcript-final") {
          setCommitted(v => v ? v + "\n" + event.text : event.text);
          setPartial("");
        }
        if (event.type === "error") throw event.error;
      }
      if (!abort.signal.aborted) {
        const text = await result.text;
        if (text) { setCommitted(text); setPartial(""); }
      }
    } catch (e) {
      if (!abort.signal.aborted) setError(message(e));
    } finally {
      clearTimeout(timeout); release();
      if (context && context.state !== "closed") await context.close().catch(() => {});
      session.current = null;
      if (!abort.signal.aborted || timeout) setState("idle");
    }
  }

  return <div className="grid gap-3">
    <Button type="button" disabled={state === "starting" || state === "finishing"}
      onClick={() => state === "recording" ? session.current?.stop() : void start()}>
      {{idle:"开始实时转写",starting:"正在连接…",recording:"结束转写",finishing:"正在完成…"}[state]}
    </Button>
    <p role="status" className="text-sm">{error || (state === "recording" ? "麦克风已开启，正在转写。" : "")}</p>
    <output className="whitespace-pre-wrap">{[committed,partial].filter(Boolean).join(" ")}</output>
  </div>;
}

function RequestForm({ modelId, mode }: Props) {
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const outputAudio = useRef("");
  useEffect(() => () => { pending.current?.abort(); URL.revokeObjectURL(outputAudio.current); }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    setError(""); setResult(""); setAudioUrl("");
    URL.revokeObjectURL(outputAudio.current);
    const abort = new AbortController();
    pending.current = abort;
    setBusy(true);
    try {
      const request: RequestInit = { method: "POST", signal: abort.signal };
      if (mode === "transcription") {
        if (!file || file.size > 4_000_000) throw new Error("请选择 4 MB 以内的音频。");
        const form = new FormData();
        form.set("audio", file); request.body = form;
      } else {
        request.headers = { "Content-Type": "application/json" };
        request.body = JSON.stringify({ text, question });
      }
      const response = await check(await fetch(endpoint(modelId), request));
      if (mode === "speech") {
        const blob = await response.blob();
        if (!abort.signal.aborted) {
          outputAudio.current = URL.createObjectURL(blob);
          setAudioUrl(outputAudio.current);
        }
      } else {
        setResult((await response.json()).text);
      }
    } catch (e) {
      if (!abort.signal.aborted) setError(message(e));
    } finally {
      pending.current = null;
      if (!abort.signal.aborted) setBusy(false);
    }
  }

  return <form className="grid gap-4" onSubmit={submit}>
    {mode === "transcription"
      ? <label className="grid gap-2 text-sm">音频文件（最多 4 MB）
          <input type="file" required accept="audio/*,.wav,.mp3,.m4a,.webm,.flac" className={field}
            onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </label>
      : <label className="grid gap-2 text-sm">{mode === "speech" ? "朗读文本" : "待判断的材料"}
          <textarea className={field} rows={4} value={text} required maxLength={mode === "speech" ? 1000 : 12000}
            onChange={e => setText(e.target.value)} />
        </label>}
    {mode === "decision" && <label className="grid gap-2 text-sm">是非问题
      <input className={field} value={question} required maxLength={1500}
        placeholder="材料是否满足你的条件？" onChange={e => setQuestion(e.target.value)} />
    </label>}
    <Button type="submit" disabled={busy}>{busy ? "正在处理…" : mode === "speech" ? "生成语音" : mode === "decision" ? "判断" : "转写音频"}</Button>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {audioUrl && <audio controls src={audioUrl} className="w-full" />}
    {result && <output className="whitespace-pre-wrap">{result}</output>}
  </form>;
}

export function GeminiSpecial({modelId,mode}: Props) {
  if (mode === "realtime") return <VoiceChat key={modelId} modelId={modelId} />;
  if (mode === "live-transcription") return <LiveTranscript key={modelId} modelId={modelId} />;
  return <RequestForm key={modelId} modelId={modelId} mode={mode} />;
}
