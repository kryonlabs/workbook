// The grid's header row and cell rows for the shown part of the sheet. Rows
// are flex rows of fixed-size cells; the 1px gaps between cells and the
// bottom pixel of each row show as grid lines.

import type { Element } from "ziran";
import { ratingIcon } from "./star";
import { cssColor } from "../colors";
import { columnName } from "ziran/formula/reference";
import { cellLook, mergeAt, mergedArea, styleAt } from "../cells";
import type { CellLook, MergedArea } from "../cells";
import {
  columnWidth,
  contentColumns,
  contentRows,
  lastVisibleColumn,
  lastVisibleRow,
  rowHeight,
  rowHidden,
  rangeBounds
} from "../layout";
import { HeaderHeight, RowHeaderWidth } from "../metrics";
import { bottomRow, leftColumn, rightColumn, topRow } from "../selection";
import { showingSelection } from "../state";
import type { WorkbookState } from "../state";

// A parent element holds at most 128 children, so rows go into groups.
const RowsPerGroup = 96;

export interface GridRows {
  rows: Element[];
  height: number;
  merged: MergedArea[];
}

function size(width: number, height: number): string {
  return `width:${width}px;height:${height}px;line-height:${height}px`;
}

function border(side: string, width: number, rgba: number, doubleLine: number): string {
  const line = doubleLine ? "double" : "solid";
  return width > 0 ? `;border-${side}:${width}px ${line} ${cssColor(rgba)}` : "";
}

export function cellContent(look: CellLook, height: number) {
  const style = look.style;
  if (!style) return look.text;
  if (!style.iconSet && !style.dataBarRgba) return style.hideValue ? "" : look.text;
  const side = Math.max(1, Math.min(height, look.fontSize + 3));
  const icon = style.iconSet ? ratingIcon(style.iconSet, style.iconIndex ?? 0, side) : null;
  const start = style.dataBarStart ?? 0, end = style.dataBarEnd ?? 0;
  if (!icon && !style.dataBarRgba) return look.text;
  return (
    <div style={`position:relative;display:flex;flex-direction:row;align-items:center;height:${height}px;gap:3px`}>
      {style.dataBarRgba && start !== end ? (
        <div style={`position:absolute;top:1px;bottom:1px;left:${Math.min(start, end) * 100}%;width:${Math.abs(start - end) * 100}%;background-color:${cssColor(style.dataBarRgba)}`} />
      ) : null}
      {icon}
      {style.hideValue ? null : <div style={`position:relative;flex:1;text-align:${look.align}`}>{look.text}</div>}
    </div>
  );
}

export function lookStyle(look: CellLook, height = 0): string {
  const cell = look.style;
  const script = cell?.script || 0;
  const size = script ? Math.round(look.fontSize * 0.75) : look.fontSize;
  let style = `font-size:${size}px`;
  if (look.fill) {
    style += `;background:${look.fill};color:${look.ink}`;
  }
  if (cell) {
    const family = cell.fontName;
    if (family === "Noto Serif" || family === "Serif") {
      style += ";font-family:serif";
    } else if (family === "DejaVu Sans Mono" || family === "Monospace") {
      style += ";font-family:monospace";
    }
    if (cell.indent) {
      style += `;padding-left:${Math.min(cell.indent, 15) * size + 4}px`;
    }
    if (height && (script || cell.alignV || cell.wrap)) {
      const line = Math.min(height, Math.ceil(size * 1.2));
      const gap = height - line;
      const top = script
        ? script > 0
          ? 0
          : gap
        : cell.alignV === 1 || cell.wrap
          ? 0
          : cell.alignV === 4
            ? Math.floor(gap / 2)
            : gap;
      style += `;line-height:${line}px;padding-top:${top}px`;
    }
    if (cell.wrap) {
      style += ";white-space:normal";
    }
    const doubles = cell.doubleBorders || 0;
    style +=
      border("top", cell.borderTopWidth || 0, cell.borderTopRgba || 0, doubles & 1) +
      border("bottom", cell.borderBottomWidth || 0, cell.borderBottomRgba || 0, doubles & 2) +
      border("left", cell.borderLeftWidth || 0, cell.borderLeftRgba || 0, doubles & 4) +
      border("right", cell.borderRightWidth || 0, cell.borderRightRgba || 0, doubles & 8);
  }
  if (look.bold) {
    style += ";font-weight:700";
  }
  if (look.italic) {
    style += ";font-style:italic";
  }
  if (look.underline) {
    style += ";text-decoration:underline";
  }
  if (look.align !== "left") {
    style += ";text-align:" + look.align;
  }
  return style;
}

