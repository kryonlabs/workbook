// What each menu offers. Items run their action directly; format items pass
// the document's format command numbers.

import { createFormulaChart } from "../charts";
import { clearCells, copyCells, cutCells, pasteCells } from "../clipboard";
import { saveDocument } from "../document";
import { goToFirstCell, selectAll } from "../navigation";
import { fileName } from "../paths";
import {
  addSheet,
  hiddenSheetCount,
  setShowHiddenSheets,
  listedSheets,
  showSheet
} from "../sheets";
import type { WorkbookState } from "../state";
import {
  editLines,
  formatSelection,
  hideSelectedRows,
  recalculate
} from "../structure";
import { canRedo, canUndo, redo, undo } from "../undo";
import { theme } from "./menu-state";
import type { ColorKind, ContextKind } from "./menu-state";
import type { ToolMenuKind } from "./menu-state";

export interface MenuItem {
  label: string;
  shortcut: string;
  disabled: boolean;
  separator: boolean;
  run: () => void;
}

export interface Menu {
  label: string;
  items: MenuItem[];
}

// What the window host does for menus that leave the document view. The
// optional actions exist only where the host provides them.
export interface Host {
  frame: () => boolean;
  pickDocument: (saveAs: boolean, csv?: boolean) => void;
  exportCsv?: () => void;
  saveAsOnly?: boolean;
  newDocument?: () => void;
  print?: (preview?: boolean) => void;
  notify?: (message: string) => void;
  inheritTheme?: boolean;
  saveTheme?: (mode: string) => void;
}

export function saveCurrent(wb: WorkbookState, host: Host): void {
  if (host.saveAsOnly || !wb.path || wb.saving.loadFailed || wb.book?.canAutosave?.(wb.path) === false) {
    host.pickDocument(true);
  } else if (saveDocument(wb, true)) {
    host.notify?.("Saved " + fileName(wb.path));
  }
}

export function item(
  label: string,
  run: () => void,
  shortcut = "",
  disabled = false
): MenuItem {
  return { label, shortcut, disabled, separator: false, run };
}

export function separator(): MenuItem {
  return { label: "", shortcut: "", disabled: true, separator: true, run: () => {} };
}

function formatItem(wb: WorkbookState, label: string, format: number): MenuItem {
  return item(label, () => formatSelection(wb, format));
}

const TextColors = ["black", "red", "green", "blue", "white", "purple"];
const FillColors = ["yellow", "green", "blue", "purple", "red"];

// Document format commands.
const Bold = 500;
const Italic = 501;
export const UnderlineFormat = 502;
export const MergeFormat = 513;
export const UnmergeFormat = 514;
export const CurrencyFormat = 522;
export const PercentFormat = 523;
export const ThousandsFormat = 525;
export const DateTimeFormat = 526;
const TextColorBase = 530;
const ClearFill = 540;

export function colorItems(wb: WorkbookState, kind: ColorKind): MenuItem[] {
  const items: MenuItem[] = [];
  if (kind === "text") {
    for (let index = 0; index < TextColors.length; index += 1) {
      items.push(formatItem(wb, "Text: " + TextColors[index], TextColorBase + index));
    }
  } else {
    items.push(formatItem(wb, "Clear cell fill", ClearFill));
    for (let index = 0; index < FillColors.length; index += 1) {
      items.push(formatItem(wb, "Fill: " + FillColors[index], ClearFill + 1 + index));
    }
  }
  return items;
}

export function boldSelection(wb: WorkbookState): void {
  formatSelection(wb, Bold);
}

export function italicSelection(wb: WorkbookState): void {
  formatSelection(wb, Italic);
}

export function underlineSelection(wb: WorkbookState): void {
  formatSelection(wb, UnderlineFormat);
}

// The toolbar's font and size menus reuse the Format menu's commands.
export function toolMenuItems(wb: WorkbookState, kind: ToolMenuKind): MenuItem[] {
  if (kind === "font") {
    return [
      formatItem(wb, "Noto Sans", 550),
      formatItem(wb, "Noto Serif", 551),
      formatItem(wb, "DejaVu Sans Mono", 552)
    ];
  }
  if (kind === "size") {
    return [
      formatItem(wb, "10 pt", 560),
      formatItem(wb, "12 pt", 561),
      formatItem(wb, "14 pt", 562),
      formatItem(wb, "18 pt", 563),
      formatItem(wb, "24 pt", 564)
    ];
  }
  return [];
}

function themeItems(host: Host): MenuItem[] {
  if (host.inheritTheme) {
    return [];
  }
  const choice = (label: string, mode: string): MenuItem =>
    item(
      label,
      () => {
        theme.value = mode;
        if (host.saveTheme) {
          host.saveTheme(mode);
        }
      },
      theme.value === mode ? "✓" : ""
    );
  const items = [separator()];
  if (host.saveTheme) {
    items.push(choice("Automatic theme", "auto"));
  }
  items.push(choice("Light theme", "light"), choice("Dark theme", "dark"));
  return items;
}

