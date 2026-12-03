/**
 * **The key timing log**, written to its file (2026-12-02): a diagnostic, off
 * unless Write-ist was started with `WRITE_IST_KEY_LOG=1`. The lines are kept
 * by `src/editing/key-timing.ts` — timing and key names, never a character
 * typed — and written here, through `src-tauri/src/key_log.rs`, to
 * `write-ist-key-log.jsonl` in the system's temporary folder (`/tmp` on
 * Linux). Where it is, is printed when Write-ist starts.
 */
import { invoke } from "@tauri-apps/api/core";
import { startKeyTiming } from "../../src/editing/key-timing.ts";

/** Start the log when Write-ist was asked for it; otherwise nothing at all. */
export async function startKeyLog(): Promise<void> {
  let path: string | null;
  try {
    path = await invoke<string | null>("key_log_path");
  } catch {
    return;
  }
  if (path === null) return;
  console.info(`Write-ist: key timing log at ${path}`);
  startKeyTiming((lines) => void invoke("key_log_append", { lines }).catch(() => {}));
}
