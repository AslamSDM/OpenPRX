import type { FastifyInstance } from "fastify";
import { pipeline } from "stream/promises";
import { uid } from "../utils.js";
import {
  createDocument,
  listDocuments,
  getDocument,
  deleteDocument,
} from "../db.js";
import { embedMany, ensureEmbedModel, chunkText } from "../embeddings.js";
import {
  ensureCollection,
  upsertChunks,
  deleteByDocument,
  searchChunks,
  type UpsertPoint,
} from "../qdrant.js";

const CHUNK_SIZE = 4000;
const CHUNK_OVERLAP = 400;

function parseMultipartForm(stream: NodeJS.ReadableStream): Promise<{
  file: Buffer;
  filename: string;
  conversationId: string | null;
  library: string;
}> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", () => {
      const raw = Buffer.concat(chunks);
      const boundaryMatch = raw.toString("binary").match(/--([^\r\n]+)/);
      if (!boundaryMatch) return reject(new Error("no multipart boundary"));
      const boundary = boundaryMatch[1];
      const parts = raw.toString("binary").split(`--${boundary}`);
      let fileBuffer: Buffer | null = null;
      let filename = "document.pdf";
      let conversationId: string | null = null;
      let library = "conversation";
      for (const part of parts) {
        const headerEnd = part.indexOf("\r\n\r\n");
        if (headerEnd === -1) continue;
        const headers = part.slice(0, headerEnd);
        const body = part.slice(headerEnd + 4);
        if (headers.includes("filename=")) {
          const nameMatch = headers.match(/filename="([^"]+)"/);
          if (nameMatch) filename = nameMatch[1];
          fileBuffer = Buffer.from(body.replace(/\r\n$/, ""), "binary");
        } else if (headers.includes("name=\"conversationId\"")) {
          conversationId = body.replace(/\r\n$/, "").trim() || null;
        } else if (headers.includes("name=\"library\"")) {
          library = body.replace(/\r\n$/, "").trim() || "conversation";
        }
      }
      if (!fileBuffer) return reject(new Error("no file in multipart"));
      resolve({ file: fileBuffer, filename, conversationId, library });
    });
    stream.on("error", reject);
  });
}

export function documentsRoutes(
  app: FastifyInstance,
  _: unknown,
  done: () => void
) {
  app.post("/documents", async (req, reply) => {
    let file: Buffer;
    let filename: string;
    let conversationId: string | null;
    let library: string;

    const contentType = req.headers["content-type"] ?? "";
    if (contentType.includes("multipart/form-data")) {
      const parsed = await parseMultipartForm(req.raw);
      file = parsed.file;
      filename = parsed.filename;
      conversationId = parsed.conversationId;
      library = parsed.library;
    } else {
      return reply.status(400).send({ error: "multipart required" });
    }

    if (!file.length) return reply.status(400).send({ error: "empty file" });

    let pdfText: string;
    let truncated = false;
    try {
      const pdfParse = (await import("pdf-parse")).default;
      const parsed = await pdfParse(file);
      pdfText = parsed.text;
      if (parsed.text.length > CHUNK_SIZE * 20) {
        pdfText = pdfText.slice(0, CHUNK_SIZE * 20);
        truncated = true;
      }
    } catch (e) {
      return reply.status(400).send({ error: `pdf parse failed: ${e}` });
    }

    await ensureEmbedModel();
    await ensureCollection();

    const textChunks = chunkText(pdfText, CHUNK_SIZE, CHUNK_OVERLAP);
    const vectors = await embedMany(textChunks);

    const docId = uid();
    const now = Date.now();
    const points: UpsertPoint[] = vectors.map((vector, i) => ({
      id: `${docId}_${i}`,
      vector,
      payload: {
        document_id: docId,
        conversation_id: conversationId,
        library,
        name: filename,
        seq: i,
        text: textChunks[i],
      },
    }));

    await upsertChunks(points);
    await createDocument({
      id: docId,
      conversationId,
      library,
      name: filename,
      chunksCount: textChunks.length,
      truncated,
    });

    return {
      id: docId,
      name: filename,
      chunks_count: textChunks.length,
      truncated,
    };
  });

  app.get<{ Querystring: { conversationId?: string; library?: string } }>(
    "/documents",
    async (req) => {
      const { conversationId, library } = req.query;
      return listDocuments({ conversationId, library });
    }
  );

  app.get<{ Params: { id: string } }>("/documents/:id", async (req, reply) => {
    const doc = await getDocument(req.params.id);
    if (!doc) return reply.status(404).send({ error: "not found" });
    return doc;
  });

  app.delete<{ Params: { id: string } }>(
    "/documents/:id",
    async (req, reply) => {
      const doc = await getDocument(req.params.id);
      if (!doc) return reply.status(404).send({ error: "not found" });
      await deleteByDocument(req.params.id);
      await deleteDocument(req.params.id);
      return { ok: true };
    }
  );

  app.post<{
    Body: {
      query: string;
      conversationId?: string;
      library?: string;
      topK?: number;
    };
  }>("/retrieve", async (req, reply) => {
    const { query, conversationId, library, topK = 5 } = req.body;
    if (!query?.trim()) return reply.status(400).send({ error: "query required" });

    await ensureEmbedModel();
    await ensureCollection();

    const [vector] = await embedMany([query]);

    const filter: { conversationId?: string | null; library?: string } = {};
    if (conversationId !== undefined) filter.conversationId = conversationId;
    if (library !== undefined) filter.library = library;

    const results = await searchChunks(vector, filter, topK);
    return results.map((r) => ({
      document_id: r.documentId,
      name: r.name,
      seq: r.seq,
      text: r.text,
      score: r.score,
    }));
  });

  done();
}
