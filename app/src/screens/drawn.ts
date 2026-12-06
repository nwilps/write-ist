/**
 * Two small pieces every screen and workspace was writing for itself (the
 * toolbox survey, 1a): a Lucide icon drawn for a sighted reader only, and a
 * timing token read in milliseconds. Both are in the toolbox's public module.
 */
import {
  ArrowBigUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  ChevronUp,
  Command,
  CornerDownLeft,
  createElement,
  Delete,
  Option,
  type IconNode,
} from "lucide";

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
 * The key symbols a Mac's hints are written with, each drawn as its Lucide icon
 * (Noah's choice, 2026-12-06: every icon in Write-ist is Lucide's, ADR-0035).
 * ⌦ is ⌫ facing the other way, as on the key.
 */
const KEY_ICONS: Readonly<Record<string, { readonly node: IconNode; readonly mirrored?: true }>> = {
  "⌘": { node: Command },
  "⌥": { node: Option },
  "⇧": { node: ArrowBigUp },
  "⌃": { node: ChevronUp },
  "↩": { node: CornerDownLeft },
  "⇥": { node: ArrowRightToLine },
  "⌫": { node: Delete },
  "⌦": { node: Delete, mirrored: true },
  "↑": { node: ArrowUp },
  "↓": { node: ArrowDown },
  "←": { node: ArrowLeft },
  "→": { node: ArrowRight },
};

/**
 * A key hint's text (`[⇧⌘Z]`, `⌥↩ jump`) to put on the screen, its key symbols
 * drawn as Lucide icons. Each symbol is kept as text beside its icon, hidden
 * from sight only, so a screen reader still reads it and the hint's text is
 * what it was. Text with no such symbol, every other keyboard's, is left as it is.
 */
export function keysDrawn(text: string): Node[] {
  const drawn: Node[] = [];
  let plain = "";
  for (const character of text) {
    const glyph = KEY_ICONS[character];
    if (glyph === undefined) {
      plain += character;
      continue;
    }
    if (plain !== "") drawn.push(document.createTextNode(plain));
    plain = "";
    const svg = icon(glyph.node, glyph.mirrored === true ? "key-glyph__icon key-glyph__icon--mirrored" : "key-glyph__icon");
    const said = document.createElement("span");
    said.className = "key-glyph__said";
    said.textContent = character;
    const symbol = document.createElement("span");
    symbol.className = "key-glyph";
    symbol.append(svg, said);
    drawn.push(symbol);
  }
  if (plain !== "") drawn.push(document.createTextNode(plain));
  return drawn;
}

/** Put a key hint's text in `target` in place of what it held (`keysDrawn`). */
export function drawKeys(target: Element, text: string): void {
  target.replaceChildren(...keysDrawn(text));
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
