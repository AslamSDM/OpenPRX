let _isTauri: boolean | null = null;

function isTauri(): boolean {
  if (_isTauri === null) {
    _isTauri = typeof (window as any).__TAURI_INTERNALS__ !== "undefined";
  }
  return _isTauri;
}

export async function openUrl(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    return openUrl(url);
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
