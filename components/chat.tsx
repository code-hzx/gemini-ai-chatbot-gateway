"use client";

import { useChat } from "@ai-sdk/react";
import type { FileUIPart, UIMessage } from "ai";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PaperclipIcon, PlusIcon, SendIcon, SquareIcon, XIcon } from "lucide-react";
import { Streamdown } from "streamdown";
import { GeminiBatch } from "@/components/gemini-batch";
import { GeminiSpecial } from "@/components/gemini-special";
import { ModelSelector } from "@/components/model-selector";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { DEFAULT_MODEL } from "@/lib/constants";
import { modelGroups, type DisplayModel } from "@/lib/display-model";
import { useAvailableModels } from "@/lib/hooks/use-available-models";

const prompts = {
  chat: "输入消息…",
  image: "描述你想生成或编辑的图像…",
  video: "描述你想生成的视频…",
  embedding: "输入要转换为向量的文本…",
};

const attachmentTypes: Record<string, string> = {
  image: "image/*",
  pdf: "application/pdf",
  audio: "audio/*",
  video: "video/*",
};

function MediaPart({ file }: { file: FileUIPart }) {
  const { mediaType, url, filename } = file;
  const safeUrl = url.startsWith("https://") || url.startsWith(`data:${mediaType};base64,`);
  const label = filename || "生成的文件";
  if (!safeUrl) return <span>{label}</span>;
  if (mediaType.startsWith("image/")) {
    // AI-generated images and local attachments have dynamic data URLs.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={filename || "Gemini 生成的图像"} className="max-h-96 max-w-full rounded-lg object-contain" />;
  }
  if (mediaType.startsWith("video/")) {
    return <video controls playsInline aria-label={label} src={url} className="max-h-96 max-w-full rounded-lg" />;
  }
  if (mediaType.startsWith("audio/")) {
    return <audio controls aria-label={label} src={url} className="max-w-full" />;
  }
  return <span className="text-sm">{label}</span>;
}

