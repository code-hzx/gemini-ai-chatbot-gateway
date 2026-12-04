import { useEffect, useState } from "react";
import type { DisplayModel } from "@/lib/display-model";

export function useAvailableModels() {
  const [models, setModels] = useState<DisplayModel[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/models", { signal: controller.signal });
        if (!response.ok) throw new Error("暂时无法加载模型目录。");
        const { models } = (await response.json()) as { models: DisplayModel[] };
        if (!models.length) throw new Error("Gateway 暂未返回 Gemini 模型。");
        setModels(models);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "无法加载模型目录。");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setError("");
    setIsLoading(true);
    setAttempt(attempt + 1);
  }

  return { models, error, isLoading, retry };
}
