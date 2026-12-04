import { getGeminiModels } from "@/lib/gemini-catalog";

export async function GET() {
  try {
    return Response.json({ models: await getGeminiModels() });
  } catch {
    return Response.json({ error: "无法读取 Gateway 模型目录，请稍后重试。" }, { status: 503 });
  }
}
