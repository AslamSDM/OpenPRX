import { config } from "./config.js";

const VECTOR_SIZE = 768;
const COLLECTION = "openperx_chunks";

async function qdrant(path: string, init?: RequestInit) {
  const res = await fetch(`${config.qdrantUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`qdrant ${res.status}: ${text}`);
  }
  return res.json();
}

export interface ChunkPoint {
  id: string;
  documentId: string;
  conversationId: string | null;
  library: string;
  name: string;
  seq: number;
  text: string;
  score?: number;
}

export async function ensureCollection(): Promise<void> {
  try {
    await qdrant(`/collections/${COLLECTION}`);
    return;
  } catch {
    // collection doesn't exist — create it
  }
  await qdrant(`/collections/${COLLECTION}`, {
    method: "PUT",
    body: JSON.stringify({
      vectors: {
        size: VECTOR_SIZE,
        distance: "Cosine",
      },
      sparse_vectors: {},
    }),
  });
  await qdrant(`/collections/${COLLECTION}/points/index`, {
    method: "PUT",
    body: JSON.stringify({
      field_name: "document_id",
      field_type: "keyword",
      on_disk: true,
    }),
  });
  await qdrant(`/collections/${COLLECTION}/points/index`, {
    method: "PUT",
    body: JSON.stringify({
      field_name: "conversation_id",
      field_type: "keyword",
      on_disk: true,
    }),
  });
}

export interface UpsertPoint {
  id: string;
  vector: number[];
  payload: {
    document_id: string;
    conversation_id: string | null;
    library: string;
    name: string;
    seq: number;
    text: string;
  };
}

export async function upsertChunks(chunks: UpsertPoint[]): Promise<void> {
  await qdrant(`/collections/${COLLECTION}/points`, {
    method: "PUT",
    body: JSON.stringify({
      points: chunks.map((c) => ({
        id: c.id,
        vector: c.vector,
        payload: c.payload,
      })),
    }),
  });
}

export interface SearchResult {
  id: string;
  documentId: string;
  conversationId: string | null;
  library: string;
  name: string;
  seq: number;
  text: string;
  score: number;
}

export async function searchChunks(
  vector: number[],
  filter: {
    conversationId?: string | null;
    library?: string;
  },
  topK = 5
): Promise<SearchResult[]> {
  const filterBody: Record<string, unknown>[] = [];
  if (filter.conversationId !== undefined) {
    filterBody.push({
      key: "conversation_id",
      match: { value: filter.conversationId },
    });
  }
  if (filter.library !== undefined) {
    filterBody.push({ key: "library", match: { value: filter.library } });
  }

  const data = await qdrant(`/collections/${COLLECTION}/points/search`, {
    method: "POST",
    body: JSON.stringify({
      vector,
      limit: topK,
      filter: filterBody.length > 0 ? { must: filterBody } : undefined,
      with_payload: true,
    }),
  });

  return (data.result ?? []).map((p: Record<string, unknown>) => ({
    id: p.id as string,
    documentId: (p.payload as Record<string, unknown>).document_id as string,
    conversationId: (p.payload as Record<string, unknown>).conversation_id as string | null,
    library: (p.payload as Record<string, unknown>).library as string,
    name: (p.payload as Record<string, unknown>).name as string,
    seq: (p.payload as Record<string, unknown>).seq as number,
    text: (p.payload as Record<string, unknown>).text as string,
    score: p.score as number,
  }));
}

export async function deleteByDocument(documentId: string): Promise<void> {
  await qdrant(`/collections/${COLLECTION}/points/delete`, {
    method: "POST",
    body: JSON.stringify({
      filter: {
        must: [{ key: "document_id", match: { value: documentId } }],
      },
    }),
  });
}
