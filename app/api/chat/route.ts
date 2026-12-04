import {
  convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse,
  embed, streamText, toUIMessageStream, validateUIMessages, type UIMessage,
} from "ai";
import { DEFAULT_MODEL } from "@/lib/constants";
import { findGeminiModel } from "@/lib/gemini-catalog";
import { gateway } from "@/lib/gateway";

export const maxDuration = 300;

function problem(message: string, status: number) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function inferenceError(error: unknown) {
  const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
  if (status === 402) return "当前 Gateway 额度无法调用此模型。可在模型列表选择 Gemini 2.5 Flash-Lite。";
  if (status === 429) return "Gateway 已达到请求限额，请稍后重试。";
  return "Gemini 调用未完成，请检查当前模型的额度、输入格式或稍后重试。";
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.messages)) return problem("请提供聊天消息。", 400);
  const model = await findGeminiModel(body.modelId ?? DEFAULT_MODEL).catch(() => null);
  if (model === null) return problem("Gateway 模型目录暂时不可用。", 503);
  if (!model) return problem("Gateway 中没有这个 Gemini 模型。", 400);
  if (!["chat", "image", "video", "embedding"].includes(model.kind)) return problem("请通过此模型的专用面板运行。", 400);

  let messages: UIMessage[];
  try {
    messages = await validateUIMessages({ messages: body.messages });
  } catch {
    return problem("聊天消息格式无效。", 400);
  }
  const latest = messages.at(-1);
  if (!latest || latest.role !== "user") return problem("最后一条消息需要来自用户。", 400);
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "file") continue;
      if (!part.url.startsWith("data:" + part.mediaType + ";base64,")) return problem("请直接上传文件。", 400);
      const inputType = part.mediaType === "application/pdf" ? "pdf" : part.mediaType.split("/")[0];
      if (message.role === "user" && !model.input.includes(inputType)) return problem("当前模型不支持该附件类型。", 400);
    }
  }

  if (model.kind === "embedding") {
    const text = latest.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim();
    if (!text) return problem("请输入要生成向量的文字。", 400);
    const stream = createUIMessageStream({
      async execute({ writer }) {
        writer.write({ type: "start" });
        const { embedding } = await embed({ model: gateway.embeddingModel(model.id), value: text, abortSignal: req.signal, maxRetries: 0 });
        writer.write({ type: "text-start", id: "vector" });
        writer.write({ type: "text-delta", id: "vector", delta: embedding.length + " 维向量\n\n```json\n" + JSON.stringify(embedding) + "\n```" });
        writer.write({ type: "text-end", id: "vector" });
        writer.write({ type: "finish" });
      },
      onError: inferenceError,
    });
    return createUIMessageStreamResponse({ stream });
  }

  const result = streamText({
    model: gateway(model.id),
    messages: await convertToModelMessages(messages),
    abortSignal: req.signal,
    maxRetries: 0,
    ...(model.kind === "video" && {
      providerOptions: {
        google: {
          responseModalities: ["text", "video"],
          ...(model.id === "google/gemini-omni-1.2-flash" && {
            responseFormat: [{ type: "video", resolution: "360p", duration: "3s" }],
          }),
        },
      },
    }),
  });
  return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream, onError: inferenceError }) });
}
