import { experimental_decide as decide, generateSpeech, transcribe } from "ai";
import { findGeminiModel } from "@/lib/gemini-catalog";
import { gateway } from "@/lib/gateway";

export const maxDuration = 60;

const noStore = { "Cache-Control": "private, no-store" };

function error(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: noStore });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return error("仅接受本站请求。", 403);
  const model = await findGeminiModel(url.searchParams.get("model")).catch(() => null);
  if (model === null) return error("暂时无法读取模型目录。", 503);
  if (!model) return error("模型不在 Gemini 目录中。", 400);

  try {
    if (model.kind === "realtime" || model.kind === "live-transcription") {
      const options = { model: model.id, expiresAfterSeconds: 60 };
      const { token, url: socketUrl } = model.kind === "live-transcription"
        ? await gateway.experimental_transcription.getToken(options)
        : await gateway.experimental_realtime.getToken({
            ...options,
            sessionConfig: model.id.endsWith("extended-thinking")
              ? { providerOptions: { google: { thinkingConfig: { thinkingLevel: "LOW" } } } }
              : {},
          });
      return Response.json({ token, url: socketUrl, tools: [] }, { headers: noStore });
    }

    if (model.kind === "transcription") {
      const form = await request.formData().catch(() => null);
      const file = form?.get("audio");
      if (!(file instanceof File) || !file.size || file.size > 4_000_000) {
        return error("请选择 4 MB 以内的音频文件。", 400);
      }
      const result = await transcribe({ model: gateway.transcriptionModel(model.id),
        audio: new Uint8Array(await file.arrayBuffer()), abortSignal: request.signal, maxRetries: 0 });
      return Response.json({ text: result.text }, { headers: noStore });
    }

    if (model.kind !== "speech" && model.kind !== "decision") return error("请选择对应模型的专用界面。", 400);
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > (model.kind === "speech" ? 1000 : 12000)) {
      return error("文本为空或超过输入长度。", 400);
    }
    if (model.kind === "speech") {
      const result = await generateSpeech({ model: gateway.speechModel(model.id), text,
        voice: "Kore", outputFormat: "wav", abortSignal: request.signal, maxRetries: 0 });
      return new Response(new Blob([Uint8Array.from(result.audio.uint8Array).buffer]), {
        headers: { ...noStore, "Content-Type": result.audio.mediaType },
      });
    }
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 1500) return error("请提供判断问题（最多 1500 字符）。", 400);
    const result = await decide({ model: gateway.decisionModel(model.id), state: text,
      questions: { check: { type: "boolean", instructions: question } },
      abortSignal: request.signal, maxRetries: 0 });
    return Response.json({ text: "模型判断为「是」的概率：" +
      (result.answers.check.probability * 100).toFixed(1) + "%" }, { headers: noStore });
  } catch {
    return error("Gateway 未完成请求。请检查该模型的可用额度、模型状态和输入格式。", 502);
  }
}
