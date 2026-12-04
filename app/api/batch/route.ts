import { experimental_startBatch as startBatch, experimental_getBatchStatus as getBatchStatus, experimental_getBatchResults as getBatchResults } from "ai";
import { z } from "zod";
import { gateway } from "@/lib/gateway";
import { findGeminiModel } from "@/lib/gemini-catalog";

const submission = z.object({
  modelId: z.string(),
  requestId: z.uuid(),
  prompts: z.array(z.string().trim().min(1)).min(1).max(100),
});

export async function POST(req: Request) {
  const input = submission.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "请输入 1 至 100 条提示词。" }, { status: 400 });
  const { modelId, requestId, prompts } = input.data;
  const model = await findGeminiModel(modelId).catch(() => null);
  if (model === null) return Response.json({ error: "Gateway 模型目录暂时不可用。" }, { status: 503 });
  if (model?.kind !== "batch") return Response.json({ error: "请选择 Gemini 批处理模型。" }, { status: 400 });
  try {
    const { id, status } = await startBatch({
      provider: gateway,
      requests: prompts.map((prompt, index) => ({ type: "text", model: model.id, id: String(index + 1), prompt })),
      providerOptions: { gateway: { idempotencyKey: requestId } },
      abortSignal: req.signal,
    });
    return Response.json({ id, status });
  } catch {
    return Response.json({ error: "Gateway 未确认批处理已提交。请检查模型权限和额度后重试。" }, { status: 502 });
  }
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return Response.json({ error: "任务编号无效。" }, { status: 400 });
  const batch = { id, version: 2 as const, provider: gateway.experimental_batch().provider };
  try {
    const options = { provider: gateway, batch, maxRetries: 0, abortSignal: req.signal };
    const { status } = await getBatchStatus(options);
    const results: { id: string; text: string }[] = [];
    if (status !== "pending") {
      for await (const result of getBatchResults(options)) {
        const text = result.status === "succeeded"
          ? (result.type === "text" ? result.text : "")
          : (result.error?.message || result.status);
        results.push({ id: result.id, text });
      }
      results.sort((a, b) => Number(a.id) - Number(b.id));
    }
    return Response.json({ id, status, results }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "暂时无法读取这个 Gateway 任务，请稍后再查。" }, { status: 502 });
  }
}
