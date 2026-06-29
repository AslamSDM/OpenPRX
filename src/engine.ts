import { chat, complete, type ChatMessage } from "./ollama";
import { fetchPage, webSearch, retrieveRelevant, type DocChunk } from "./tools";
import type { Attachment, Mode, Source, Step } from "./types";

interface RunArgs {
  model: string;
  question: string;
  history: ChatMessage[];
  conversationId?: string;
  library?: "conversation" | "global";
  attachments: Attachment[];
  useWebSearch?: boolean;
  onToken: (t: string) => void;
  onStep: (steps: Step[]) => void;
  onSources: (s: Source[]) => void;
  signal?: AbortSignal;
}

const SYS_BASE =
  "You are OpenPerx, a helpful assistant. Be clear and concise. Use markdown.";

function docContext(chunks: DocChunk[]): string {
  if (!chunks.length) return "";
  return (
    "\n\nThe following documents are provided as primary context. Cite specific chunks inline like [D1], [D2] using the identifier in brackets:\n\n" +
    chunks
      .map((c, i) => `[D${i + 1}] ${c.name} (chunk ${c.seq + 1}):\n${c.text}`)
      .join("\n\n")
  );
}

function sourcesBlock(pages: { src: Source; text: string }[]): string {
  return pages
    .map((p, i) => `[${i + 1}] ${p.src.title} (${p.src.url})\n${p.text}`)
    .join("\n\n");
}

async function readPages(
  sources: Source[],
  signal?: AbortSignal
): Promise<{ src: Source; text: string }[]> {
  if (signal?.aborted) return [];
  const settled = await Promise.allSettled(
    sources.map(async (src) => {
      if (signal?.aborted) return { src, text: "" };
      return { src, text: await fetchPage(src.url, 4000, signal) };
    })
  );
  return settled
    .filter((r): r is PromiseFulfilledResult<{ src: Source; text: string }> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((p) => p.text.trim().length > 0);
}

async function runChat(a: RunArgs) {
  let docChunks: DocChunk[] = [];

  if (a.conversationId || a.attachments.length > 0 || a.library === "global") {
    try {
      docChunks = await retrieveRelevant(a.question, {
        conversationId: a.conversationId,
        library: a.library,
        topK: 5,
        signal: a.signal,
      });
    } catch {
      /* ignore retrieval failures */
    }
  }

  const systemContent = SYS_BASE + (docChunks.length ? docContext(docChunks) : "");

  if (a.useWebSearch) {
    const steps: Step[] = [{ label: "Searching the web", status: "running" }];
    a.onStep(steps);
    if (a.signal?.aborted) return;

    const results = await webSearch(a.question, 5, a.signal);
    steps[0].status = "done";
    a.onSources(results);
    a.onStep(steps);

    steps.push({ label: `Reading ${Math.min(3, results.length)} sources`, status: "running" });
    a.onStep([...steps]);

    const pages = await readPages(results.slice(0, 3), a.signal);
    steps[1].status = "done";
    a.onStep([...steps]);

    const messages: ChatMessage[] = [
      {
        role: "system",
        content:
          systemContent +
          "\n\nThe web sources below are provided as additional context. Use them to answer the question. " +
          "Cite inline like [1], [2] for web sources or [D1], [D2] for documents.\n\n" +
          "WEB SOURCES:\n" +
          sourcesBlock(pages),
      },
      ...a.history,
      { role: "user", content: a.question },
    ];
    await chat(a.model, messages, a.onToken, a.signal);
    return;
  }

  const messages: ChatMessage[] = [
    { role: "system", content: systemContent },
    ...a.history,
    { role: "user", content: a.question },
  ];
  await chat(a.model, messages, a.onToken, a.signal);
}

async function runSearch(a: RunArgs) {
  const steps: Step[] = [{ label: "Searching the web", status: "running" }];
  a.onStep([...steps]);
  if (a.signal?.aborted) return;

  const results = await webSearch(a.question, 5, a.signal);
  steps[0].status = "done";
  steps.push({ label: `Reading ${Math.min(3, results.length)} sources`, status: "running" });
  a.onStep([...steps]);
  a.onSources(results);

  const pages = await readPages(results.slice(0, 3), a.signal);
  steps[1].status = "done";
  a.onStep([...steps]);

  let docChunks: DocChunk[] = [];
  if (a.conversationId || a.attachments.length > 0 || a.library === "global") {
    try {
      docChunks = await retrieveRelevant(a.question, {
        conversationId: a.conversationId,
        library: a.library,
        topK: 5,
        signal: a.signal,
      });
    } catch {
      /* ignore retrieval failures in search mode */
    }
  }

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        SYS_BASE +
        " Answer the question using the document context (if any) and the numbered web sources below. " +
        "Cite claims inline like [D1] for documents or [1], [2] for web sources. " +
        "If sources lack the answer, say so." +
        (docChunks.length ? docContext(docChunks) : "") +
        "\n\nWEB SOURCES:\n" +
        sourcesBlock(pages),
    },
    ...a.history,
    { role: "user", content: a.question },
  ];
  await chat(a.model, messages, a.onToken, a.signal);
}

