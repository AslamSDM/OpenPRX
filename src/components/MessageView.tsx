import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { openUrl } from "../platform";
import type { Msg, ContentPart } from "../types";

export function MessageView({ msg }: { msg: Msg }) {
  const isUser = msg.role === "user";
  const [zoom, setZoom] = useState<string | null>(null);
  const images = extractImages(msg);

  return (
    <div className={`row ${isUser ? "user" : "assistant"}`}>
      <div className="avatar">{isUser ? "You" : "✦"}</div>
      <div className="body">
        {msg.attachments?.length ? (
          <div className="attachments">
            {msg.attachments.map((a, i) => (
              <span key={i} className="chip">
                {a.type?.startsWith("image/") ? "🖼️" : "📄"} {a.name}
              </span>
            ))}
          </div>
        ) : null}

        {images.length > 0 && (
          <div className="image-grid">
            {images.map((img, i) => (
              <img
                key={i}
                src={img.url}
                alt={img.name || `image ${i + 1}`}
                className="msg-image"
                onClick={() => setZoom(img.url)}
              />
            ))}
          </div>
        )}

        {msg.steps?.length ? (
          <div className="steps">
            {msg.steps.map((s, i) => (
              <div key={i} className={`step ${s.status}`}>
                <span className="dot" />
                {s.label}
              </div>
            ))}
          </div>
        ) : null}

        {typeof msg.content === "string" && msg.content ? (
          <div className="markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkMath]}
              rehypePlugins={[rehypeRaw, rehypeHighlight, rehypeKatex]}
              components={{
                code(props) {
                  const { className, children } = props as any;
                  const match = /language-(\w+)/.exec(className || "");
                  return (
                    <CodeBlock language={match?.[1]}>
                      {String(children).replace(/\n$/, "")}
                    </CodeBlock>
                  );
                },
                img({ src, alt }) {
                  return <img src={src} alt={alt} className="inline-image" onClick={() => src && setZoom(src)} />;
                },
              }}
            >
              {msg.content}
            </ReactMarkdown>
          </div>
        ) : Array.isArray(msg.content) ? (
          <div className="markdown">{extractTextParts(msg.content)}</div>
        ) : typeof msg.content === "string" && msg.role === "assistant" && !msg.steps?.length ? (
          <span className="cursor">▋</span>
        ) : null}

        {msg.sources?.length ? (
          <div className="sources">
            <div className="sources-title">Sources</div>
            {msg.sources.map((s, i) => (
              <button
                key={i}
                className={`source ${s.kind === "doc" ? "doc-source" : ""}`}
                onClick={() => s.kind !== "doc" && openUrl(s.url)}
                title={s.kind === "doc" ? s.name : undefined}
              >
                <span className="num">{s.kind === "doc" ? "D" : i + 1}</span>
                <span className="meta">
                  <span className="stitle">
                    {s.kind === "doc" ? `📄 ${s.name}` : s.title}
                  </span>
                  {s.kind !== "doc" && (
                    <span className="surl">{hostname(s.url)}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {zoom && (
        <div className="image-lightbox" onClick={() => setZoom(null)}>
          <img src={zoom} alt="preview" />
        </div>
      )}
    </div>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function CodeBlock({ language, children }: { language?: string; children: React.ReactNode }) {
  const text = String(children).replace(/\n$/, "");
  const [copied, setCopied] = useState(false);
  return (
    <div className="code-block">
      <div className="code-header">
        <span className="code-lang">{language || "text"}</span>
        <button
          className="code-copy"
          onClick={() => {
            navigator.clipboard.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code className={language ? `language-${language}` : undefined}>{text}</code>
      </pre>
    </div>
  );
}

interface LocalImage {
  url: string;
  name?: string;
  type?: string;
}

function extractImages(msg: Msg): LocalImage[] {
  const list: LocalImage[] = [];
  if (msg.attachments) {
    for (const a of msg.attachments) {
      if (a.type?.startsWith("image/")) {
        list.push({ url: a.url ?? a.content ?? "", name: a.name, type: a.type });
      }
    }
  }
  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      const p = part as ContentPart;
      if (p.type === "image_url" && p.image_url?.url) {
        list.push({ url: p.image_url.url, name: "image", type: "image_url" });
      }
    }
  }
  return list;
}

function extractTextParts(parts: ContentPart[]): React.ReactNode {
  const text = parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text" && typeof (p as any).text === "string")
    .map((p) => p.text)
    .join("\n");
  if (!text) return null;
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeRaw, rehypeHighlight, rehypeKatex]}
    >
      {text}
    </ReactMarkdown>
  );
}