export function menuBar(wb: WorkbookState, host: Host): Menu[] {
  const hidden = hiddenSheetCount(wb);
  const listed = listedSheets(wb);
  const tab = listed.indexOf(wb.view.sheet);
  return [
    {
      label: "File",
      items: [
        item(
          "New",
          () => {
            if (host.newDocument) {
              host.newDocument();
            }
          },
          "Ctrl+N",
          !host.newDocument
        ),
        item("Open…", () => host.pickDocument(false), "Ctrl+O"),
        item(
          "Save",
          () => {
            saveCurrent(wb, host);
          },
          "Ctrl+S"
        ),
        item("Save As…", () => host.pickDocument(true), "Ctrl+Shift+S"),
        ...(host.exportCsv ? [item("Export first sheet as CSV…", host.exportCsv)] : []),
        item("Print preview", () => host.print?.(true), "", !host.print),
        item(
          "Print",
          () => {
            if (host.print) {
              host.print();
            }
          },
          "Ctrl+P",
          !host.print
        )
      ]
    },
    {
      label: "Edit",
      items: [
        item("Undo", () => undo(wb), "Ctrl+Z", !canUndo(wb)),
        item("Redo", () => redo(wb), "Ctrl+Y", !canRedo(wb)),
        separator(),
        item("Cut", () => cutCells(wb), "Ctrl+X"),
        item("Copy", () => copyCells(wb), "Ctrl+C"),
        item("Paste", () => pasteCells(wb), "Ctrl+V"),
        item("Clear contents", () => clearCells(wb), "Delete"),
        separator(),
        item("Select all", () => selectAll(wb), "Ctrl+A"),
        separator(),
        item("Delete row", () => editLines(wb, "rows", "delete")),
        item("Delete column", () => editLines(wb, "columns", "delete"))
      ]
    },
    {
      label: "View",
      items: [
        item("Go to first cell", () => goToFirstCell(wb), "Ctrl+Home"),
        item(
          wb.view.showHiddenSheets ? "Hide hidden sheets" : "Show hidden sheets",
          () => setShowHiddenSheets(wb, !wb.view.showHiddenSheets),
          "",
          hidden === 0
        ),
        ...themeItems(host)
      ]
    },
    {
      label: "Insert",
      items: [
        item("Row above", () => editLines(wb, "rows", "before")),
        item("Row below", () => editLines(wb, "rows", "after")),
        item("Column before", () => editLines(wb, "columns", "before")),
        item("Column after", () => editLines(wb, "columns", "after"))
      ]
    },
    {
      label: "Sheet",
      items: [
        item("Add sheet", () => addSheet(wb)),
        item("Previous sheet", () => showSheet(wb, listed[tab - 1]), "", tab <= 0),
        item(
          "Next sheet",
          () => showSheet(wb, listed[tab + 1]),
          "",
          tab + 1 >= listed.length
        ),
        item("Recalculate", () => recalculate(wb)),
        item("Create formula chart from selection", () => createFormulaChart(wb))
      ]
    },
    {
      label: "Format",
      items: [
        formatItem(wb, "Bold", Bold),
        formatItem(wb, "Italic", Italic),
        formatItem(wb, "Underline", UnderlineFormat),
        formatItem(wb, "Increase font size", 503),
        formatItem(wb, "Decrease font size", 504),
        formatItem(wb, "Align left", 510),
        formatItem(wb, "Align center", 511),
        formatItem(wb, "Align right", 512),
        formatItem(wb, "Merge cells", MergeFormat),
        formatItem(wb, "Unmerge cells", UnmergeFormat),
        formatItem(wb, "General number", 520),
        formatItem(wb, "Two decimal places", 521),
        formatItem(wb, "USD currency", 522),
        formatItem(wb, "Percentage", 523),
        formatItem(wb, "Date", 524),
        formatItem(wb, "Thousands separator", ThousandsFormat),
        formatItem(wb, "Date and time", DateTimeFormat)
      ]
    },
    {
      label: "Font",
      items: [
        formatItem(wb, "Noto Sans", 550),
        formatItem(wb, "Noto Serif", 551),
        formatItem(wb, "DejaVu Sans Mono", 552),
        formatItem(wb, "10 pt", 560),
        formatItem(wb, "12 pt", 561),
        formatItem(wb, "14 pt", 562),
        formatItem(wb, "18 pt", 563),
        formatItem(wb, "24 pt", 564)
      ]
    },
    {
      label: "Color",
      items: concat(colorItems(wb, "text"), colorItems(wb, "fill"))
    }
  ];
}

function concat(first: MenuItem[], second: MenuItem[]): MenuItem[] {
  const items: MenuItem[] = [];
  for (let index = 0; index < first.length; index += 1) {
    items.push(first[index]);
  }
  for (let index = 0; index < second.length; index += 1) {
    items.push(second[index]);
  }
  return items;
}

// The right-click menu for row headers, column headers or cells.
export function contextItems(wb: WorkbookState, kind: ContextKind): MenuItem[] {
  const noPaste = !wb.clipboard.hasText();
  const insertAbove = item("Insert above", () => editLines(wb, "rows", "before"));
  const insertBelow = item("Insert below", () => editLines(wb, "rows", "after"));
  const deleteRow = item("Delete row", () => editLines(wb, "rows", "delete"));
  const deleteColumn = item("Delete column", () => editLines(wb, "columns", "delete"));
  const cut = item("Cut", () => cutCells(wb));
  const copy = item("Copy", () => copyCells(wb));
  const paste = item("Paste", () => pasteCells(wb), "", noPaste);
  if (kind === "rows") {
    return [
      insertAbove,
      insertBelow,
      deleteRow,
      item("Hide rows", () => hideSelectedRows(wb))
    ];
  }
  if (kind === "columns") {
    return [
      item("Insert column before", () => editLines(wb, "columns", "before")),
      item("Insert column after", () => editLines(wb, "columns", "after")),
      deleteColumn,
      separator(),
      cut,
      copy,
      paste,
      item("Clear contents", () => clearCells(wb))
    ];
  }
  return [
    cut,
    copy,
    paste,
    item("Clear", () => clearCells(wb)),
    separator(),
    insertAbove,
    insertBelow,
    deleteRow,
    item("Insert column", () => editLines(wb, "columns", "before")),
    deleteColumn
  ];
}
