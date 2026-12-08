/**
 * Up and Down beside a seam inside an element (#92, `seam-caret.ts`): the
 * caret crosses the seam a line at a time, to the same place across, as in a
 * plain paragraph, and the place across is kept over the next presses.
 *
 * jsdom lays nothing out, so the paper's lines are played: each line of the
 * split element is a row of characters, the seam a tall gap between two rows.
 * What WebKitGTK's own keys did wrong there — Up two lines from the first word
 * after the seam, Up staying on the line from further across, Down skipping
 * the short last line before it — only the real window shows; the pull
 * request for #92 lists those checks, made on Xvfb at 1.0x and 1.16x.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextSelection } from "prosemirror-state";
import { DecorationSet, EditorView } from "prosemirror-view";
import { seamCaret, seamsAround } from "../../app/src/workspaces/editor/seam-caret.ts";
import { commandById, type CommandHost } from "../../app/src/workspaces/editor/commands.ts";
import { drawSheetBreak } from "../../app/src/workspaces/editor/sheet-break.ts";
import { editorStateFor } from "../../src/screenplay/editing.ts";
import { layout } from "../../src/screenplay/layout.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { sheetDecorations } from "../../src/screenplay/sheets.ts";
import { playWebviewLines } from "../support/webview-lines.ts";

// An invented script whose long action paragraph splits across the first two sheets.
const gulls = Array.from({ length: 22 }, (_, i) => `Gull ${i + 1} moves along the quiet harbour wall.`).join(" ");
const FOUNTAIN = [
  "INT. LIGHTHOUSE - NIGHT",
  "",
  ...Array.from({ length: 21 }, (_, i) => [`Wind rattles the glass number ${i + 1}.`, ""]).flat(),
  gulls,
  "",
  "EXT. HARBOUR - DAY",
  "",
  "The boats knock together.",
  "",
].join("\n");

/** Characters in a played line; a character is ten pixels across, a line sixteen high, the seam two hundred. */
const WIDTH = 56;
const SHORT = 20;
const LEFT = 100;
const ROW = 16;
const GAP = 200;

