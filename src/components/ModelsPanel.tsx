import { useEffect, useState } from "react";
import { getModels, pullModel } from "../api";

interface Props {
  selected: string;
  onSelect: (model: string) => void;
  onClose: () => void;
  ollamaUrl: string;
}

const POPULAR_MODELS = [
  "llama3.2:1b",
  "llama3.2:3b",
  "llama3.1:8b",
  "llama3.1:70b",
  "llama3:8b",
  "llama3:70b",
  "mistral:7b",
  "mixtral:8x7b",
  "phi4:latest",
  "qwen2.5:7b",
  "qwen2.5:14b",
  "qwen2.5:32b",
  "codellama:7b",
  "codellama:13b",
  "deepseek-r1:7b",
  "deepseek-r1:14b",
  "deepseek-r1:70b",
  "gemma2:9b",
  "gemma2:27b",
  "smollm2:1.7b",
  "nomic-embed-text",
];

type Tab = "installed" | "available";

export function ModelsPanel({ selected, onSelect, onClose, ollamaUrl }: Props) {
  const [tab, setTab] = useState<Tab>("installed");
  const [installed, setInstalled] = useState<string[]>([]);
  const [pulling, setPulling] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState("");
  const [customModel, setCustomModel] = useState("");
  const [loadError, setLoadError] = useState("");

  async function loadInstalled() {
    try {
      const models = await getModels({ ollamaUrl });
      setInstalled(models.map((m) => m.name));
      setLoadError("");
    } catch (e: unknown) {
      setLoadError(String(e));
    }
  }

  useEffect(() => {
    loadInstalled();
  }, [ollamaUrl]);

  async function handlePull(model: string) {
    setPulling(model);
    setPullProgress("");
    try {
      await pullModel(
        model,
        (frac, status) => {
          setPullProgress(frac >= 0 ? `${Math.round(frac * 100)}% — ${status}` : status);
        },
        { ollamaUrl }
      );
      await loadInstalled();
    } catch (e: unknown) {
      setPullProgress(`Error: ${String(e)}`);
    } finally {
      setPulling(null);
      setPullProgress("");
    }
  }

  function handleCustomPull(e: React.FormEvent) {
    e.preventDefault();
    const name = customModel.trim();
    if (!name) return;
    handlePull(name);
    setCustomModel("");
  }

  return (
    <aside className="models-panel">
      <div className="docs-header">
        <span>Models</span>
        <button className="close-btn" onClick={onClose}>×</button>
      </div>

      <div className="lib-tabs">
        <button className={`tab ${tab === "installed" ? "active" : ""}`} onClick={() => setTab("installed")}>
          Installed
        </button>
        <button className={`tab ${tab === "available" ? "active" : ""}`} onClick={() => setTab("available")}>
          Available
        </button>
      </div>

      {tab === "installed" && (
        <div className="docs-list">
          {loadError && (
            <div className="models-error">
              <span>Failed to load: {loadError}</span>
              <button onClick={loadInstalled}>Retry</button>
            </div>
          )}
          {installed.map((m) => (
            <div key={m} className="model-item">
              <button
                className={`model-name-btn ${m === selected ? "selected" : ""}`}
                onClick={() => { onSelect(m); onClose(); }}
              >
                {m}
              </button>
              {pulling !== m && (
                <button
                  className="model-action-btn"
                  onClick={() => handlePull(m)}
                  title="Re-pull model"
                >
                  ↻
                </button>
              )}
              {pulling === m && (
                <span className="pulling-label">pulling…</span>
              )}
            </div>
          ))}
          {installed.length === 0 && !loadError && (
            <div className="docs-empty">No models installed. Switch to the Available tab to pull one.</div>
          )}
        </div>
      )}

      {tab === "available" && (
        <div className="docs-list">
          {pulling && (
            <div className="pull-status">
              <div className="pull-model">{pulling}</div>
              <div className="pull-progress">{pullProgress}</div>
              <div className="bar"><div className="fill" style={{ width: `${Number(pullProgress.match(/^(\d+)/)?.[0] ?? 0)}%` }} /></div>
            </div>
          )}
          <div className="custom-pull">
            <form onSubmit={handleCustomPull}>
              <input
                type="text"
                placeholder="Model name (e.g. llama3.2:1b)"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
              />
              <button type="submit" disabled={!customModel.trim()}>Pull</button>
            </form>
          </div>
          <div className="popular-section-title">Popular models</div>
          {POPULAR_MODELS.map((m) => (
            <div key={m} className="model-item">
              <span className="model-name-text">{m}</span>
              {installed.includes(m) ? (
                <span className="installed-badge">installed</span>
              ) : pulling === m ? (
                <span className="pulling-label">pulling…</span>
              ) : (
                <button
                  className="model-action-btn pull"
                  onClick={() => handlePull(m)}
                  disabled={!!pulling}
                >
                  +
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
