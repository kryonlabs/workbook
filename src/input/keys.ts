// Keyboard input: shortcuts and grid keys on the window, and the formula
// bar's own keys while a cell is being edited.

import type { KeyEvent } from "ziran";
import { fillSelection } from "../fill-selection";
import { objectKey } from "../objects/pointer";
import { clearCells, copyCells, cutCells, pasteCells } from "../clipboard";
import { beginEdit, cancelEdit, typeIntoCell } from "../editing";
import { commitAndStep, goToFirstCell, selectAll, step } from "../navigation";
import { invalidate } from "../state";
import type { WorkbookState } from "../state";
import { redo, undo } from "../undo";
import { revealSelection } from "../viewport";
import { anyMenuOpen, closeMenus, openMenu, sheetMenu } from "../views/menu-state";
import {
  boldSelection,
  italicSelection,
  saveCurrent,
  underlineSelection
} from "../views/menus";
import type { Host } from "../views/menus";
import { focusFormula, focusGrid } from "./pointer";

function isRedo(event: KeyEvent): boolean {
  return event.ctrlKey && (event.key === "y" || (event.shiftKey && event.key === "Z"));
}

function saveShortcut(wb: WorkbookState, host: Host, event: KeyEvent): boolean {
  if (!event.ctrlKey || (event.key !== "s" && event.key !== "S")) {
    return false;
  }
  if (event.shiftKey) {
    host.pickDocument(true);
  } else {
    saveCurrent(wb, host);
  }
  return true;
}

function controlKey(wb: WorkbookState, host: Host, event: KeyEvent): boolean {
  const key = event.key;
  if (key === "n" && host.newDocument) {
    host.newDocument();
  } else if (key === "o") {
    host.pickDocument(false);
  } else if (key === "Home") {
    goToFirstCell(wb);
  } else if (key === "a") {
    selectAll(wb);
  } else if (key === "c") {
    copyCells(wb);
  } else if (key === "x") {
    cutCells(wb);
  } else if (key === "v") {
    pasteCells(wb);
  } else if (key === "z") {
    undo(wb);
  } else if (key === "b") {
    boldSelection(wb);
  } else if (key === "i") {
    italicSelection(wb);
  } else if (key === "u") {
    underlineSelection(wb);
  } else if (key === "p" && host.print) {
    host.print();
  } else if (isRedo(event)) {
    redo(wb);
  } else {
    return false;
  }
  revealSelection(wb);
  invalidate(wb);
  return true;
}

function gridKey(wb: WorkbookState, key: string): boolean {
  if (key === "ArrowUp") {
    step(wb, "up");
  } else if (key === "ArrowDown") {
    step(wb, "down");
  } else if (key === "ArrowLeft") {
    step(wb, "left");
  } else if (key === "ArrowRight" || key === "Tab") {
    step(wb, "right");
  } else if (key === "Enter") {
    wb.selection.axis = "cells";
    beginEdit(wb);
    focusFormula(wb);
  } else if (key === "F2") {
    beginEdit(wb);
    focusFormula(wb);
  } else if (key === "Delete" || key === "Backspace") {
    clearCells(wb);
  } else {
    return false;
  }
  revealSelection(wb);
  invalidate(wb);
  return true;
}

// Keys that reach the window: F10 opens the menus, Escape closes them, and
// outside an edit the grid keys and shortcuts act on the selection. Typing a
// character starts editing the selected cell.
export function windowKeyDown(wb: WorkbookState, host: Host, event: KeyEvent): boolean {
  if (sheetMenu.value) {
    if (event.key === "Escape") {
      closeMenus();
      focusGrid();
    }
    return sheetMenu.value?.panel !== "rename";
  }
  if (!event.ctrlKey && !event.shiftKey && objectKey(wb, event.key)) {
    return true;
  }
  if (event.key === "F10" && !wb.edit.focused) {
    const opening = openMenu.value < 0;
    closeMenus();
    if (opening) {
      openMenu.value = 0;
    }
    return true;
  }
  if (event.key === "Escape") {
    if (!anyMenuOpen()) {
      return false;
    }
    closeMenus();
    invalidate(wb);
    return true;
  }
  if (wb.edit.focused || openMenu.value >= 0) {
    return false;
  }
  if (saveShortcut(wb, host, event)) {
    return true;
  }
  if (event.ctrlKey) {
    return controlKey(wb, host, event);
  }
  if (gridKey(wb, event.key)) {
    return true;
  }
  if (event.key.length === 1 && !event.altKey) {
    typeIntoCell(wb, event.key);
    focusFormula(wb);
    revealSelection(wb);
    invalidate(wb);
    return true;
  }
  return false;
}

// Keys in the formula bar: Enter and Tab keep the edit and move on, Escape
// puts the original text back, and undo and redo step through the text.
export function formulaKeyDown(
  wb: WorkbookState,
  host: Host,
  event: KeyEvent
): boolean {
  if (saveShortcut(wb, host, event)) {
    return true;
  }
  if (!wb.edit.focused) {
    return false;
  }
  if (event.key === "Enter" && event.ctrlKey) {
    fillSelection(wb);
  } else if (event.key === "Enter") {
    commitAndStep(wb, "down");
    focusGrid();
  } else if (event.key === "Tab") {
    commitAndStep(wb, "right");
    focusGrid();
  } else if (event.key === "Escape") {
    cancelEdit(wb);
    focusGrid();
  } else if (event.ctrlKey && event.key === "z") {
    undo(wb);
  } else if (isRedo(event)) {
    redo(wb);
  } else {
    return false;
  }
  return true;
}
