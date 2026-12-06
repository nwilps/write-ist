/**
 * **Every stylesheet rule WebKit needs its own spelling of, has it** (2026-12-06).
 *
 * Write-ist runs in WebKit on every platform but Windows: WebKitGTK on Linux
 * and WKWebView on a Mac. WebKit still knows `user-select` only as
 * `-webkit-user-select` (asked of macOS 27's own WebKit: `CSS.supports` is
 * false for the plain name), so each `user-select: none` written alone did
 * nothing there, and the page numbers, Home's cards and Plan's cards could be
 * selected as text. Nothing adds the prefix in the build (`vite.config.ts`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const APP = join(import.meta.dirname, "..", "..", "app", "src");

function stylesheets(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return stylesheets(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

/** Each rule's body, `{ … }`, with comments taken out. */
function rules(css: string): string[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\{([^{}]*)\}/g)].map((match) => match[1] ?? "");
}

describe("the app's stylesheets", () => {
  it("are found", () => {
    expect(stylesheets(APP).length).toBeGreaterThan(5);
  });

  it("say user-select the way WebKit reads it, wherever they say it", () => {
    const missing: string[] = [];
    for (const path of stylesheets(APP)) {
      for (const body of rules(readFileSync(path, "utf8"))) {
        const plain = /(?:^|[;\s])user-select:\s*([a-z-]+)/.exec(body)?.[1];
        if (plain === undefined) continue;
        const webkit = /-webkit-user-select:\s*([a-z-]+)/.exec(body)?.[1];
        if (webkit !== plain) missing.push(`${path.slice(APP.length + 1)}: user-select: ${plain}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
