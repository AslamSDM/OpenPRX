import { useEffect, useState } from "react";
import { getModels } from "../api";

interface Props {
  selected: string;
  onChange: (model: string) => void;
}

export function ModelSelect({ selected, onChange }: Props) {
  const [models, setModels] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    getModels()
      .then((ms) => setModels(ms.map((m) => m.name)))
      .catch(() => {});
  }, []);

  const display = selected || "Select model";

  return (
    <div className="model-select">
      <button className="model-trigger" onClick={() => setOpen(!open)}>
        <span className="model-icon"></span>
        <span className="model-name">{display}</span>
        <span className="model-arrow">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="model-dropdown">
          {models.length === 0 && (
            <div className="model-empty">No models found</div>
          )}
          {models.map((m) => (
            <button
              key={m}
              className={`model-opt ${m === selected ? "active" : ""}`}
              onClick={() => {
                onChange(m);
                setOpen(false);
              }}
            >
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
