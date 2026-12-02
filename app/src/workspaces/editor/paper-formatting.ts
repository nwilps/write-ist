/**
 * A project's own formatting as the paper's stylesheet reads it: attributes on
 * the manuscript, which `editor.css` draws by. What the choices are, and which
 * attributes say them, is the surface's (`Surface.paper.attributes`,
 * ADR-0046); the Editor puts them on the paper.
 */
import type { HostedSurface } from "../../surfaces/index.ts";
import { FIRST_SURFACE } from "../../surfaces/index.ts";

type Formatting = HostedSurface["paper"]["defaultFormatting"];

export function formattingAttributes(formatting: Formatting, surface: HostedSurface = FIRST_SURFACE): Record<string, string> {
  return surface.paper.attributes(formatting);
}
