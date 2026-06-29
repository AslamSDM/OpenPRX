import type { FastifyInstance } from "fastify";
import { config } from "../config.js";

export function ollamaRoutes(app: FastifyInstance, _: unknown, done: () => void) {
  async function proxy(url: string, path: string, init?: RequestInit) {
    try {
      return await fetch(`${url}${path}`, init);
    } catch (err) {
      throw Object.assign(new Error(`Cannot reach Ollama at ${url}${path}: ${(err as Error).message}`), { statusCode: 502 });
    }
  }

  app.get("/models", async (req, reply) => {
    try {
      const url = (req.query as { ollamaUrl?: string }).ollamaUrl ?? config.ollamaUrl;
      const res = await proxy(url, "/api/tags");
      if (!res.ok) {
        reply.status(res.status).send(await res.text());
        return;
      }
      const data = await res.json();
      reply.send(data.models ?? []);
      return;
    } catch (err: any) {
      reply.status(err.statusCode ?? 500).send(err.message);
      return;
    }
  });

  app.post("/models/pull", async (req, reply) => {
    try {
      const { model, ollamaUrl } = req.body as { model: string; ollamaUrl?: string };
      const url = ollamaUrl ?? config.ollamaUrl;
      const res = await proxy(url, "/api/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, stream: true }),
      });
      if (!res.ok) {
        reply.status(res.status).send(await res.text());
        return;
      }
      reply.raw.writeHead(200, {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      function cleanup() {
        reader.cancel().catch(() => {});
      }
      req.raw.on("close", cleanup);
      req.raw.on("aborted", cleanup);
      try {
        for (;;) {
          if (req.raw.destroyed || req.raw.closed) break;
          const { value, done } = await reader.read();
          if (done) break;
          if (req.raw.destroyed || req.raw.closed) break;
          reply.raw.write(decoder.decode(value, { stream: true }));
        }
        reply.raw.end();
      } finally {
        req.raw.off("close", cleanup);
        req.raw.off("aborted", cleanup);
        reader.cancel().catch(() => {});
      }
    } catch (err: any) {
      reply.status(err.statusCode ?? 500).send(err.message);
    }
  });

  app.post("/chat", async (req, reply) => {
    try {
      const { model, messages, stream, ollamaUrl } = req.body as {
        model: string;
        messages: { role: string; content: unknown }[];
        stream: boolean;
        ollamaUrl?: string;
      };
      const url = ollamaUrl ?? config.ollamaUrl;
      const ollamaStream = stream !== false;
      const ollamaMessages = messages.map((m) => ({
        role: m.role,
        content: normalizeContent(m.content),
        images: extractImages(m.content),
      }));
      const res = await proxy(url, "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: ollamaMessages, stream: ollamaStream }),
      });
      if (!res.ok) {
        reply.status(res.status).send(await res.text());
        return;
      }

      if (!ollamaStream) {
        const data = await res.json();
        reply.send(data);
        return;
      }

      reply.raw.writeHead(200, {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      function cleanup() {
        reader.cancel().catch(() => {});
      }
      req.raw.on("close", cleanup);
      req.raw.on("aborted", cleanup);
      try {
        for (;;) {
          if (req.raw.destroyed || req.raw.closed) break;
          const { value, done } = await reader.read();
          if (done) break;
          if (req.raw.destroyed || req.raw.closed) break;
          reply.raw.write(decoder.decode(value, { stream: true }));
        }
        reply.raw.end();
      } finally {
        req.raw.off("close", cleanup);
        req.raw.off("aborted", cleanup);
        reader.cancel().catch(() => {});
      }
    } catch (err: any) {
      reply.status(err.statusCode ?? 500).send(err.message);
    }
  });

  done();
}

function normalizeContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((p): p is { type: "text"; text: string } => p?.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n");
}

function extractImages(content: unknown): string[] | undefined {
  if (typeof content === "string") return undefined;
  if (!Array.isArray(content)) return undefined;
  const images: string[] = [];
  for (const part of content) {
    if (part?.type === "image_url" && part.image_url?.url) {
      images.push(stripDataUrlPrefix(part.image_url.url));
    }
  }
  return images.length ? images : undefined;
}

function stripDataUrlPrefix(url: string): string {
  const match = url.match(/^data:image\/[a-zA-Z0-9.+]+;base64,(.*)$/);
  return match ? match[1] : url;
}
