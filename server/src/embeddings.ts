import { config } from "./config.js";

export async function embed(text: string): Promise<number[]> {
  const res = await fetch(`${config.ollamaUrl}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbedModel, prompt: text }),
  });
  if (!res.ok) throw new Error(`embed failed ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.embedding;
}

export async function embedMany(texts: string[]): Promise<number[][]> {
  const res = await fetch(`${config.ollamaUrl}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbedModel, input: texts }),
  });
  if (!res.ok) throw new Error(`embed failed ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!Array.isArray(data.embeddings)) {
    throw new Error("embed response did not contain embeddings array");
  }
  return data.embeddings;
}

export interface PullProgress {
  fraction: number;
  status: string;
}

export async function ensureEmbedModel(
  onProgress?: (p: PullProgress) => void
): Promise<void> {
  const tagsRes = await fetch(`${config.ollamaUrl}/api/tags`);
  if (!tagsRes.ok) throw new Error(`ollama tags failed ${tagsRes.status}`);
  const tags = await tagsRes.json();
  const modelNames = (tags.models ?? []).map((m: { name: string }) => m.name);
  if (modelNames.includes(config.ollamaEmbedModel)) return;

  const pullRes = await fetch(`${config.ollamaUrl}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.ollamaEmbedModel, stream: true }),
  });
  if (!pullRes.ok) throw new Error(`ollama pull failed ${pullRes.status}`);

  const reader = pullRes.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        try {
          const obj = JSON.parse(trimmed);
          const frac = obj.total ? (obj.completed ?? 0) / obj.total : -1;
          onProgress?.({ fraction: frac, status: obj.status ?? "" });
        } catch {
          /* ignore parse errors in stream */
        }
      }
    }
  }
  if (buf.trim()) {
    try {
      const obj = JSON.parse(buf.trim());
      const frac = obj.total ? (obj.completed ?? 0) / obj.total : -1;
      onProgress?.({ fraction: frac, status: obj.status ?? "" });
    } catch {
      /* ignore */
    }
  }
}

export function chunkText(text: string, chunkSize = 4000, overlap = 400): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = start + chunkSize;
    if (end >= text.length) {
      chunks.push(text.slice(start));
      break;
    }
    const slice = text.slice(start, end);
    const lastNewline = slice.lastIndexOf("\n");
    const lastSpace = slice.lastIndexOf(" ");
    let breakAt = lastNewline > chunkSize * 0.7 ? lastNewline : lastSpace;
    if (breakAt === -1) breakAt = chunkSize;
    chunks.push(slice.slice(0, breakAt));
    start = start + breakAt - overlap;
    if (start < 0) start = 0;
    if (start >= text.length) break;
  }
  return chunks;
}
