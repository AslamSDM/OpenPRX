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

  app.post<{ Body: { id: string; title: string } }>("/conversations", async (req) => {
    const { id, title } = req.body;
    if (!id || typeof id !== "string") throw new Error("id is required");
    if (typeof title !== "string") throw new Error("title is required");
    await createConversation(id, title);
    return { ok: true };
  });

  app.patch<{ Params: { id: string }; Body: { title: string } }>("/conversations/:id", async (req) => {
    const { id } = req.params;
    const { title } = req.body;
    if (typeof title !== "string") throw new Error("title is required");
    await updateConversation(id, title);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/conversations/:id", async (req, reply) => {
    const { id } = req.params;
    await deleteConversation(id);
    return { ok: true };
  });

  app.post<{
    Params: { id: string };
    Body: {
      id: string;
      role: string;
      content?: string;
      mode?: string;
      sources?: unknown;
      steps?: unknown;
      attachments?: unknown;
    };
  }>("/conversations/:id/messages", async (req) => {
    const { id } = req.params;
    const { id: msgId, ...rest } = req.body;
    if (!msgId || typeof msgId !== "string") throw new Error("message id is required");
    if (typeof rest.role !== "string") throw new Error("role is required");
    await appendMessage({
      id: msgId,
      conversation_id: id,
      role: rest.role,
      content: typeof rest.content === "string" ? rest.content : "",
      mode: typeof rest.mode === "string" ? rest.mode : null,
      sources: rest.sources ?? null,
      steps: rest.steps ?? null,
      attachments: rest.attachments ?? null,
    });
    return { ok: true };
  });

  app.patch<{
    Params: { id: string };
    Body: { content?: string; sources?: unknown; steps?: unknown };
  }>("/conversations/:conversation_id/messages/:id", async (req) => {
    const { id } = req.params;
    const body = req.body;
    await updateMessage(id, {
      content: typeof body.content === "string" ? body.content : undefined,
      sources: body.sources,
      steps: body.steps,
    });
    return { ok: true };
  });

  done();
}
