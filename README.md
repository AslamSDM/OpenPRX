# OpenPerx

A Perplexity-style AI search & research assistant with web search, RAG, PDF
upload, and conversation history — built with React, Fastify, PostgreSQL,
Firecrawl, Qdrant, and Ollama. Ships as a Tauri desktop app **and** a
standalone web app.

## Stack

| Layer | Tech |
|---|---|
| Frontend | React 19 + TypeScript + Vite |
| Backend | Fastify (Node) |
| Database | PostgreSQL 16 |
| Search | Firecrawl (self-hosted) |
| Vector store | Qdrant |
| LLM / Embeddings | Ollama (external, user-configurable URL) |
| Desktop | Tauri 2 |

## Prerequisites

- [Ollama](https://ollama.com) — running locally (`ollama serve`) **or** an [Ollama Cloud](https://ollama.cloud) endpoint
  - Pull at least one chat model: `ollama pull llama3.2:1b`
  - Pull the embedding model (used for RAG): `ollama pull nomic-embed-text`
- [Docker](https://docker.com) + Docker Compose
- Node 22 + pnpm

## Quick start — web version

```bash
# 1. Start the full stack (Postgres + Qdrant + Firecrawl + backend)
docker compose up -d

# 2. Open http://localhost:8787
```

## Development

```bash
# Terminal 1: backend
cd server && pnpm install && pnpm dev

# Terminal 2: frontend (Vite dev server at :1420, proxies /api → :8787)
pnpm install && pnpm dev
```

## Desktop (Tauri)

```bash
pnpm tauri dev
```

The Tauri app loads the Vite dev server and communicates with the same backend
at `http://localhost:8787`. No bundled sidecar — Ollama must be running
separately.

## Environment

| Variable | Default | Description |
|---|---|---|
| `OLLAMA_URL` | `http://localhost:11434` | Ollama server address (local or Ollama Cloud endpoint) |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Ollama model for text embeddings |
| `FIRECRAWL_BASE_URL` | `http://localhost:3002` | Self-hosted Firecrawl |
| `FIRECRAWL_API_KEY` | — | API key (optional for self-host) |
| `DATABASE_URL` | `postgres://postgres:perx@localhost:5433/openperx` | Postgres DSN |
| `QDRANT_URL` | `http://localhost:6333` | Qdrant vector DB address |
| `PORT` | `8787` | Backend port |
| `CORS_ORIGIN` | `*` | CORS allowed origins |
| `PUBLIC_DIR` | — | Override static frontend path |
| `API_BASE` | (empty) | Frontend API base URL (set `http://localhost:8787` for standalone dev) |

## Architecture

```
Browser / Tauri
      │
      ▼
┌─────────────┐
│  Fastify     │  ← public/ (static SPA), /api/* (proxied)
│  server      │
└──────┬──────┘
       │
   ┌───┴───┬──────────┬──────────┐
   │       │          │          │
   ▼       ▼          ▼          ▼
 Postgres  Qdrant  Firecrawl  Ollama
 (convos)  (RAG)   (search)   (LLM/embed)
```

## Project layout

```
openperx/
├── docker-compose.yml     Postgres + Qdrant + Firecrawl + server
├── server/                Fastify backend (TypeScript)
│   └── src/
│       ├── index.ts       app bootstrap
│       ├── config.ts      env config
│       ├── db.ts          pg pool + schema
│       ├── embeddings.ts  Ollama embed + auto-pull + chunking
│       ├── qdrant.ts      Qdrant REST client
│       └── routes/        ollama, search, scrape, conversations, documents
├── src/                   React frontend
│   ├── api.ts             HTTP client for the backend
│   ├── engine.ts          orchestration: chat / search / research / RAG
│   ├── ollama.ts          model listing, pull, chat wrappers
│   ├── tools.ts           webSearch / fetchPage / retrieveRelevant
│   ├── store.ts           conversation persistence (server + localStorage)
│   ├── settings.ts        client-side settings
│   ├── platform.ts        Tauri vs web detection
│   └── components/
│       ├── MessageView.tsx
│       ├── ModelSelect.tsx
│       └── SettingsModal.tsx
└── src-tauri/             Tauri shell (stripped: no sidecar, no tools)
```

## RAG / Document search

PDFs are uploaded via the 📚 Documents panel (sidebar). Each PDF is:

1. Parsed server-side (`pdf-parse`)
2. Chunked (~4 000 chars, 400-char overlap)
3. Embedded via Ollama `nomic-embed-text`
4. Stored in Qdrant for retrieval

Documents can be scoped to the **current conversation** (searched only in
that chat's context) or added to the **global library** (searchable across all
conversations). Retrieved chunks are injected into the LLM prompt as
`[D1]`, `[D2]` citations.

## Verification

```bash
# Type check both workspaces
pnpm typecheck
cd server && pnpm typecheck

# Start everything
docker compose up -d
```
