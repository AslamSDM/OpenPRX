import { useEffect, useRef, useState } from "react";
import { isReady, listModels } from "./ollama";
import { run } from "./engine";
import { load, persistConvo, deleteConvo } from "./store";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { uploadDocument, listDocuments, deleteDocument, transcribeAudio } from "./api";
import type { Document } from "./types";
import { MessageView } from "./components/MessageView";
import { ModelsPanel } from "./components/ModelsPanel";
import { SettingsModal } from "./components/SettingsModal";
import {
  uid,
  type Attachment,
  type ContentPart,
  type Conversation,
  type Mode,
  type Msg,
  type Source,
  type Step,
} from "./types";
import "highlight.js/styles/github-dark.css";
import "./App.css";

type Phase = "loading" | "ready" | "error";

const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: "chat", label: "Chat", icon: "💬" },
  { id: "search", label: "Web search", icon: "🌐" },
  { id: "research", label: "Deep research", icon: "🔬" },
];

function App() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const [convos, setConvos] = useState<Conversation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("chat");
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Attachment[]>([]);
  const [pendingImages, setPendingImages] = useState<{ id: string; dataUrl: string; name: string; type: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [libMode, setLibMode] = useState<"conversation" | "global">("conversation");
  const [docs, setDocs] = useState<Document[]>([]);
  const [indexing, setIndexing] = useState<Record<string, string>>({});
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [recording, setRecording] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const active = convos.find((c) => c.id === activeId) ?? null;

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [active?.messages]);

  async function loadDocs() {
    try {
      const rows = await listDocuments(
        libMode === "conversation" && activeId
          ? { conversationId: activeId }
          : libMode === "global"
          ? { library: "global" }
          : undefined
      );
      setDocs(
        rows.map((r) => ({
          id: r.id,
          conversationId: r.conversation_id,
          library: r.library as "conversation" | "global",
          name: r.name,
          chunksCount: r.chunks_count,
          truncated: r.truncated,
          createdAt: Number(r.created_at),
        }))
      );
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (showDocs) loadDocs();
  }, [activeId, libMode, showDocs]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = loadSettings();
      setSettings(s);
      setModel(s.defaultModel);

      try {
        const convos = await load();
        if (!cancelled) {
          setConvos(convos);
          if (convos.length > 0) setActiveId(convos[0].id);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) setLoaded(true);
      }

      for (let i = 0; i < 20 && !cancelled; i++) {
        if (await isReady(s.ollamaUrl)) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (cancelled) return;

      try {
        const models = await listModels();
        if (models.length === 0) {
          setPhase("error");
          setErrorMsg(
            "No Ollama models found. Make sure Ollama is running and has models installed."
          );
        } else {
          if (!model || !models.includes(model)) {
            setModel(models[0]);
          }
          setPhase("ready");
        }
      } catch (err) {
        setPhase("error");
        setErrorMsg(
          `Failed to reach Ollama at "${s.ollamaUrl}": ${err instanceof Error ? err.message : String(err)}`
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!active || !loaded) return;
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      persistConvo(active);
    }, 2000);
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current);
    };
  }, [active, loaded]);

  function persistNow() {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    if (active) persistConvo(active);
  }

  function handleSaveSettings(s: Settings) {
    saveSettings(s);
    setSettings(s);
    if (!model) setModel(s.defaultModel);
    persistNow();
  }

  async function onPickFiles(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      if (f.type.startsWith("image/")) {
        const dataUrl = await fileToDataUrl(f);
        setPendingImages((p) => [
          ...p,
          { id: uid(), dataUrl, name: f.name, type: f.type },
        ]);
        continue;
      }
      if (!f.name.toLowerCase().endsWith(".pdf")) continue;
      const tempId = uid();
      setIndexing((p) => ({ ...p, [tempId]: f.name }));
      try {
        const result = await uploadDocument(f, {
          conversationId: libMode === "conversation" ? activeId ?? undefined : undefined,
          library: libMode,
        });
        setPending((p) => [
          ...p,
          { id: uid(), documentId: result.id, name: f.name },
        ]);
        if (showDocs) loadDocs();
      } catch (e) {
        console.error("upload failed", e);
      } finally {
        setIndexing((p) => {
          const next = { ...p };
          delete next[tempId];
          return next;
        });
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function removeDoc(id: string) {
    try {
      await deleteDocument(id);
      setDocs((d) => d.filter((x) => x.id !== id));
      setPending((p) => p.filter((a) => a.documentId !== id));
    } catch (e) {
      console.error("delete doc failed", e);
    }
  }

  function newConversation(): Conversation {
    const c: Conversation = {
      id: uid(),
      title: "New chat",
      createdAt: Date.now(),
      messages: [],
    };
    setConvos((cur) => [c, ...cur]);
    setActiveId(c.id);
    persistConvo(c);
    return c;
  }

  async function send() {
    const text = input.trim();
    if ((!text && !pending.length && !pendingImages.length) || busy || phase !== "ready") return;

    let convo = active;
    if (!convo) convo = newConversation();
    const attachments = pending;
    const titleSeed = text || attachments[0]?.name || pendingImages[0]?.name || "New chat";

    const userMsg: Msg = {
      id: uid(),
      role: "user",
      content: buildUserContent(text, pendingImages),
      attachments: [
        ...attachments.map((a) => ({ id: a.id, documentId: a.documentId, name: a.name })),
        ...pendingImages.map((img) => ({ id: img.id, name: img.name, type: img.type, url: img.dataUrl })),
      ],
    };
    const botMsg: Msg = {
      id: uid(),
      role: "assistant",
      content: "",
      mode,
    };

    const currentModel = model || settings.defaultModel;

    setConvos((cur) =>
      cur.map((c) =>
        c.id === convo!.id
          ? {
              ...c,
              title:
                c.messages.length === 0 ? titleSeed.slice(0, 40) : c.title,
              messages: [...c.messages, userMsg, botMsg],
            }
          : c
      )
    );
    setInput("");
    setPending([]);
    setPendingImages([]);
    setBusy(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await run(mode, {
        model: currentModel,
        question: text,
        history: buildHistory(convo.messages),
        conversationId: convo.id,
        library: libMode,
        attachments,
        useWebSearch,
        signal: ctrl.signal,
        onToken: (t) =>
          updateLast2(convo!.id, botMsg.id, (m) => ({
            content: typeof m.content === "string" ? m.content + t : m.content,
          })),
        onStep: (steps: Step[]) =>
          updateLast2(convo!.id, botMsg.id, () => ({ steps: [...steps] })),
        onSources: (s: Source[]) =>
          updateLast2(convo!.id, botMsg.id, () => ({ sources: s })),
      });
      persistNow();
    } catch (e) {
      updateLast2(convo!.id, botMsg.id, (m) => ({
        content: m.content || `⚠️ ${e}`,
      }));
      persistNow();
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function updateLast2(
    cid: string,
    mid: string,
    fn: (m: Msg) => Partial<Msg>
  ) {
    setConvos((cur) =>
      cur.map((c) =>
        c.id === cid
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === mid ? { ...m, ...fn(m) } : m
              ),
            }
          : c
      )
    );
  }

  function stop() {
    abortRef.current?.abort();
  }

  function buildUserContent(
    text: string,
    images: { id: string; dataUrl: string; name: string; type: string }[]
  ): string | ContentPart[] {
    if (images.length === 0) return text;
    const parts: ContentPart[] = [];
    if (text) parts.push({ type: "text", text });
    for (const img of images) {
      parts.push({ type: "image_url", image_url: { url: img.dataUrl } });
    }
    return parts;
  }

  function buildHistory(
    messages: Msg[]
  ): { role: "user" | "assistant" | "system"; content: string | ContentPart[] }[] {
    return messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
  }

  async function handleDelete(id: string) {
    setConvos((cur) => cur.filter((x) => x.id !== id));
    if (activeId === id) setActiveId(null);
    await deleteConvo(id);
  }

  async function toggleRecording() {
    if (recording) {
      mediaRef.current?.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: mimeType });
        try {
          const { text } = await transcribeAudio(blob);
          setInput((prev) => (prev ? prev + " " + text : text));
        } catch (err) {
          alert(`Transcription failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      };

      recorder.start();
      mediaRef.current = recorder;
      setRecording(true);
    } catch (err) {
      alert(`Microphone access denied or unavailable: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (phase === "loading") {
    return (
      <div className="boot">
        <h1>OpenPerx</h1>
        <p className="status">Connecting to Ollama…</p>
        <div className="bar">
          <div className="fill" data-indeterminate={true} />
        </div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="boot">
        <h1>OpenPerx</h1>
        <p className="err">{errorMsg}</p>
        <p className="hint">
          Make sure Ollama is running (usually <code>ollama serve</code>) and
          the backend server is up (<code>docker compose up</code>).
        </p>
      </div>
    );
  }

  const appClass = [
    "app",
    showDocs ? "show-docs" : "",
    showModels ? "show-models" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={appClass}>
      <aside className="sidebar">
        <button className="new" onClick={() => newConversation()}>
          ＋ New chat
        </button>
        <div className="convos">
          {convos.map((c) => (
            <div
              key={c.id}
              className={`convo ${c.id === activeId ? "active" : ""}`}
              onClick={() => setActiveId(c.id)}
            >
              <span className="ct">{c.title}</span>
              <button
                className="del"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(c.id);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <button
          className="docs-toggle"
          onClick={() => setShowDocs((s) => !s)}
          title="Documents"
        >
          {showDocs ? "◀" : "📚"}
        </button>
        <div className="brand">OpenPerx</div>
      </aside>

      {showDocs && (
        <aside className="docs-panel">
          <div className="docs-header">
            <span>Documents</span>
            <button
              className="close-btn"
              onClick={() => setShowDocs(false)}
            >
              ×
            </button>
          </div>
          <div className="lib-tabs">
            <button
              className={`tab ${libMode === "conversation" ? "active" : ""}`}
              onClick={() => setLibMode("conversation")}
            >
              Chat
            </button>
            <button
              className={`tab ${libMode === "global" ? "active" : ""}`}
              onClick={() => setLibMode("global")}
            >
              Library
            </button>
          </div>
          <div className="docs-list">
            {Object.entries(indexing).map(([tid, name]) => (
              <div key={tid} className="doc-item indexing">
                <span>📄 {name}</span>
                <span className="indexing-label">indexing…</span>
              </div>
            ))}
            {docs.map((d) => (
              <div key={d.id} className="doc-item">
                <span
                  className="doc-name"
                  onClick={() => {
                    if (!pending.find((p) => p.documentId === d.id)) {
                      setPending((p) => [
                        ...p,
                        { id: uid(), documentId: d.id, name: d.name },
                      ]);
                    }
                  }}
                  title="Add to current message"
                >
                  📄 {d.name}
                  {d.truncated && " ⚠️"}
                </span>
                <span className="doc-chunks">{d.chunksCount} chunks</span>
                <button
                  className="doc-del"
                  onClick={() => removeDoc(d.id)}
                  title="Remove"
                >
                  ×
                </button>
              </div>
            ))}
            {docs.length === 0 && Object.keys(indexing).length === 0 && (
              <div className="docs-empty">
                {libMode === "conversation"
                  ? "No documents in this chat."
                  : "Global library is empty."}
              </div>
            )}
          </div>
          <div className="docs-upload">
            <button
              className="attach"
              onClick={() => fileRef.current?.click()}
              title="Upload PDF"
            >
              📎 Upload PDF
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              multiple
              hidden
              onChange={(e) => onPickFiles(e.target.files)}
            />
          </div>
        </aside>
      )}

      {showModels && (
        <ModelsPanel
          selected={model}
          onSelect={(m) => setModel(m)}
          onClose={() => setShowModels(false)}
          ollamaUrl={settings.ollamaUrl}
        />
      )}

      <main className="main">
        <div className="messages" ref={scrollRef}>
          {!active || active.messages.length === 0 ? (
            <div className="welcome">
              <h2>What do you want to know?</h2>
              <p>
                Chat, search the web, or run deep research with AI. Use the{" "}
                <button
                  className="link-btn"
                  onClick={() => setShowDocs(true)}
                >
                  📚 Documents
                </button>{" "}
                panel to upload PDFs for RAG.
              </p>
            </div>
          ) : (
            active.messages.map((m) => <MessageView key={m.id} msg={m} />)
          )}
        </div>

        <div className="composer-wrap">
          {pending.length > 0 && (
            <div className="pending">
              {pending.map((a) => (
                <span key={a.id} className="chip">
                  📄 {a.name}
                  <button
                    onClick={() =>
                      setPending((p) => p.filter((x) => x.id !== a.id))
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {pendingImages.length > 0 && (
            <div className="pending">
              {pendingImages.map((img) => (
                <span key={img.id} className="chip image-chip">
                  🖼️ {img.name}
                  <img src={img.dataUrl} alt="preview" className="thumb" />
                  <button onClick={() => setPendingImages((p) => p.filter((x) => x.id !== img.id))}>×</button>
                </span>
              ))}
            </div>
          )}
          <div className="composer">
            <div className="composer-top">
              <div className="modes">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    className={`modebtn ${mode === m.id ? "on" : ""}`}
                    onClick={() => setMode(m.id)}
                    title={m.label}
                  >
                    {m.icon} {m.label}
                  </button>
                ))}
              </div>
              <div className="composer-actions">
                <button
                  className={`modebtn websearch-toggle ${useWebSearch ? "on" : ""}`}
                  onClick={() => setUseWebSearch((s) => !s)}
                  title="Toggle web search in chat"
                >
                  🌐 Web
                </button>
                <button
                  className="model-trigger"
                  onClick={() => setShowModels((s) => !s)}
                  title="Select model"
                >
                  <span className="model-icon">&#57394;</span>
                  <span className="model-name">{model || "Select model"}</span>
                </button>
                <button
                  className="settings-btn"
                  onClick={() => setShowSettings(true)}
                  title="Settings"
                >
                  ⚙
                </button>
              </div>
            </div>
            <div className="inputrow">
              <button
                className="attach"
                onClick={() => fileRef.current?.click()}
                title="Attach PDF or image"
              >
                📎
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/*"
                multiple
                hidden
                onChange={(e) => onPickFiles(e.target.files)}
              />
              <textarea
                value={input}
                placeholder={
                  mode === "research"
                    ? "Ask a research question…"
                    : mode === "search"
                    ? "Search the web…"
                    : "Message OpenPerx…"
                }
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.files).filter((f) =>
                    f.type.startsWith("image/")
                  );
                  if (files.length === 0) return;
                  e.preventDefault();
                  Promise.all(
                    files.map(async (f) => ({
                      id: uid(),
                      dataUrl: await fileToDataUrl(f),
                      name: f.name,
                      type: f.type,
                    }))
                  ).then((imgs) => setPendingImages((p) => [...p, ...imgs]));
                }}
              />
              {busy ? (
                <button className="send stop" onClick={stop}>
                  ■
                </button>
              ) : (
                <>
                  <button
                    className={`mic ${recording ? "recording" : ""}`}
                    onClick={toggleRecording}
                    title={recording ? "Stop recording" : "Record voice message"}
                  >
                    {recording ? "⏹" : "🎤"}
                  </button>
                  <button
                    className="send"
                    onClick={send}
                    disabled={!input.trim() && !pending.length && !pendingImages.length}
                  >
                    ↑
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

export default App;
