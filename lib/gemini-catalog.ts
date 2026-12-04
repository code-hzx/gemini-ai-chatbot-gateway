import { z } from "zod";

const entry = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  tags: z.array(z.string()).nullish(),
  modalities: z.object({ input: z.array(z.string()), output: z.array(z.string()) }),
});

export type GeminiKind = "chat" | "image" | "video" | "batch" | "speech" | "transcription" | "live-transcription" | "realtime" | "embedding" | "decision" | "other";
export type GeminiModel = {
  id: string;
  name: string;
  kind: GeminiKind;
  input: string[];
  output: string[];
};

function kind(model: z.infer<typeof entry>): GeminiKind {
  switch (model.type) {
    case "language":
      if (model.id.endsWith("-batch")) return "batch";
      if (model.modalities.output.includes("video")) return "video";
      if (model.modalities.output.includes("image")) return "image";
      return "chat";
    case "evaluation":
      return "decision";
    case "transcription":
      return model.tags?.includes("websocket-transcription") ? "live-transcription" : "transcription";
    case "embedding":
    case "realtime":
    case "speech":
      return model.type;
    default:
      return "other";
  }
}

const isGeminiId = (id: unknown): id is string =>
  typeof id === "string" && /^google\/gemini-[a-z0-9][a-z0-9._-]*$/.test(id);

export async function getGeminiModels(): Promise<GeminiModel[]> {
  const response = await fetch("https://ai-gateway.vercel.sh/v1/models", {
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("无法读取 Gateway 模型目录");
  const data = z.object({ data: z.array(z.object({ id: z.string() }).passthrough()) }).parse(await response.json());
  const models = data.data.filter((item) => isGeminiId(item.id)).map((item) => {
    const model = entry.parse(item);
    return { id: model.id, name: model.name, kind: kind(model), ...model.modalities };
  });
  if (!models.length) throw new Error("Gateway 模型目录暂时为空");
  return models;
}

export async function findGeminiModel(id: unknown): Promise<GeminiModel | undefined> {
  if (!isGeminiId(id)) return undefined;
  return (await getGeminiModels()).find((model) => model.id === id);
}
