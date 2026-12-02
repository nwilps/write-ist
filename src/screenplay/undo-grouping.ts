/**
 * Undo grouping is the Editor's, for any surface (ADR-0046, *General*): it
 * lives in `src/editing/undo-grouping.ts`. Here so the screenplay's code and
 * its tests reach it where they always did.
 */
export * from "../editing/undo-grouping.ts";
