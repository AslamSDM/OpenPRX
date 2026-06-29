import type { FastifyInstance } from "fastify";
import {
  listConversations,
  getConversation,
  createConversation,
  updateConversation,
  deleteConversation,
  appendMessage,
  updateMessage,
} from "../db.js";

export function conversationRoutes(
  app: FastifyInstance,
  _: unknown,
  done: () => void
) {
  app.get("/conversations", async () => {
    return listConversations();
  });

  app.get("/conversations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const convo = await getConversation(id);
    if (!convo) return reply.status(404).send({ error: "not found" });
    return convo;
  });

  app.post("/conversations", async (req) => {
    const { id, title } = req.body as { id: string; title: string };
    await createConversation(id, title);
    return { ok: true };
  });

  app.patch("/conversations/:id", async (req) => {
    const { id } = req.params as { id: string };
    const { title } = req.body as { title: string };
    await updateConversation(id, title);
    return { ok: true };
  });

  app.delete("/conversations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    await deleteConversation(id);
    return { ok: true };
  });

  app.post("/conversations/:id/messages", async (req) => {
    const { id } = req.params as { id: string };
    const { id: msgId, ...rest } = req.body as {
      id: string;
      role: string;
      content?: string;
      mode?: string;
      sources?: unknown;
      steps?: unknown;
      attachments?: unknown;
    };
    await appendMessage({
      id: msgId,
      conversation_id: id,
      role: rest.role,
      content: rest.content ?? "",
      mode: rest.mode ?? null,
      sources: rest.sources ?? null,
      steps: rest.steps ?? null,
      attachments: rest.attachments ?? null,
    });
    return { ok: true };
  });

  app.patch("/conversations/:conversation_id/messages/:id", async (req) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
      content?: string;
      sources?: unknown;
      steps?: unknown;
    };
    await updateMessage(id, body);
    return { ok: true };
  });

  done();
}
