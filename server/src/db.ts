import pg from "pg";
import { config } from "./config.js";

const pool = new pg.Pool({ connectionString: config.databaseUrl });

const SCHEMA = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  mode TEXT,
  sources JSONB,
  steps JSONB,
  attachments JSONB,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation
  ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
  library TEXT NOT NULL DEFAULT 'conversation',
  name TEXT NOT NULL,
  chunks_count INT NOT NULL DEFAULT 0,
  truncated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_conversation
  ON documents(conversation_id);
`;

export async function initDb(): Promise<void> {
  const maxAttempts = 8;
  const baseDelay = 250;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const client = await pool.connect();
      try {
        await client.query(SCHEMA);
        return;
      } finally {
        client.release();
      }
    } catch (err) {
      const delay = baseDelay * Math.pow(2, attempt - 1);
      console.warn(`initDb attempt ${attempt}/${maxAttempts} failed, retrying in ${delay}ms:`, err);
      if (attempt === maxAttempts) throw err;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

export async function listConversations() {
  const res = await pool.query(
    "SELECT id, title, created_at FROM conversations ORDER BY created_at DESC"
  );
  return res.rows;
}

export async function getConversation(id: string) {
  const convo = await pool.query(
    "SELECT id, title, created_at FROM conversations WHERE id = $1",
    [id]
  );
  if (convo.rows.length === 0) return null;
  const msgs = await pool.query(
    "SELECT id, role, content, mode, sources, steps, attachments, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at",
    [id]
  );
  return { ...convo.rows[0], messages: msgs.rows };
}

export async function createConversation(id: string, title: string) {
  await pool.query(
    "INSERT INTO conversations (id, title, created_at) VALUES ($1, $2, $3)",
    [id, title, Date.now()]
  );
}

export async function updateConversation(id: string, title: string) {
  await pool.query("UPDATE conversations SET title = $2 WHERE id = $1", [
    id,
    title,
  ]);
}

export async function deleteConversation(id: string) {
  await pool.query("DELETE FROM conversations WHERE id = $1", [id]);
}

export async function appendMessage(msg: {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  mode: string | null;
  sources: unknown;
  steps: unknown;
  attachments: unknown;
}) {
  await pool.query(
    `INSERT INTO messages (id, conversation_id, role, content, mode, sources, steps, attachments, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      msg.id,
      msg.conversation_id,
      msg.role,
      msg.content,
      msg.mode,
      msg.sources ? JSON.stringify(msg.sources) : null,
      msg.steps ? JSON.stringify(msg.steps) : null,
      msg.attachments ? JSON.stringify(msg.attachments) : null,
      Date.now(),
    ]
  );
}

export async function updateMessage(
  id: string,
  fields: { content?: string; sources?: unknown; steps?: unknown }
) {
  const parts: string[] = [];
  const vals: unknown[] = [];
  let idx = 1;
  if (fields.content !== undefined) {
    parts.push(`content = $${idx++}`);
    vals.push(fields.content);
  }
  if (fields.sources !== undefined) {
    parts.push(`sources = $${idx++}`);
    vals.push(JSON.stringify(fields.sources));
  }
  if (fields.steps !== undefined) {
    parts.push(`steps = $${idx++}`);
    vals.push(JSON.stringify(fields.steps));
  }
  if (parts.length === 0) return;
  vals.push(id);
  await pool.query(
    `UPDATE messages SET ${parts.join(", ")} WHERE id = $${idx}`,
    vals
  );
}

// ── Documents ──────────────────────────────────────────────────────────────

export interface DocRow {
  id: string;
  conversation_id: string | null;
  library: string;
  name: string;
  chunks_count: number;
  truncated: boolean;
  created_at: string;
}

export async function createDocument(opts: {
  id: string;
  conversationId: string | null;
  library: string;
  name: string;
  chunksCount: number;
  truncated: boolean;
}) {
  await pool.query(
    `INSERT INTO documents (id, conversation_id, library, name, chunks_count, truncated, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      opts.id,
      opts.conversationId,
      opts.library,
      opts.name,
      opts.chunksCount,
      opts.truncated,
      Date.now(),
    ]
  );
}

export async function listDocuments(opts: {
  conversationId?: string;
  library?: string;
}) {
  let query = "SELECT * FROM documents WHERE 1=1";
  const params: unknown[] = [];
  let idx = 1;
  if (opts.conversationId !== undefined) {
    params.push(opts.conversationId);
    query += ` AND conversation_id = $${idx++}`;
  }
  if (opts.library !== undefined) {
    params.push(opts.library);
    query += ` AND library = $${idx++}`;
  }
  query += " ORDER BY created_at DESC";
  const res = await pool.query(query, params);
  return res.rows as DocRow[];
}

export async function getDocument(id: string): Promise<DocRow | null> {
  const res = await pool.query("SELECT * FROM documents WHERE id = $1", [id]);
  return (res.rows[0] as DocRow) ?? null;
}

export async function deleteDocument(id: string) {
  await pool.query("DELETE FROM documents WHERE id = $1", [id]);
}

export default pool;
