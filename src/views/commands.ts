import { signal } from "ziran";
import { redo, undo } from "../undo";
import { insertFunction, setZoom } from "../actions";
import { beginEdit, replaceText, selectText } from "../editing";
import { focusFormula } from "../input/pointer";
import { invalidate } from "../state";
import type { WorkbookState } from "../state";
import { formatSelection } from "../structure";
import type { MenuItem } from "./menus";
import { closeMenus } from "./menu-state";

export const commandMenu = signal({ id: "", x: 0, y: 0 });

export function showCommands(id: string, x: number, y: number): void {
  closeMenus();
  commandMenu.value = { id, x, y };
}

export function closeCommands(): void {
  commandMenu.value = { id: "", x: 0, y: 0 };
}

export function editHyperlink(wb: WorkbookState): void {
  const current = wb.edit.text;
  beginEdit(wb);
  if (!current.toUpperCase().startsWith("=HYPERLINK(")) {
    const url = current.startsWith("https://") || current.startsWith("http://");
    const text = current.split('"').join('""');
    const formula = url
      ? '=HYPERLINK("' + text + '")'
      : '=HYPERLINK(""' + (text ? ',"' + text + '"' : "") + ")";
    replaceText(wb, "other", 0, current.length, formula);
  }
  selectText(wb, 12, 12);
  invalidate(wb);
  focusFormula(wb);
}

function action(label: string, run: () => void): MenuItem {
  return { label, run, shortcut: "", disabled: false, separator: false };
}

export function commands(wb: WorkbookState): MenuItem[] {
  const id = commandMenu.value.id;
  if (id === "wb-tool-undo" || id === "wb-tool-redo") {
    const backwards = id === "wb-tool-undo";
    const steps = wb.edit.focused
      ? backwards
        ? wb.edit.history.length
        : wb.edit.future.length
      : backwards
        ? wb.undo.length
        : wb.redo.length;
    const choices: MenuItem[] = [];
    for (let count = 1; count <= steps; count++) {
      const amount = count;
      const label =
        (backwards ? "Undo " : "Redo ") +
        amount +
        (amount === 1 ? " action" : " actions");
      choices.push(
        action(label, () => {
          for (let step = 0; step < amount; step++) {
            if (backwards) {
              undo(wb);
            } else {
              redo(wb);
            }
          }
        })
      );
    }
    return choices;
  }
  if (id === "wb-tool-zoom") {
    return [50, 75, 85, 100, 125, 150, 200, 300, 400].map((percent: number) =>
      action(String(percent) + "%", () => setZoom(wb, percent))
    );
  }
  if (id === "wb-tool-function") {
    return [
      "SUM",
      "AVERAGE",
      "MIN",
      "MAX",
      "COUNT",
      "COUNTA",
      "IF",
      "ROUND",
      "ABS",
      "SUMIF",
      "VLOOKUP"
    ].map((name: string) => action(name, () => insertFunction(wb, name)));
  }
  if (id === "wb-tool-border") {
    return ["No borders", "All borders", "Top", "Bottom", "Left", "Right"].map(
      (label: string, index: number) =>
        action(label, () => formatSelection(wb, 570 + index))
    );
  }
  if (id === "wb-tool-vertical") {
    return ["Top", "Center vertically", "Bottom"].map((label: string, index: number) =>
      action(label, () => formatSelection(wb, 580 + index))
    );
  }
  return [];
}
