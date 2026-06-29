let _ollamaUrl = process.env.OLLAMA_URL ?? "http://localhost:11434";

export const config = {
  port: Number(process.env.PORT ?? "8787"),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:perx@127.0.0.1:5433/openperx",
  get ollamaUrl() { return _ollamaUrl; },
  set ollamaUrl(v: string) { _ollamaUrl = v; },
  ollamaEmbedModel: process.env.OLLAMA_EMBED_MODEL ?? "nomic-embed-text",
  whisperModel: process.env.WHISPER_MODEL ?? "Systran/faster-distil-whisper-small.en",
  qdrantUrl: process.env.QDRANT_URL ?? "http://localhost:6333",
  firecrawlBaseUrl: process.env.FIRECRAWL_BASE_URL ?? "http://localhost:3002",
  firecrawlApiKey: process.env.FIRECRAWL_API_KEY ?? "",
  whisperUrl: process.env.WHISPER_URL ?? "http://localhost:8000",
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  publicDir: process.env.PUBLIC_DIR ?? "",
};
