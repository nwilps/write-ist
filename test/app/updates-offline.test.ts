/**
 * Write-ist never contacts the update server unless the writer clicks Check
 * for Updates or Update Write-ist (Settings ▸ General ▸ About).
 *
 * The same shape as `spellcheck-offline.test.ts`: a source scan, because "the
 * launch goes nowhere" cannot be seen from inside a running test. What a click
 * does is `updates.test.ts`, with a fake updater; the state the commands move
 * is tested in Rust (`src-tauri/src/updates.rs`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...path: string[]): string => readFileSync(join(root, ...path), "utf8");

/** Code, without its comments. */
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/[^"\n]*$/gm, "");

function sources(directory: string, ending: string): readonly string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sources(path, ending);
    return path.endsWith(ending) ? [path] : [];
  });
}

/** The body of a Rust `fn`, from its name to the brace that closes it. */
function rustFunction(text: string, name: string): string {
  const start = text.indexOf(`fn ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let at = text.indexOf("{", start); at < text.length; at += 1) {
    if (text[at] === "{") depth += 1;
    if (text[at] === "}" && --depth === 0) return text.slice(start, at + 1);
  }
  throw new Error(`${name} does not end`);
}

describe("the shell checks for updates only when asked (Rust)", () => {
  const lib = code(read("src-tauri", "src", "lib.rs"));
  const updates = code(read("src-tauri", "src", "updates.rs"));

  it("starts nothing to do with updates at launch: `setup` never mentions them", () => {
    const setup = /\.setup\(\|app\| \{([\s\S]*?)\n {8}\}\)/.exec(lib);
    expect(setup, "the setup hook").not.toBeNull();
    expect(setup![1]).not.toMatch(/updat/i);
    // Only registering the plugin and its state, which do nothing by themselves.
    const rest = lib
      .replace("pub mod updates;", "")
      .replace(".plugin(tauri_plugin_updater::Builder::new().build())", "")
      .replace(".manage(updates::Updates::default())", "")
      .replace(/updates::update_(status|check|download|install)\b/g, "");
    expect(rest.match(/updat\w*/gi) ?? []).toEqual([]);
  });

  it("reaches the update server only from the check and download commands", () => {
    // `.updater()` builds the client; `.check()` and `.download(` go online.
    const calls = [...updates.matchAll(/\.(updater|check|download)\(/g)].map((found) => found[1]);
    expect(calls.sort()).toEqual(["check", "download", "updater"]);
    expect(rustFunction(updates, "update_check")).toMatch(/app\.updater\(\)[\s\S]*\.check\(\)\.await/);
    expect(rustFunction(updates, "update_download")).toMatch(/\.download\(/);
    // Status only reads.
    expect(rustFunction(updates, "update_status")).not.toMatch(/updater|check|download|install|spawn/);
  });

  it("spawns nothing and waits on no timer", () => {
    for (const [name, text] of [["lib.rs", lib], ["updates.rs", updates]] as const) {
      expect(text, name).not.toMatch(/async_runtime::spawn|tokio::spawn|thread::sleep|tokio::time/);
    }
  });

  it("names exactly one place to look for updates, the releases' latest.json, and the public key only", () => {
    const config = JSON.parse(read("src-tauri", "tauri.conf.json")) as {
      plugins: { updater: { endpoints: string[]; pubkey: string } };
    };
    expect(config.plugins.updater.endpoints).toEqual([
      "https://github.com/nwilps/write-ist/releases/latest/download/latest.json",
    ]);
    // A minisign public key, base64: never the secret one.
    expect(Buffer.from(config.plugins.updater.pubkey, "base64").toString("utf8")).toMatch(/^untrusted comment: minisign public key/);
  });

  it("gives the webview none of the updater plugin's own permissions", () => {
    expect(read("src-tauri", "capabilities", "default.json")).not.toMatch(/updater/);
  });
});

describe("the window checks for updates only when asked (TypeScript)", () => {
  const app = sources(join(root, "app", "src"), ".ts").map((path) => ({ file: relative(root, path), text: code(readFileSync(path, "utf8")) }));

  it("invokes the update commands from `updates.ts` alone", () => {
    for (const { file, text } of app) {
      if (file === join("app", "src", "updates.ts")) continue;
      expect(text, file).not.toMatch(/update_(check|download|install|status)/);
      expect(text, file).not.toMatch(/plugin-updater|plugin:updater/);
    }
  });

  it("calls the store's check and update only from About's two buttons", () => {
    const callers = app.filter(({ text }) => /\bupdates\.(check|update)\(/.test(text)).map(({ file }) => file);
    expect(callers).toEqual([join("app", "src", "screens", "settings.ts")]);
    const settings = app.find(({ file }) => file === callers[0])!.text;
    expect([...settings.matchAll(/^.*\bupdates\.(check|update)\(.*$/gm)].map((line) => line[0].trim())).toEqual([
      'check.addEventListener("click", () => void updates.check());',
      'update.addEventListener("click", () => void updates.update());',
    ]);
  });

  it("makes no network request of its own: the Rust commands do, when clicked", () => {
    const text = code(read("app", "src", "updates.ts"));
    expect(text).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|https?:\/\//);
    expect(text).not.toMatch(/setTimeout|requestIdleCallback/);
  });
});
