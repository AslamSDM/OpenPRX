export type Role = "user" | "assistant" | "system";
export type Mode = "chat" | "search" | "research";

export interface Source {
  title: string;
  url: string;
  snippet?: string;
  kind?: "web" | "doc";
  name?: string;
}

export interface Step {
  label: string;
  status: "running" | "done";
}

export interface Attachment {
  id?: string;
  documentId?: string;
  name: string;
  text?: string;
  type?: string;
  url?: string;
  content?: string;
}

export interface TextContent {
  type: "text";
  text: string;
}

export interface ImageContent {
  type: "image_url";
  image_url: { url: string };
}

export type ContentPart = TextContent | ImageContent;

export interface Msg {
  id: string;
  role: Role;
  content: string | ContentPart[];
  mode?: Mode;
  sources?: Source[];
  steps?: Step[];
  attachments?: Attachment[];
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  messages: Msg[];
}

export interface Document {
  id: string;
  conversationId: string | null;
  library: "conversation" | "global";
  name: string;
  chunksCount: number;
  truncated: boolean;
  createdAt: number;
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
