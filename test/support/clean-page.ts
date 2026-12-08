/**
 * Run after every test file that shares its process with others
 * (`vitest.config.ts`). Those files share one page as well, and whatever one
 * leaves in it is in the next file's page: that file then fails for a reason
 * that is not its own, and only when the two happen to run in the same
 * process. So a file must leave the page as it found it, and this fails the
 * file that does not, by name.
 */
import { afterAll, expect, vi } from "vitest";

afterAll(() => {
  const fakeClock = vi.isFakeTimers();
  vi.useRealTimers();
  expect(fakeClock, "the fake clock is still running").toBe(false);
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const left = [
    ...[...document.body.childNodes].map((node) => `in the body: ${node.nodeName}`),
    ...[...document.head.childNodes].map((node) => `in the head: ${node.nodeName}`),
    // An empty `style` is what taking the last property off leaves; it styles nothing.
    ...[...root.attributes].filter((a) => !(a.name === "style" && root.style.length === 0)).map((a) => `on the root: ${a.name}`),
    ...[...document.body.attributes].map((a) => `on the body: ${a.name}`),
    ...Object.getOwnPropertyNames(navigator).map((name) => `on the navigator: ${name}`),
  ];
  // Cleared before failing, so the next file is not blamed for this one's leftovers too.
  document.body.replaceChildren();
  document.head.replaceChildren();
  for (const { name } of [...root.attributes]) root.removeAttribute(name);
  for (const { name } of [...document.body.attributes]) document.body.removeAttribute(name);
  for (const name of Object.getOwnPropertyNames(navigator)) Reflect.deleteProperty(navigator, name);
  expect(left, "left in the page for the next file").toEqual([]);
});