interface Row {
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

let views: EditorView[] = [];
afterEach(() => {
  for (const view of views) view.destroy();
  views = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** The paper, with its seams, and the split paragraph's lines played around the one seam inside it. */
function paper(): { view: EditorView; seams: DecorationSet; seam: number; rows: Row[] } {
  const state = editorStateFor(parse(FOUNTAIN));
  const seams = sheetDecorations(state.doc, layout(parse(FOUNTAIN)), drawSheetBreak);
  const view = new EditorView(document.body.appendChild(document.createElement("div")), {
    state,
    decorations: () => seams,
    handleScrollToSelection: () => true,
  });
  views.push(view);
  const paragraph = seams.find(0, state.doc.content.size, (spec: { seam?: boolean }) => spec.seam === true).find((widget) => {
    const $at = state.doc.resolve(widget.from);
    return $at.parent.inlineContent && $at.parentOffset > 0;
  });
  if (paragraph === undefined) throw new Error("The invented script no longer splits its long paragraph.");
  const seam = paragraph.from;
  const $seam = state.doc.resolve(seam);
  const start = $seam.start();
  const end = $seam.end();

  // Lines of WIDTH characters, broken afresh at the seam: the last line before it is a short one, of SHORT.
  const breaks = [start];
  for (let at = start + WIDTH; at < seam - SHORT; at += WIDTH) breaks.push(at);
  breaks.push(seam - SHORT, seam);
  for (let at = seam + WIDTH; at < end; at += WIDTH) breaks.push(at);
  const rows: Row[] = [];
  let top = 0;
  breaks.forEach((from, i) => {
    if (from === seam) top += GAP;
    rows.push({ from, to: breaks[i + 1] ?? end, top });
    top += ROW;
  });
  const rowOf = (pos: number, side: number): Row =>
    rows.find((row) => (side < 0 ? row.from < pos && pos <= row.to : row.from <= pos && pos < row.to)) ??
    (side < 0 ? rows[0]! : rows[rows.length - 1]!);
  view.coordsAtPos = (pos, side = 1) => {
    const row = rowOf(pos, side);
    const left = LEFT + (pos - row.from) * 10;
    return { left, right: left, top: row.top, bottom: row.top + ROW };
  };
  view.posAtCoords = ({ left, top: y }) => {
    const row = rows.find((each) => each.top <= y && y < each.top + ROW);
    if (row === undefined) return null;
    const pos = row.from + Math.max(0, Math.min(Math.round((left - LEFT) / 10), row.to - row.from));
    return { pos, inside: -1 };
  };
  return { view, seams, seam, rows };
}

const press = (key: "ArrowUp" | "ArrowDown", shiftKey = false): KeyboardEvent => new KeyboardEvent("keydown", { key, shiftKey });
const put = (view: EditorView, at: number): void => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));

describe("Up and Down beside a seam inside an element", () => {
  it("finds the seam inside the split paragraph, and none in a paragraph that does not split", () => {
    const { view, seams, seam } = paper();
    expect(seamsAround(view, seams, seam + 5)).toEqual([seam]);
    // The seam falls after a sentence: the text before it ends in a space.
    expect(view.state.doc.textBetween(seam - 1, seam)).toBe(" ");
    const plain = view.state.doc.resolve(3);
    expect(plain.parent.textContent).toBe("INT. LIGHTHOUSE - NIGHT");
    expect(seamsAround(view, seams, 3)).toEqual([]);
    expect(seamCaret().move(view, seams, press("ArrowUp"))).toBe(false);
  });

  it("goes up one line from the first word after the seam, to the start of the last line before it", () => {
    const { view, seams, seam, rows } = paper();
    const last = rows.findLast((row) => row.to === seam)!;
    put(view, seam);
    expect(seamCaret().move(view, seams, press("ArrowUp"))).toBe(true);
    expect(view.state.selection.head).toBe(last.from);
  });

  it("goes up from further across the first line after the seam, to the same place on the line before it, and on up", () => {
    const { view, seams, seam, rows } = paper();
    const caret = seamCaret();
    const last = rows.findLast((row) => row.to === seam)!;
    const above = rows[rows.indexOf(last) - 1]!;
    // Across, but not past the end of the short last line before the seam.
    const across = Math.floor((last.to - last.from) / 2);
    expect(across).toBeGreaterThan(1);
    put(view, seam + across);
    expect(caret.move(view, seams, press("ArrowUp"))).toBe(true);
    expect(view.state.selection.head).toBe(last.from + across);
    // The next Up keeps the place across, as the webview's own would.
    expect(caret.move(view, seams, press("ArrowUp"))).toBe(true);
    expect(view.state.selection.head).toBe(above.from + across);
    // From there on, Up is the webview's again: nothing beside the seam is left to make.
    expect(caret.move(view, seams, press("ArrowUp"))).toBe(false);
  });

  it("goes down through the short last line before the seam, keeping its place across", () => {
    const { view, seams, seam, rows } = paper();
    const caret = seamCaret();
    const last = rows.findLast((row) => row.to === seam)!;
    const above = rows[rows.indexOf(last) - 1]!;
    // Further across than the last line reaches.
    const across = last.to - last.from + 3;
    put(view, above.from + across);
    expect(caret.move(view, seams, press("ArrowDown"))).toBe(true);
    // The end of the last line is before the space the split leaves; the caret is not on the next sheet.
    expect(view.state.selection.head).toBe(seam - 1);
    expect(caret.move(view, seams, press("ArrowDown"))).toBe(true);
    expect(view.state.selection.head).toBe(seam + across);
    // And back up, the place across still kept.
    expect(caret.move(view, seams, press("ArrowUp"))).toBe(true);
    expect(view.state.selection.head).toBe(seam - 1);
    expect(caret.move(view, seams, press("ArrowUp"))).toBe(true);
    expect(view.state.selection.head).toBe(above.from + across);
  });

  it("carries a selection across the seam with Shift, and the selection holds only the writer's words", () => {
    const { view, seams, seam, rows } = paper();
    const last = rows.findLast((row) => row.to === seam)!;
    put(view, seam + 2);
    expect(seamCaret().move(view, seams, press("ArrowUp", true))).toBe(true);
    const { anchor, head, from, to } = view.state.selection;
    expect(anchor).toBe(seam + 2);
    expect(head).toBe(last.from + 2);
    const copied = view.state.doc.textBetween(from, to);
    expect(copied).toBe(view.state.doc.textBetween(last.from + 2, seam + 2));
    expect(copied).not.toMatch(/MORE|CONT'D|^\d+\.$/m);
  });

  it("leaves Ctrl, Alt and the other keys to the webview", () => {
    const { view, seams, seam } = paper();
    put(view, seam);
    const caret = seamCaret();
    expect(caret.move(view, seams, new KeyboardEvent("keydown", { key: "ArrowUp", ctrlKey: true }))).toBe(false);
    expect(caret.move(view, seams, new KeyboardEvent("keydown", { key: "ArrowLeft" }))).toBe(false);
    expect(view.state.selection.head).toBe(seam);
  });
});

describe("Up and Down Five Lines with the Editor's own line step", () => {
  it("takes each step the Editor makes first, and the webview's where it makes none", () => {
    const { view } = paper();
    put(view, 3);
    playWebviewLines(view);
    const asked: number[] = [];
    // The Editor's step moves on the second press only; the webview makes the rest.
    const lineStep = (_view: EditorView, direction: 1 | -1): boolean => {
      asked.push(direction);
      if (asked.length !== 2) return false;
      put(view, view.state.selection.head);
      return true;
    };
    const host = { view: () => view, lineStep } as unknown as CommandHost;
    commandById("five-lines-down")!.run(host, view.state.selection.head);
    expect(asked).toEqual([1, 1, 1, 1, 1]);
  });
});
