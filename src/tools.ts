import { search, scrape } from "./api";
import type { Source } from "./types";
import { retrieveRelevant as apiRetrieve } from "./api";

export function webSearch(query: string, max = 5): Promise<Source[]> {
  return search(query, max);
}

export function fetchPage(url: string, maxChars = 4000): Promise<string> {
  return scrape(url, maxChars);
}

export interface DocChunk {
  documentId: string;
  name: string;
  seq: number;
  text: string;
  score: number;
}

export async function retrieveRelevant(
  query: string,
  conversationId?: string,
  topK = 5
): Promise<DocChunk[]> {
  const results = await apiRetrieve(query, { conversationId, topK });
  return results.map((r) => ({
    documentId: r.document_id,
    name: r.name,
    seq: r.seq,
    text: r.text,
    score: r.score,
  }));
}
