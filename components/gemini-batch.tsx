"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Result = { id: string; text: string };
type Batch = { id: string; status: "pending" | "completed" | "failed"; results?: Result[] };
const control = "rounded-md border border-border px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground";

export function GeminiBatch({ modelId }: { modelId: string }) {
  return <BatchForm key={modelId} modelId={modelId} />;
}

function BatchForm({ modelId }: { modelId: string }) {
  const [prompt, setPrompt] = useState("");
  const [batch, setBatch] = useState<Batch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef<{ modelId: string; prompt: string; id: string } | null>(null);
  const key = "gemini-batch:" + modelId;

  useEffect(() => {
    try {
      const id = window.localStorage.getItem(key);
      if (id) setBatch({ id, status: "pending" });
    } catch { /* Browsers that disable storage can still run batches. */ }
  }, [key]);

  const refresh = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/batch?id=" + encodeURIComponent(id), { cache: "no-store", signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!signal?.aborted) { setBatch(data); setError(""); }
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "无法读取任务。");
    }
  }, []);

  const pendingId = batch?.status === "pending" ? batch.id : null;
  useEffect(() => {
    if (!pendingId) return;
    const controller = new AbortController();
    void refresh(pendingId, controller.signal);
    const timer = window.setInterval(() => void refresh(pendingId, controller.signal), 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [pendingId, refresh]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || pendingId) return;
    setBusy(true);
    setError("");
    try {
      const prompts = prompt.split("\n").map((line) => line.trim()).filter(Boolean);
      if (!prompts.length || prompts.length > 100) throw new Error("每行一条提示词，每次可提交 1 至 100 条。");
      if (!submission.current || submission.current.prompt !== prompt) {
        submission.current = { modelId, prompt, id: crypto.randomUUID() };
      }
      const response = await fetch("/api/batch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId, prompts, requestId: submission.current.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      submission.current = null;
      try { window.localStorage.setItem(key, data.id); } catch { /* Session-only mode. */ }
      setBatch({ id: data.id, status: "pending" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid w-full gap-3">
      <form className="grid gap-3" onSubmit={submit}>
        <label className="text-sm font-medium" htmlFor="batch-prompts">批量提示词（每行一条）</label>
        <textarea id="batch-prompts" className={control + " min-h-28 w-full bg-background"} value={prompt}
          onChange={(event) => setPrompt(event.target.value)} disabled={Boolean(pendingId)} />
        <button className={control + " justify-self-start disabled:opacity-50"} disabled={busy || Boolean(pendingId) || !prompt.trim()}>
          {busy ? "正在提交…" : "提交批处理"}
        </button>
      </form>
      {batch && <div className="grid gap-2 text-sm">
        <p role="status">{batch.status === "pending" ? "任务处理中，每分钟更新一次。" : batch.status === "completed" ? "批处理已完成。" : "批处理结束，部分任务可能失败。"}</p>
        <p className="break-all font-mono text-xs text-muted-foreground">{batch.id}</p>
        {batch.results?.map((result) => <div key={result.id} className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">第 {result.id} 条</p><p className="mt-1 whitespace-pre-wrap break-words">{result.text}</p>
        </div>)}
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
