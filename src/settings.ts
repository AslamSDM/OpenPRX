const KEY = "openperx.settings";

export interface Settings {
  ollamaUrl: string;
  defaultModel: string;
}

const DEFAULTS: Settings = {
  ollamaUrl: "http://localhost:11434",
  defaultModel: "llama3.2:1b",
};

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
