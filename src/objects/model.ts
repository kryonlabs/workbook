import { noteChange } from "../changes";
import { leaveEdit } from "../editing";
import { recordChange, releaseStep, withoutLast } from "../history";
import { MaxColumns, MaxRows } from "../metrics";
import { invalidate, setStatus } from "../state";
import type { WorkbookState } from "../state";
import { focus } from "ziran";

export interface Drawing {
  kind: number;
  row: number;
  column: number;
  endRow: number;
  endColumn: number;
  value: number;
  label: string;
  source?: string;
}

interface ObjectSheet {
  getObjects: (sheet: number) => Drawing[];
  setObjects: (sheet: number, objects: Drawing[]) => boolean;
}

export const tools = [
  { name: "Rectangle", title: "Create a rectangle object" },
  { name: "Ellipse", title: "Create an ellipse object" },
  { name: "Frame", title: "Create a frame" },
  { name: "Line", title: "Create a line object" },
  { name: "Arrow", title: "Create an arrow object" },
  { name: "Checkbox", title: "Create a checkbox" },
  { name: "RadioButton", title: "Create a radio button" },
  { name: "Button", title: "Create a button" },
  { name: "Scrollbar", title: "Create a scrollbar" },
  { name: "SpinButton", title: "Create a spin button" },
  { name: "Slider", title: "Create a slider" },
  { name: "List", title: "Create a list" },
  { name: "Combo Box", title: "Create a combo box" }
];

// Entries are owned by the document and follow its sheet, snapshot and save lifecycle.
export function supported(wb: WorkbookState): boolean {
  const book = wb.book as unknown as ObjectSheet;
  return (
    !!book &&
    typeof book.getObjects === "function" &&
    typeof book.setObjects === "function"
  );
}

export function drawings(wb: WorkbookState): Drawing[] {
  if (!supported(wb)) {
    return [];
  }
  return (wb.book as unknown as ObjectSheet).getObjects(wb.view.sheet);
}

function commit(wb: WorkbookState, items: Drawing[]): void {
  const book = wb.book as unknown as ObjectSheet;
  if (!recordChange(wb)) {
    setStatus(wb, "Could not record undo for sheet objects");
    return;
  }
  if (!book.setObjects(wb.view.sheet, items)) {
    const last = wb.undo[wb.undo.length - 1];
    if (wb.book) {
      wb.book.restore(last.snapshot);
    }
    releaseStep(last);
    wb.undo = withoutLast(wb.undo);
    setStatus(wb, "Could not update sheet objects");
    return;
  }
  noteChange(wb);
  focus("wb-grid");
}

export const placement = { kind: -1, row: -1, column: -1, endRow: -1, endColumn: -1 };

export function choose(wb: WorkbookState, kind: number): void {
  leaveEdit(wb);
  placement.kind = placement.kind === kind ? -1 : kind;
  placement.row = -1;
  setStatus(
    wb,
    placement.kind < 0 ? "" : "Drag across cells to place the object. Escape cancels."
  );
  focus("wb-grid");
  invalidate(wb);
}

export function insert(wb: WorkbookState): void {
  const kind = placement.kind;
  if (kind < 0 || placement.row < 0) {
    return;
  }
  const row = Math.min(placement.row, placement.endRow);
  const column = Math.min(placement.column, placement.endColumn);
  const click =
    placement.row === placement.endRow && placement.column === placement.endColumn;
  const endRow = click
    ? Math.min(MaxRows - 1, row + (kind < 5 || kind === 11 ? 3 : 1))
    : Math.max(placement.row, placement.endRow);
  const endColumn = click
    ? Math.min(MaxColumns - 1, column + 1)
    : Math.max(placement.column, placement.endColumn);
  const label = kind === 2 || (kind >= 5 && kind <= 7) ? tools[kind].name : "";
  const items = drawings(wb).slice();
  items.push({ kind, row, column, endRow, endColumn, value: 0, label });
  placement.kind = -1;
  placement.row = -1;
  wb.status = "";
  commit(wb, items);
}

export function update(wb: WorkbookState, index: number, value: number): void {
  const items = drawings(wb).slice();
  if (!items[index]) {
    return;
  }
  if (value < 0) {
    items.splice(index, 1);
  } else {
    if (items[index].kind === 6) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 6) {
          items[i] = { ...items[i], value: 0 };
        }
      }
    }
    items[index] = { ...items[index], value: Math.min(100, value) };
  }
  commit(wb, items);
}

export function moveDrawing(
  wb: WorkbookState,
  index: number,
  rows: number,
  columns: number
): void {
  const items = drawings(wb).slice();
  const item = items[index];
  if (!item) {
    return;
  }
  const dy = Math.max(-item.row, Math.min(MaxRows - 1 - item.endRow, rows));
  const dx = Math.max(-item.column, Math.min(MaxColumns - 1 - item.endColumn, columns));
  if (!dx && !dy) {
    return;
  }
  items[index] = {
    ...item,
    row: item.row + dy,
    column: item.column + dx,
    endRow: item.endRow + dy,
    endColumn: item.endColumn + dx
  };
  commit(wb, items);
}