function headerRow(wb: WorkbookState, lastColumn: number): Element {
  const layout = wb.view.layout;
  const height = HeaderHeight - 1;
  const highlight = showingSelection(wb) && wb.selection.axis !== "rows";
  const cells: Element[] = [
    <div key="corner" className="wb-head" style={size(RowHeaderWidth - 1, height)} />
  ];
  for (let column = layout.firstColumn; column <= lastColumn; column += 1) {
    const width = columnWidth(wb, column);
    if (width <= 0) {
      continue;
    }
    const selected = highlight && column >= leftColumn(wb) && column <= rightColumn(wb);
    cells.push(
      <div
        key={"col" + String(column)}
        className={"wb-head" + (selected ? " wb-head-selected" : "")}
        style={size(width - 1, height)}
      >
        {columnName(column)}
      </div>
    );
  }
  cells.push(
    <div key="blank" className="wb-blank" style={`height:${HeaderHeight}px`} />
  );
  return (
    <div
      key="header"
      className="wb-row wb-header-row"
      style={`height:${HeaderHeight}px`}
    >
      {cells}
    </div>
  );
}

function cellRow(
  wb: WorkbookState,
  row: number,
  height: number,
  lastColumn: number,
  merged: MergedArea[]
): Element {
  const layout = wb.view.layout;
  const highlight = showingSelection(wb) && wb.selection.axis !== "columns";
  const selected = highlight && row >= topRow(wb) && row <= bottomRow(wb);
  const cells: Element[] = [
    <div
      key="head"
      className={"wb-head" + (selected ? " wb-head-selected" : "")}
      style={size(RowHeaderWidth - 1, height - 1)}
    >
      {String(row + 1)}
    </div>
  ];
  for (let column = layout.firstColumn; column <= lastColumn; column += 1) {
    const width = columnWidth(wb, column);
    if (width <= 0) {
      continue;
    }
    const look = cellLook(wb, row, column);
    const merge = mergeAt(wb, row, column);
    // Center Across Selection leaves the individual cells editable. Draw the
    // label once, across adjacent empty cells with the same alignment.
    let spans = false;
    if (!merge && look.style?.alignH === 64 && look.text && wb.book) {
      let end = column;
      while (
        end < lastColumn &&
        styleAt(wb, row, end + 1)?.alignH === 64 &&
        !wb.book.cellDisplay(wb.view.sheet, row, end + 1) &&
        !mergeAt(wb, row, end + 1)
      ) {
        end++;
      }
      if (end > column) {
        spans = true;
        merged.push({
          key: `across${row}_${column}`,
          bounds: rangeBounds(layout, row, column, row, end),
          look
        });
      }
    }
    if (merge) {
      const area = mergedArea(wb, merge, row, column);
      if (area) {
        merged.push(area);
      }
    }
    cells.push(
      <div
        key={`cell${row}_${column}`}
        className={look.selected ? "wb-cell wb-range" : "wb-cell"}
        style={size(width - 1, height - 1) + ";" + lookStyle(look, height - 1)}
      >
        {merge || spans ? "" : cellContent(look, height - 1)}
      </div>
    );
  }
  cells.push(<div key="blank" className="wb-blank" style={`height:${height}px`} />);
  return (
    <div key={"row" + String(row)} className="wb-row" style={`height:${height}px`}>
      {cells}
    </div>
  );
}

function hiddenRowBar(row: number, height: number): Element {
  return (
    <div
      key={"hidden" + String(row)}
      className="wb-hidden-row"
      style={`height:${height}px`}
    >
      <div className="wb-hidden-row-line" />
    </div>
  );
}

// Header and rows for the shown part of the sheet, grouped to respect the
// child limit, with their total height and the merged ranges to draw over them.
export function gridRows(wb: WorkbookState): GridRows {
  const layout = wb.view.layout;
  const lastRow = Math.min(contentRows(wb) - 1, lastVisibleRow(layout));
  const lastColumn = Math.min(contentColumns(wb) - 1, lastVisibleColumn(layout));
  const merged: MergedArea[] = [];
  const groups: Element[] = [];
  let group: Element[] = [headerRow(wb, lastColumn)];
  let height = HeaderHeight;
  for (let row = layout.firstRow; row <= lastRow; row += 1) {
    const rowSize = rowHeight(wb, row);
    if (rowSize <= 0) {
      continue;
    }
    group.push(
      rowHidden(wb, row)
        ? hiddenRowBar(row, rowSize)
        : cellRow(wb, row, rowSize, lastColumn, merged)
    );
    height += rowSize;
    if (group.length === RowsPerGroup) {
      groups.push(
        <div key={"rows" + String(groups.length)} className="wb-rows">
          {group}
        </div>
      );
      group = [];
    }
  }
  if (group.length > 0) {
    groups.push(
      <div key={"rows" + String(groups.length)} className="wb-rows">
        {group}
      </div>
    );
  }
  return { rows: groups, height, merged };
}
