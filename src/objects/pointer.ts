import { rowAt, columnAt, rangeBounds } from "../layout";
import { HeaderHeight, RowHeaderWidth } from "../metrics";
import { invalidate, setStatus } from "../state";
import type { WorkbookState } from "../state";
import {
  choose,
  drawings,
  insert,
  moveDrawing,
  placement,
  tools,
  update
} from "./model";

const active = { sheet: -1, index: -1, dragging: false, row: 0, column: 0, x: 0, y: 0 };

export function currentObject(wb: WorkbookState): number {
  return active.sheet === wb.view.sheet ? active.index : -1;
}

export function dismissObject(): void {
  active.index = -1;
  active.dragging = false;
  placement.kind = -1;
  placement.row = -1;
}

export function pressObject(wb: WorkbookState, x: number, y: number): boolean {
  const layout = wb.view.layout;
  const row = rowAt(layout, y),
    column = columnAt(layout, x);
  if (y < layout.bounds.y + HeaderHeight || x < layout.bounds.x + RowHeaderWidth) {
    return false;
  }
  if (placement.kind >= 0) {
    placement.row = row;
    placement.column = column;
    placement.endRow = row;
    placement.endColumn = column;
    active.index = -1;
    invalidate(wb);
    return true;
  }
  const items = drawings(wb);
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    const area = rangeBounds(
      layout,
      item.row,
      item.column,
      item.endRow,
      item.endColumn
    );
    if (
      x < area.x + 2 ||
      x >= area.x + area.width - 2 ||
      y < area.y + 2 ||
      y >= area.y + area.height - 2
    ) {
      continue;
    }
    active.sheet = wb.view.sheet;
    active.index = i;
    active.dragging = true;
    active.row = row;
    active.column = column;
    active.x = x;
    active.y = y;
    setStatus(wb, tools[item.kind].name + " · Drag to move · Delete to remove");
    return true;
  }
  if (active.index >= 0) {
    dismissObject();
    setStatus(wb, "");
  }
  return false;
}

export function dragObject(wb: WorkbookState, x: number, y: number): boolean {
  if (!active.dragging && (placement.kind < 0 || placement.row < 0)) {
    return false;
  }
  const layout = wb.view.layout;
  if (active.dragging) {
    active.x = x;
    active.y = y;
  } else {
    placement.endRow = rowAt(layout, y);
    placement.endColumn = columnAt(layout, x);
  }
  invalidate(wb);
  return true;
}

export function releaseObject(wb: WorkbookState): boolean {
  if (placement.kind >= 0 && placement.row >= 0) {
    insert(wb);
    return true;
  }
  if (!active.dragging) {
    return false;
  }
  active.dragging = false;
  const layout = wb.view.layout;
  const index = currentObject(wb);
  const item = drawings(wb)[index];
  if (!item) {
    return true;
  }
  const dy = rowAt(layout, active.y) - active.row;
  const dx = columnAt(layout, active.x) - active.column;
  if (dx || dy) {
    moveDrawing(wb, index, dy, dx);
    return true;
  }
  const area = rangeBounds(layout, item.row, item.column, item.endRow, item.endColumn);
  const x = (active.x - area.x) / area.width;
  const y = (active.y - area.y) / area.height;
  let value = item.value;
  switch (item.kind) {
    case 5:
    case 7:
      value = item.value ? 0 : 1;
      break;
    case 6:
      value = 1;
      break;
    case 8:
      value =
        x < 0.12 ? item.value - 1 : x > 0.88 ? item.value + 1 : Math.round(x * 100);
      break;
    case 9:
      value = item.value + (y < 0.5 ? 1 : -1);
      break;
    case 10:
      value = Math.round(x * 100);
      break;
    case 11:
      value = Math.floor(y * (item.endRow - item.row + 1));
      break;
    case 12:
      value = (item.value + 1) % (item.endRow - item.row + 1);
      break;
  }
  if (value !== item.value) {
    update(wb, index, Math.max(0, value));
  }
  invalidate(wb);
  return true;
}

export function objectKey(wb: WorkbookState, key: string): boolean {
  const index = currentObject(wb);
  if (key === "Escape" && (index >= 0 || placement.kind >= 0)) {
    if (placement.kind >= 0) {
      choose(wb, placement.kind);
    }
    dismissObject();
    setStatus(wb, "");
    return true;
  }
  if (index < 0 || wb.edit.focused) {
    return false;
  }
  if (key === "Delete" || key === "Backspace") {
    update(wb, index, -1);
    dismissObject();
    setStatus(wb, "");
    return true;
  }
  if (
    key === "ArrowUp" ||
    key === "ArrowDown" ||
    key === "ArrowLeft" ||
    key === "ArrowRight"
  ) {
    moveDrawing(
      wb,
      index,
      key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0,
      key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0
    );
    return true;
  }
  return false;
}
