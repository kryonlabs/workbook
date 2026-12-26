// What the grid draws over its cells: merged ranges, the selection outline
// and fill handle, the fill preview, the formula's reference outlines,
// embedded charts and the in-cell editor. Each overlay is pinned to the grid
// by a zero-height layer and its margins.

import type { Element } from "ziran";
import { fontPixels, styleAt } from "../cells";
import type { MergedArea } from "../cells";
import { chartPlacements } from "../charts";
import { fillHandle, fillPreview } from "../fill";
import {
  columnLeft,
  columnOnScreen,
  columnWidth,
  lastVisibleColumn,
  rangeBounds,
  rowHeight,
  rowHidden,
  rowOnScreen,
  rowTop
} from "../layout";
import { referenceOutlines } from "../picker";
import { formulaEditing, showingSelection } from "../state";
import type { Rect, WorkbookState } from "../state";
import { lookStyle } from "./grid-cells";

// Places `rect`, given in window coordinates, relative to the grid's corner.
function place(wb: WorkbookState, rect: Rect, width: number, height: number): string {
  const bounds = wb.view.layout.bounds;
  return (
    `margin-left:${rect.x - bounds.x}px;margin-top:${rect.y - bounds.y}px;` +
    `width:${width}px;height:${height}px`
  );
}

function pin(key: string, content: Element): Element {
  return (
    <div key={key} className="wb-pin">
      {content}
    </div>
  );
}

function outline(
  wb: WorkbookState,
  key: string,
  bounds: Rect,
  color: string,
  thickness: number
): Element | null {
  const inner = thickness * 2;
  if (bounds.width <= inner || bounds.height <= inner) {
    return null;
  }
  const style =
    place(wb, bounds, bounds.width - inner, bounds.height - inner) +
    `;border-width:${thickness}px` +
    (color ? `;border-color:${color}` : "");
  return pin(key, <div className="wb-outline" style={style} />);
}

function add(out: Element[], element: Element | null): void {
  if (element) {
    out.push(element);
  }
}

function mergedCells(wb: WorkbookState, merged: MergedArea[], out: Element[]): void {
  for (let index = 0; index < merged.length; index += 1) {
    const area = merged[index];
    const bounds = area.bounds;
    const width = bounds.width - 1;
    const height = bounds.height - 1;
    const style =
      place(wb, bounds, width, height) +
      `;line-height:${height}px;` +
      lookStyle(area.look, height);
    out.push(
      pin(
        area.key,
        <div
          className={area.look.selected ? "wb-cell wb-range" : "wb-cell"}
          style={style}
        >
          {area.look.text}
        </div>
      )
    );
  }
}

function selectionMarks(wb: WorkbookState, out: Element[]): void {
  const selection = wb.selection;
  const top = Math.min(selection.row, selection.endRow);
  const left = Math.min(selection.column, selection.endColumn);
  const bottom = Math.max(selection.row, selection.endRow);
  const right = Math.max(selection.column, selection.endColumn);
  const bounds = rangeBounds(wb.view.layout, top, left, bottom, right);
  add(out, outline(wb, "selection", bounds, "", 2));
  const handle = fillHandle(wb);
  if (handle.width > 0) {
    const knob = { x: handle.x + 2, y: handle.y + 2, width: 7, height: 7 };
    out.push(
      pin("fillhandle", <div className="wb-handle" style={place(wb, knob, 7, 7)} />)
    );
  }
  add(out, outline(wb, "fillpreview", fillPreview(wb), "rgba(37,99,235,0.55)", 1));
}

function referenceMarks(wb: WorkbookState, out: Element[]): void {
  const outlines = referenceOutlines(wb);
  for (let index = 0; index < outlines.length; index += 1) {
    const mark = outlines[index];
    add(out, outline(wb, "ref" + String(index), mark.bounds, mark.color, 1));
  }
}

function chartImages(wb: WorkbookState, out: Element[]): void {
  const placements = chartPlacements(wb);
  for (let index = 0; index < placements.length; index += 1) {
    const chart = placements[index];
    if (chart.view) {
      out.push(pin(chart.key,
        <div className="wb-chart" style={place(wb, chart, chart.width, chart.height)}>
          {chart.view}
        </div>
      ));
      continue;
    }
    if (!chart.image) continue;
    out.push(
      pin(
        chart.key,
        <img
          className="wb-chart"
          src={chart.image}
          width={chart.width}
          height={chart.height}
          style={place(wb, chart, chart.width, chart.height)}
        />
      )
    );
  }
}

// An estimate of how wide text draws, to size the in-cell editor and place
// its caret.
function textWidth(text: string): number {
  let width = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code >= 128 || code === 109 || code === 87 || code === 77) {
      width += 9;
    } else if ("ijl!.,:;|".indexOf(text.charAt(at)) >= 0) {
      width += 3;
    } else if (code >= 65 && code <= 90) {
      width += 8;
    } else {
      width += 6;
    }
  }
  return width;
}

// The edited text drawn over its cell, growing to the right as it gets longer.
function inlineEditor(wb: WorkbookState, out: Element[]): void {
  const selection = wb.selection;
  const layout = wb.view.layout;
  const shown =
    wb.edit.focused &&
    showingSelection(wb) &&
    !rowHidden(wb, selection.row) &&
    rowOnScreen(layout, selection.row) &&
    columnOnScreen(layout, selection.column);
  if (!shown) {
    return;
  }
  const text = wb.edit.text;
  const x = columnLeft(layout, selection.column);
  const y = rowTop(layout, selection.row);
  const height = rowHeight(wb, selection.row);
  const room = columnLeft(layout, lastVisibleColumn(layout) + 1) - x;
  const width = Math.min(
    Math.max(columnWidth(wb, selection.column), textWidth(text) + 16),
    room
  );
  const caret = 4 + textWidth(text.slice(0, Math.min(wb.edit.caret, text.length)));
  const style = styleAt(wb, selection.row, selection.column);
  const inner = height - 2;
  const box = place(wb, { x, y, width, height }, width - 2, inner);
  out.push(
    pin(
      "inline",
      <div className="wb-inline" style={box + `;font-size:${fontPixels(style)}px`}>
        <div
          className="wb-inline-text"
          style={`width:${width - 10}px;height:${inner}px;line-height:${inner}px;padding:0 4px`}
        >
          {text}
        </div>
        <div className="wb-pin" style={`margin-top:${3 - inner}px`}>
          <div
            className="wb-caret"
            style={`margin-left:${Math.min(caret, width - 3)}px;height:${Math.max(4, height - 10)}px`}
          />
        </div>
      </div>
    )
  );
}

export function gridOverlays(wb: WorkbookState, merged: MergedArea[]): Element[] {
  const out: Element[] = [];
  mergedCells(wb, merged, out);
  const here = showingSelection(wb);
  if (here && !wb.edit.focused && wb.selection.axis === "cells") {
    selectionMarks(wb, out);
  }
  if (here && formulaEditing(wb)) {
    referenceMarks(wb, out);
  }
  chartImages(wb, out);
  inlineEditor(wb, out);
  return out;
}
