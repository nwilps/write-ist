import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

// Most test files take turns in a few shared workers, threads, rather than each
// starting a process of its own with a fresh page: starting two hundred of
// those was a fifth of the suite's time. Some cannot share, and get a process
// each:
// - a file that swaps a piece of the app with `vi.mock`, because a shared
//   worker loads the app once, and the swap would reach every file after it,
//   or miss the app already loaded;
// - the files named here, each for the reason given.
const OWN_PROCESS = [
  // Starts the key timing log, which runs until the app closes and cannot be stopped.
  "test/editor/key-timing.test.ts",
  // These change the time zone, which a thread cannot: it is the process's.
  "test/goals/day.test.ts",
  "test/project/ledger.test.ts",
];
const swapsModules = readdirSync("test", { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".test.ts"))
  .map((name) => join("test", name).replaceAll("\\", "/"))
  .filter((path) => readFileSync(path, "utf8").includes("vi.mock("));
const own = [...OWN_PROCESS, ...swapsModules];

export default defineConfig({
  test: {
    // Fixtures are large; a slow first parse should not be read as a hang.
    testTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: "shared",
          include: ["test/**/*.test.ts"],
          exclude: own,
          pool: "threads",
          isolate: false,
          // Fails a file that leaves something in the page the next file would get.
          setupFiles: ["test/support/clean-page.ts"],
        },
      },
      { extends: true, test: { name: "own", include: own, pool: "forks" } },
    ],
  },
});
