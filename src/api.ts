declare const __API_BASE__: string;
const BASE = typeof __API_BASE__ !== "undefined" ? __API_BASE__ : "";

export interface ApiSource {
  title: string;
  url: string;
  snippet: string;
}

export interface ApiModel {
  name: string;
  size?: number;
}

async function api(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${path} ${res.status}: ${text}`);
  }
  return res;
}

function settings() {
  try {
    return JSON.parse(localStorage.getItem("openperx.settings") ?? "{}");
  } catch {
    return {};
  }
}

// --- Models ---
export async function getModels(opts?: { ollamaUrl?: string }): Promise<ApiModel[]> {
  const url = opts?.ollamaUrl ?? settings().ollamaUrl ?? "";
  const qs = url ? `?ollamaUrl=${encodeURIComponent(url)}` : "";
  const res = await api(`/api/models${qs}`);
  return res.json();
}

export async function pullModel(
  model: string,
  onProgress: (fraction: number, status: string) => void,
  opts?: { ollamaUrl?: string }
): Promise<void> {
  const url = opts?.ollamaUrl ?? settings().ollamaUrl ?? "";
  const body: Record<string, unknown> = { model };
  if (url) body.ollamaUrl = url;
  const res = await fetch(`${BASE}/api/models/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`pull ${res.status}`);
  const reader = res.body!.getReader();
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
        const obj = JSON.parse(trimmed);
        const frac = obj.total ? (obj.completed ?? 0) / obj.total : -1;
        onProgress(frac, obj.status ?? "");
      }
    }
  }
  if (buf.trim()) {
    const obj = JSON.parse(buf.trim());
    const frac = obj.total ? (obj.completed ?? 0) / obj.total : -1;
    onProgress(frac, obj.status ?? "");
  }
}

// --- Chat ---
export type ChatMessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: ChatMessageContent;
}

export async function chat(
  model: string,
  messages: ChatMessage[],
  onToken: (token: string) => void,
  signal?: AbortSignal,
  opts?: { ollamaUrl?: string }
): Promise<void> {
  const url = opts?.ollamaUrl ?? settings().ollamaUrl ?? "";
  const body: Record<string, unknown> = { model, messages, stream: true };
  if (url) body.ollamaUrl = url;
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`chat ${res.status}`);
  const reader = res.body!.getReader();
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
        const obj = JSON.parse(trimmed);
        const token = obj.message?.content;
        if (token) onToken(token);
      }
    }
  }
  if (buf.trim()) {
    const obj = JSON.parse(buf.trim());
    const token = obj.message?.content;
    if (token) onToken(token);
  }
}

export async function complete(
  model: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
  opts?: { ollamaUrl?: string }
): Promise<string> {
  const url = opts?.ollamaUrl ?? settings().ollamaUrl ?? "";
  const body: Record<string, unknown> = { model, messages, stream: false };
  if (url) body.ollamaUrl = url;
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`complete ${res.status}`);
  const data = await res.json();
  return data.message?.content ?? "";
}

// --- Search ---
export async function search(
  query: string,
  max = 5,
  signal?: AbortSignal
): Promise<ApiSource[]> {
  const res = await api("/api/search", {
    method: "POST",
    body: JSON.stringify({ query, max }),
    signal,
  });
  return res.json();
}

// --- Scrape ---
export async function scrape(
  url: string,
  maxChars = 4000,
  signal?: AbortSignal
): Promise<string> {
  const res = await api("/api/scrape", {
    method: "POST",
    body: JSON.stringify({ url, maxChars }),
    signal,
  });
  return res.text();
}

// --- Conversations ---
export interface ConvoListItem {
  id: string;
  title: string;
  created_at: string;
}

export interface MsgRow {
  id: string;
  role: string;
  content: string;
  mode: string | null;
  sources: unknown;
  steps: unknown;
  attachments: unknown;
  created_at: string;
}

export interface ConvoDetail {
  id: string;
  title: string;
  created_at: string;
  messages: MsgRow[];
}

export async function listConversations(): Promise<ConvoListItem[]> {
  const res = await api("/api/conversations");
  return res.json();
}

export async function getConversation(
  id: string
): Promise<ConvoDetail | null> {
  const res = await api(`/api/conversations/${id}`);
  return res.json();
}

export async function createConversation(
  id: string,
  title: string
): Promise<void> {
  await api("/api/conversations", {
    method: "POST",
    body: JSON.stringify({ id, title }),
  });
}

export async function patchConversation(
  id: string,
  title: string
): Promise<void> {
  await api(`/api/conversations/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

export async function deleteConversation(id: string): Promise<void> {
  await api(`/api/conversations/${id}`, { method: "DELETE" });
}

export async function appendMessage(
  conversationId: string,
  msg: {
    id: string;
    role: string;
    content?: string;
    mode?: string;
    sources?: unknown;
    steps?: unknown;
    attachments?: unknown;
  }
): Promise<void> {
  await api(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify(msg),
  });
}

export async function patchMessage(
  conversationId: string,
  msgId: string,
  fields: { content?: string; sources?: unknown; steps?: unknown }
): Promise<void> {
  await api(
    `/api/conversations/${conversationId}/messages/${msgId}`,
    {
      method: "PATCH",
      body: JSON.stringify(fields),
    }
  );
}

// --- Documents ---
export interface DocUploadResult {
  id: string;
  name: string;
  chunks_count: number;
  truncated: boolean;
}

export interface DocRow {
  id: string;
  conversation_id: string | null;
  library: string;
  name: string;
  chunks_count: number;
  truncated: boolean;
  created_at: string;
}

export interface RetrieveResult {
  document_id: string;
  name: string;
  seq: number;
  text: string;
  score: number;
}

async function apiMultipart(path: string, form: FormData): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${path} ${res.status}: ${text}`);
  }
  return res;
}

export async function uploadDocument(
  file: File,
  opts: { conversationId?: string; library?: "conversation" | "global" }
): Promise<DocUploadResult> {
  const form = new FormData();
  form.append("file", file);
  if (opts.conversationId) form.append("conversationId", opts.conversationId);
  if (opts.library) form.append("library", opts.library);
  const res = await apiMultipart("/api/documents", form);
  return res.json();
}

export async function listDocuments(opts?: {
  conversationId?: string;
  library?: string;
}): Promise<DocRow[]> {
  const params = new URLSearchParams();
  if (opts?.conversationId) params.set("conversationId", opts.conversationId);
  if (opts?.library) params.set("library", opts.library);
  const qs = params.toString();
  const res = await api(`/api/documents${qs ? `?${qs}` : ""}`);
  return res.json();
}

export async function deleteDocument(id: string): Promise<void> {
  await api(`/api/documents/${id}`, { method: "DELETE" });
}

export async function transcribeAudio(blob: Blob): Promise<{ text: string }> {
  const form = new FormData();
  form.append("file", blob, "recording.webm");
  const res = await apiMultipart("/api/transcribe", form);
  return res.json();
}

export async function retrieveRelevant(
  query: string,
  opts?: { conversationId?: string; library?: string; topK?: number; signal?: AbortSignal }
): Promise<RetrieveResult[]> {
  const res = await api("/api/retrieve", {
    method: "POST",
    body: JSON.stringify({
      query,
      conversationId: opts?.conversationId,
      library: opts?.library,
      topK: opts?.topK ?? 5,
    }),
    signal: opts?.signal,
  });
  return res.json();
}

