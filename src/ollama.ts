import { getModels, pullModel as apiPull, chat as apiChat, complete as apiComplete, type ChatMessage } from "./api";
import { loadSettings } from "./settings";

export type { ChatMessage };

export async function isReady(ollamaUrl?: string): Promise<boolean> {
  try {
    const url = ollamaUrl ?? loadSettings().ollamaUrl;
    const models = await getModels({ ollamaUrl: url });
    return Array.isArray(models);
  } catch {
    return false;
  }
}

const EMBED_MODELS = ["nomic-embed-text", "embed", "bge-m3", "mxbai-embed-large", "e5-mistral"];

export async function listModels(): Promise<string[]> {
  const settings = loadSettings();
  const models = await getModels({ ollamaUrl: settings.ollamaUrl });
  return models
    .map((m) => m.name)
    .filter((name) => !EMBED_MODELS.some((e) => name.toLowerCase().includes(e)));
}

export function pullModel(
  model: string,
  onProgress: (fraction: number, status: string) => void
): Promise<void> {
  const settings = loadSettings();
  return apiPull(model, onProgress, { ollamaUrl: settings.ollamaUrl });
}

export function complete(
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal
): Promise<string> {
  const settings = loadSettings();
  return apiComplete(model || settings.defaultModel, messages, signal, { ollamaUrl: settings.ollamaUrl });
}

export function chat(
  model: string,
  messages: ChatMessage[],
  onToken: (token: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const settings = loadSettings();
  return apiChat(model || settings.defaultModel, messages, onToken, signal, { ollamaUrl: settings.ollamaUrl });
}
