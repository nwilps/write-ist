/**
 * Waiting for work that writes real files in a temporary folder.
 *
 * The condition is the signal — a dialog gone once its lock has landed, a
 * note's words in its file — and the wait ends the moment it holds. What this
 * sets is only how long before the work is called hung: `vi.waitFor`'s own
 * second was shorter than a chain of writes takes on a slow CI runner's disk
 * (Windows, the Intel Mac), and those tests failed at random while the app was
 * still, correctly, at work.
 */
import { vi } from "vitest";

/** Long enough for a slow runner's disk, well inside the suite's 30 seconds a test. */
export const ON_DISK = { timeout: 10_000, interval: 20 } as const;

/** `vi.waitFor`, for a condition that comes true once files have been written. */
export function waitOnDisk<T>(check: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(check, ON_DISK);
}
