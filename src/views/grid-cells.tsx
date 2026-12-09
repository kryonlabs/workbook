// The grid's header row and cell rows for the shown part of the sheet. Rows
// are flex rows of fixed-size cells; the 1px gaps between cells and the
// bottom pixel of each row show as grid lines.

import type { Element } from "ziran";
import { columnName } from "ziran/formula/reference";
import { cellLook, mergeAt, mergedArea } from "../cells";
import type { CellLook, MergedArea } from "../cells";
import {
  columnWidth,
  contentColumns,
  contentRows,
  lastVisibleColumn,
  lastVisibleRow,
  rowHeight,
  rowHidden
} from "../layout";
import { HeaderHeight, RowHeaderWidth } from "../metrics";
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

export function lookStyle(look: CellLook): string {
  let style = `background:${look.fill};color:${look.ink};font-size:${look.fontSize}px`;
  if (look.bold) {
    style += ";font-weight:700";
  }
  if (look.italic) {
    style += ";font-style:italic";
  }
  if (look.align !== "left") {
    style += ";text-align:" + look.align;
  }
  return style;
}

function headerRow(wb: WorkbookState, lastColumn: number): Element {
  const layout = wb.view.layout;
  const height = HeaderHeight - 1;
  const highlight = showingSelection(wb) && wb.selection.axis === "columns";
  const cells: Element[] = [
    <div key="corner" className="wb-head" style={size(RowHeaderWidth - 1, height)} />
  ];
  for (let column = layout.firstColumn; column <= lastColumn; column += 1) {
    const width = columnWidth(wb, column);
    if (width <= 0) {
      continue;
    }
    const selected = highlight && column === wb.selection.column;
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
  const highlight = showingSelection(wb) && wb.selection.axis === "rows";
  const selected = highlight && row === wb.selection.row;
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
    if (merge) {
      const area = mergedArea(wb, merge, row, column);
      if (area) {
        merged.push(area);
      }
    }
    cells.push(
      <div
        key={`cell${row}_${column}`}
        className="wb-cell"
        style={size(width - 1, height - 1) + ";" + lookStyle(look)}
      >
        {merge ? "" : look.text}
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
