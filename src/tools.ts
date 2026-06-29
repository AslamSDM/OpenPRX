import { search, scrape } from "./api";
import type { Source } from "./types";
import { retrieveRelevant as apiRetrieve } from "./api";

export function webSearch(query: string, max = 5, signal?: AbortSignal): Promise<Source[]> {
  return search(query, max, signal);
}

export function fetchPage(url: string, maxChars = 4000, signal?: AbortSignal): Promise<string> {
  return scrape(url, maxChars, signal);
}

export interface DocChunk {
  documentId: string;
  name: string;
  seq: number;
  text: string;
  score: number;
}

export interface RetrieveOptions {
  conversationId?: string;
  library?: string;
  topK?: number;
  signal?: AbortSignal;
}

export async function retrieveRelevant(
  query: string,
  opts: RetrieveOptions = {}
): Promise<DocChunk[]> {
  const results = await apiRetrieve(query, opts);
  return results.map((r) => ({
    documentId: r.document_id,
    name: r.name,
    seq: r.seq,
    text: r.text,
    score: r.score,
  }));
}
