import Fastify from "fastify";
import cors from "@fastify/cors";
import staticServe from "@fastify/static";
import multipart from "@fastify/multipart";
import { config } from "./config.js";
import { initDb } from "./db.js";
import { ollamaRoutes } from "./routes/ollama.js";
import { searchRoutes } from "./routes/search.js";
import { conversationRoutes } from "./routes/conversations.js";
import { documentsRoutes } from "./routes/documents.js";
import { whisperRoutes } from "./routes/whisper.js";

const app = Fastify({ logger: true, bodyLimit: 50 * 1024 * 1024 });

await app.register(cors, { origin: config.corsOrigin });
await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });

await app.register(ollamaRoutes, { prefix: "/api" });
await app.register(searchRoutes, { prefix: "/api" });
await app.register(conversationRoutes, { prefix: "/api" });
await app.register(documentsRoutes, { prefix: "/api" });
await app.register(whisperRoutes, { prefix: "/api" });

app.get("/health", async () => ({ status: "ok" }));
app.get("/api/config", async () => ({
  search: { available: !!config.firecrawlBaseUrl, provider: config.firecrawlBaseUrl || "none" },
}));

await initDb();

const publicDir =
  config.publicDir || new URL("../../dist", import.meta.url).pathname;
let servingStatic = false;
try {
  await app.register(staticServe, {
    root: publicDir,
    prefix: "/",
    wildcard: false,
  });
  servingStatic = true;
} catch {
  app.log.info("No frontend dist found — not serving static files");
}

app.setNotFoundHandler((_req, reply) => {
  if (servingStatic) {
    return reply.sendFile("index.html");
  }
  return reply.status(404).send({ error: "not found" });
});

try {
  await app.listen({ port: config.port, host: "0.0.0.0" });
  app.log.info(`Server running on port ${config.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
