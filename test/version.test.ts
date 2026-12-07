/**
 * One version, in the three places that carry it: `package.json`,
 * `src-tauri/tauri.conf.json` (what the app and the updater read) and
 * `src-tauri/Cargo.toml`. A release is tagged `v` and that version
 * (`docs/RELEASING.md`), and the release workflow refuses a tag that differs.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(path, "utf8");

describe("the version", () => {
  const npm = (JSON.parse(read("package.json")) as { version: string }).version;
  const tauri = (JSON.parse(read("src-tauri/tauri.conf.json")) as { version: string }).version;
  const cargo = /^\[package\][\s\S]*?^version = "([^"]+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1];
  const lock = (JSON.parse(read("package-lock.json")) as { version: string }).version;

  it("is the same in package.json, tauri.conf.json and Cargo.toml", () => {
    expect({ tauri, cargo, lock }).toEqual({ tauri: npm, cargo: npm, lock: npm });
  });

  it("is a plain X.Y.Z", () => {
    expect(npm).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("is the one Cargo.lock records for the shell", () => {
    expect(read("src-tauri/Cargo.lock")).toContain(`name = "write-ist"\nversion = "${npm}"`);
  });
});