async function runResearch(a: RunArgs) {
  const steps: Step[] = [{ label: "Planning research", status: "running" }];
  a.onStep([...steps]);
  if (a.signal?.aborted) return;

  const queries = await planQueries(a.model, a.question, a.signal);
  steps[0].status = "done";
  steps.push({ label: `Searching ${queries.length} angles`, status: "running" });
  a.onStep([...steps]);

  const seen = new Set<string>();
  const all: Source[] = [];
  for (const q of queries) {
    if (a.signal?.aborted) return;
    const res = await webSearch(q, 4, a.signal);
    for (const r of res) {
      if (!seen.has(r.url)) {
        seen.add(r.url);
        all.push(r);
      }
    }
  }
  steps[1].status = "done";
  a.onSources(all);

  const top = all.slice(0, 6);
  steps.push({ label: `Reading ${top.length} sources`, status: "running" });
  a.onStep([...steps]);
  const pages = await readPages(top, a.signal);
  steps[2].status = "done";

  steps.push({ label: "Synthesizing report", status: "running" });
  a.onStep([...steps]);

  let docChunks: DocChunk[] = [];
  if (a.conversationId || a.attachments.length > 0 || a.library === "global") {
    try {
      docChunks = await retrieveRelevant(a.question, {
        conversationId: a.conversationId,
        library: a.library,
        topK: 5,
        signal: a.signal,
      });
    } catch {
      /* ignore */
    }
  }

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        SYS_BASE +
        " Write a thorough, well-structured research report with markdown " +
        "headings. Cite every factual claim inline like [D1] for documents " +
        "or [1], [2] for web sources. End with a short 'Key takeaways' list." +
        (docChunks.length ? docContext(docChunks) : "") +
        "\n\nWEB SOURCES:\n" +
        sourcesBlock(pages),
    },
    ...a.history,
    { role: "user", content: `Research question: ${a.question}` },
  ];
  await chat(a.model, messages, a.onToken, a.signal);
  steps[3].status = "done";
  a.onStep([...steps]);
}

async function planQueries(model: string, question: string, signal?: AbortSignal): Promise<string[]> {
  if (signal?.aborted) return [question];
  try {
    const raw = await complete(model, [
      {
        role: "system",
        content:
          "Output ONLY a JSON array of 3-4 short web-search queries that " +
          "together cover the question. No prose, no code fences.",
      },
      { role: "user", content: question },
    ], signal);
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) {
      const arr = JSON.parse(match[0]);
      const qs = arr.filter((x: unknown) => typeof x === "string").slice(0, 4);
      if (qs.length) return qs;
    }
  } catch {
    /* fall through */
  }
  return [question];
}

export function run(mode: Mode, a: RunArgs): Promise<void> {
  if (mode === "search") return runSearch(a);
  if (mode === "research") return runResearch(a);
  return runChat(a);
}