function ChatSession({ model, sessions }: { model: DisplayModel; sessions: Map<string, UIMessage[]> }) {
  const { messages, error, status, sendMessage, regenerate, stop, clearError, setMessages } = useChat({
    id: model.id,
    messages: sessions.get(model.id),
  });
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollPane = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const accepts = model.kind === "embedding" ? [] : model.input.map((type) => attachmentTypes[type]).filter(Boolean);
  const placeholder = prompts[model.kind as keyof typeof prompts];
  const opts = { body: { modelId: model.id } };

  useEffect(() => {
    sessions.set(model.id, messages);
    const pane = scrollPane.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [sessions, model.id, messages]);

  useEffect(() => () => { void stop(); }, [stop]);

  function removeAttachments() {
    setFiles(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || (!input.trim() && !files?.length)) return;
    const attachments = Array.from(files ?? []);
    if (attachments.some((file) => !accepts.some((mime) => mime === file.type || (mime.endsWith("/*") && file.type.startsWith(mime.slice(0, -1)))))) {
      setNotice("所选模型不支持此附件类型。");
      return;
    }
    const payloadBytes = new Blob([JSON.stringify(messages), input]).size +
      attachments.reduce((size, file) => size + Math.ceil(file.size / 3) * 4 + 256, 0);
    if (payloadBytes > 4_300_000) {
      setNotice("本次请求超过文件传输上限。请缩小附件，或新建会话以清除历史附件。");
      return;
    }

    setNotice("");
    clearError();
    const outgoing = { text: input.trim(), files: files ?? undefined };
    try {
      const pending = sendMessage(outgoing, opts);
      setInput("");
      removeAttachments();
      await pending;
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "发送失败。");
    }
  }

  function newChat() {
    void stop();
    clearError();
    setMessages([]);
    setInput("");
    removeAttachments();
    setNotice("");
  }

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-3 ${messages.length ? "" : "mx-auto w-full max-w-2xl justify-center"}`}>
      <div ref={scrollPane} className={messages.length ? "min-h-0 flex-1 overflow-y-auto" : "hidden"}>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-1 pb-2">
          {messages.map((message) => (
            <article key={message.id} aria-label={message.role === "user" ? "你的消息" : "Gemini 回复"}
              className={message.role === "user"
                ? "ml-auto max-w-[90%] space-y-2 break-words rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground"
                : "w-full space-y-2 break-words leading-relaxed"}>
              {message.parts.map((part, i) => {
                if (part.type === "file") return <MediaPart key={i} file={part} />;
                if (part.type !== "text") return null;
                return message.role === "assistant" ? (
                  <Streamdown key={i} isAnimating={status === "streaming" && message.id === messages.at(-1)?.id}>{part.text}</Streamdown>
                ) : <p key={i} className="whitespace-pre-wrap">{part.text}</p>;
              })}
            </article>
          ))}
          {busy && <p role="status" className="text-sm text-muted-foreground">正在生成…</p>}
        </div>
      </div>

      {(notice || error) && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <span className="break-words">{notice || error?.message}</span>
          {error && !notice && <Button variant="outline" size="sm" disabled={busy} onClick={() => { clearError(); void regenerate(opts); }}>重试</Button>}
        </div>
      )}
      <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-3 text-card-foreground">
        <textarea
          aria-label={placeholder} placeholder={placeholder} value={input} rows={2}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          className="block max-h-36 w-full resize-y rounded-md bg-transparent p-2 text-base placeholder:text-muted-foreground"
        />
        {files?.length ? (
          <div className="flex items-center gap-2 px-1 text-xs">
            <span className="truncate">{Array.from(files, (file) => file.name).join("、")}</span>
            <Button type="button" variant="ghost" size="icon" aria-label="移除附件" onClick={removeAttachments}><XIcon /></Button>
          </div>
        ) : null}
        <div className="mt-1 flex items-center gap-2">
          {accepts.length > 0 && <>
            <input ref={fileInput} type="file" multiple accept={accepts.join(",")} className="hidden"
              onChange={(event) => { setFiles(event.target.files); setNotice(""); }} />
            <Button type="button" variant="ghost" size="icon" aria-label="添加附件" title="添加附件" disabled={busy}
              onClick={() => fileInput.current?.click()}><PaperclipIcon /></Button>
          </>}
          {messages.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={newChat}><PlusIcon />新会话</Button>}
          {busy ? (
            <Button className="ml-auto" type="button" aria-label="停止生成" onClick={() => void stop()}><SquareIcon />停止</Button>
          ) : (
            <Button className="ml-auto" type="submit" disabled={!input.trim() && !files?.length}><SendIcon />发送</Button>
          )}
        </div>
      </form>
    </div>
  );
}

export function Chat({ modelId = DEFAULT_MODEL }: { modelId?: string }) {
  const { models, isLoading, error, retry } = useAvailableModels();
  const [requested, setRequested] = useState(modelId);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [sessions] = useState(() => new Map<string, UIMessage[]>());
  const selected = models.find((model) => model.id === requested) ??
    models.find((model) => model.id === DEFAULT_MODEL) ?? models[0];

  useEffect(() => {
    const sync = () => setRequested(new URLSearchParams(window.location.search).get("modelId") || DEFAULT_MODEL);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (response.ok || response.status === 401) {
        window.location.replace("/login");
        return;
      }
    } catch {
      // Keep the current chat accessible if the network is unavailable.
    }
    setLogoutError("退出失败，请重试。");
    setLoggingOut(false);
  }

  function choose(id: string) {
    setRequested(id);
    const url = new URL(window.location.href);
    url.searchParams.set("modelId", id);
    window.history.pushState(null, "", url);
  }

  return (
    <main className="mx-auto flex h-dvh w-full max-w-4xl flex-col gap-4 px-4 py-4 sm:gap-6 sm:px-8 sm:py-7">
      <header className="space-y-3 border-b border-border pb-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Gemini AI Chatbot</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button type="button" variant="outline" size="sm" disabled={loggingOut} onClick={logout}>
              {loggingOut ? "正在退出…" : "退出登录"}
            </Button>
          </div>
        </div>
        {logoutError && <p role="alert" className="text-sm text-destructive">{logoutError}</p>}
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ModelSelector models={models} value={selected.id} onChange={choose} />
            <a href={`https://vercel.com/ai-gateway/models/${selected.id}`} target="_blank" rel="noreferrer"
              className="text-xs text-muted-foreground underline underline-offset-4">模型与价格 ↗</a>
          </div>
        )}
      </header>
      {isLoading && <p role="status">正在从 AI Gateway 加载模型…</p>}
      {error && <div role="alert" className="flex items-center gap-3 text-sm">{error}<Button variant="outline" size="sm" onClick={retry}>重新加载</Button></div>}
      {selected && (selected.kind in prompts ? (
        <ChatSession key={selected.id} model={selected} sessions={sessions} />
      ) : (
        <div key={selected.id} className="min-h-0 flex-1 overflow-y-auto">
          <h2 className="mb-4 text-lg font-semibold">{modelGroups[selected.kind]}</h2>
          {selected.kind === "batch" ? <GeminiBatch modelId={selected.id} /> :
           selected.kind === "other" ? <p>此模型使用专用接口，请查看上方的模型详情。</p> :
           <GeminiSpecial modelId={selected.id} mode={selected.kind} />}
        </div>
      ))}
    </main>
  );
}
