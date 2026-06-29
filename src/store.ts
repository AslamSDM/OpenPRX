import type { Conversation } from "./types";
import * as api from "./api";

const KEY = "openperx.conversations";

function toLocal(c: api.ConvoListItem): Conversation {
  return { id: c.id, title: c.title, createdAt: Number(c.created_at), messages: [] };
}

/** Load conversations from backend, falling back to localStorage. */
export async function load(): Promise<Conversation[]> {
  try {
    const list = await api.listConversations();
    return list.map(toLocal);
  } catch {
    // Offline: use localStorage
  }
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

function serializeContent(content: string | unknown[]): string {
  return typeof content === "string" ? content : JSON.stringify(content);
}

function toApiMsg(m: Conversation["messages"][0]) {
  return {
    id: m.id,
    role: m.role,
    content: serializeContent(m.content),
    mode: m.mode ?? undefined,
    sources: m.sources ?? null,
    steps: m.steps ?? null,
    attachments: m.attachments ?? null,
  };
}

/** Persist a single conversation to the backend (fire-and-forget). */
export async function persistConvo(c: Conversation): Promise<void> {
  try {
    const existing = await api.getConversation(c.id).catch(() => null);
    if (!existing) {
      await api.createConversation(c.id, c.title);
    } else if (c.title !== existing.title) {
      await api.patchConversation(c.id, c.title);
    }
    for (const m of c.messages) {
      const existingMsg = existing?.messages?.find((x) => x.id === m.id);
      if (!existingMsg) {
        await api.appendMessage(c.id, toApiMsg(m));
      } else if (
        serializeContent(m.content) !== existingMsg.content ||
        JSON.stringify(m.sources) !== JSON.stringify(existingMsg.sources) ||
        JSON.stringify(m.steps) !== JSON.stringify(existingMsg.steps)
      ) {
        await api.patchMessage(c.id, m.id, {
          content: serializeContent(m.content),
          sources: m.sources,
          steps: m.steps,
        });
      }
    }
    // Also mirror to localStorage as cache
    persistLocal(c);
  } catch {
    // Offline: save locally
    persistLocal(c);
  }
}

/** Persist a single conversation to localStorage (synchronous). */
function persistLocal(c: Conversation) {
  try {
    const all: Conversation[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const idx = all.findIndex((x) => x.id === c.id);
    if (idx >= 0) all[idx] = c;
    else all.unshift(c);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/** Delete from backend + localStorage. */
export async function deleteConvo(id: string): Promise<void> {
  try {
    await api.deleteConversation(id);
  } catch {
    /* ignore */
  }
  try {
    const all: Conversation[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    localStorage.setItem(KEY, JSON.stringify(all.filter((c) => c.id !== id)));
  } catch {
    /* ignore */
  }
}
