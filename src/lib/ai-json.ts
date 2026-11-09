import { generate, extractJson, type AiResult, type TaskKind } from "@/lib/ai";
import { localEngineJson } from "@/lib/local-json";

export async function generateJson<T>(options: {
  task: TaskKind;
  payload: Record<string, unknown>;
  system?: string;
  maxTokens?: number;
}): Promise<{ data: T | null; result: AiResult }> {
  const payload = { ...options.payload, format: "json" };
  const result = await generate({
    task: options.task,
    input: JSON.stringify(payload),
    system: options.system,
    maxTokens: options.maxTokens,
  });
  if (result.provider === "local-engine") {
    try {
      return { data: JSON.parse(localEngineJson(options.task, payload)) as T, result };
    } catch {
      return { data: null, result };
    }
  }
  return { data: extractJson<T>(result.text), result };
}
