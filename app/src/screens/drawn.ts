/**
 * Two small pieces every screen and workspace was writing for itself (the
 * toolbox survey, 1a): a Lucide icon drawn for a sighted reader only, and a
 * timing token read in milliseconds. Both are in the toolbox's public module.
 */
import { createElement, type IconNode } from "lucide";

/**
 * A Lucide icon (ADR-0035) with the class given, hidden from a screen reader:
 * the button or label it sits in says what it is.
 */
export function icon(node: IconNode, className: string): SVGElement {
  const drawn = createElement(node, { class: className });
  drawn.setAttribute("aria-hidden", "true");
  return drawn;
}

/**
 * A duration token's value in milliseconds (`--duration-saving: 3s` is 3000),
 * read from the stylesheet so a wait and the animation it waits on cannot drift
 * apart; or `fallback` where there is no stylesheet, or no such token.
 */
export function tokenMilliseconds(name: string, fallback: number): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount) || amount < 0) return fallback;
  return value.endsWith("ms") ? amount : value.endsWith("s") ? amount * 1000 : fallback;
}
