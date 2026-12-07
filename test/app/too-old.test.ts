// @vitest-environment jsdom
/**
 * **Too old a webview says so, instead of showing nothing**
 * (`app/public/too-old.js`, 2026-12-06).
 *
 * macOS 12 as it shipped has Safari 15.6's WebKit, which cannot read the
 * application's module at all (a lookbehind), so the window was empty and the
 * writer was told nothing. Checked in a macOS 12.7.6 virtual machine: the
 * module failed with "Invalid regular expression: invalid group specifier
 * name", and with that one expression taken out it ran.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = readFileSync(join(import.meta.dirname, "..", "..", "app", "public", "too-old.js"), "utf8");
const INDEX = readFileSync(join(import.meta.dirname, "..", "..", "app", "index.html"), "utf8");

type Can = { regex: (source: string) => boolean; css: (property: string, value: string) => boolean };
type Missing = (can: Can) => readonly string[];

/** Run the script on a page with an `#app`, in a webview that supports CSS `supports`. */
function run(supports: (property: string, value: string) => boolean, platform = "MacIntel"): Missing {
  document.body.innerHTML = '<div id="app"></div>';
  Object.defineProperty(window, "CSS", { value: { supports }, configurable: true });
  Object.defineProperty(navigator, "platform", { value: platform, configurable: true });
  new Function(SCRIPT)();
  return (window as unknown as { writeIstMissing: Missing }).writeIstMissing;
}

// What `run` and the script change outside the body, put back for the next file in this process.
const before = { css: Object.getOwnPropertyDescriptor(window, "CSS"), platform: Object.getOwnPropertyDescriptor(navigator, "platform") };
const putBack = (on: object, name: string, was: PropertyDescriptor | undefined): void => {
  if (was === undefined) Reflect.deleteProperty(on, name);
  else Object.defineProperty(on, name, was);
};

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  putBack(window, "CSS", before.css);
  putBack(navigator, "platform", before.platform);
  Reflect.deleteProperty(window, "writeIstMissing");
});

describe("a webview that has everything Write-ist needs", () => {
  it("is left alone: nothing is shown before the application draws", () => {
    run(() => true);
    expect(document.getElementById("app")?.childNodes.length).toBe(0);
  });
});

describe("a webview that lacks some of it", () => {
  it("is named for each thing it lacks", () => {
    const missing = run(() => true);
    expect(missing({ regex: () => false, css: () => true })).toEqual(["lookbehind in regular expressions"]);
    expect(missing({ regex: () => true, css: () => false })).toEqual(["color-mix()", "container queries"]);
    expect(missing({ regex: () => true, css: () => true })).toEqual([]);
  });

  it("on a Mac, tells the writer to update Safari, and that their work is safe", () => {
    run(() => false, "MacIntel");
    const shown = document.getElementById("app")?.textContent ?? "";
    expect(shown).toContain("Safari 16.4 or later");
    expect(shown).toContain("Software Update");
    expect(shown).toContain("nothing was opened or changed");
    expect(shown).toContain("color-mix()");
  });

  it("on Linux, points at WebKitGTK instead", () => {
    run(() => false, "Linux x86_64");
    const shown = document.getElementById("app")?.textContent ?? "";
    expect(shown).toContain("WebKitGTK");
    expect(shown).not.toContain("Safari");
  });
});

describe("the page", () => {
  it("runs the check as a plain script, before the application's module", () => {
    const check = INDEX.indexOf('<script src="/too-old.js"></script>');
    const module = INDEX.indexOf('<script type="module"');
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(module);
  });

  it("is written so the oldest webview can read it: no arrows, no let or const, no classes", () => {
    const code = SCRIPT.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/=>|\blet\b|\bconst\b|\bclass\b|`/);
  });
});
