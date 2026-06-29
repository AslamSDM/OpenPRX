import { useState } from "react";
import type { Settings } from "../settings";

interface Props {
  settings: Settings;
  onSave: (s: Settings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onSave, onClose }: Props) {
  const [ollamaUrl, setOllamaUrl] = useState(settings.ollamaUrl);
  const [defaultModel, setDefaultModel] = useState(settings.defaultModel);

  function handleSave() {
    onSave({ ollamaUrl, defaultModel });
    onClose();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Settings</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <label>
            Ollama URL
            <input
              type="text"
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              placeholder="http://localhost:11434"
            />
          </label>
          <label>
            Default model
            <input
              type="text"
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              placeholder="llama3.2:1b"
            />
          </label>
          <p className="hint">
            Use a local Ollama instance (e.g. <code>http://localhost:11434</code>)
            or an Ollama Cloud endpoint (e.g. <code>https://ai.example.com</code>).
            The default model should be available at the specified URL.
          </p>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={handleSave}>Save</button>
        </div>
      </div>
    </div>
  );
}
