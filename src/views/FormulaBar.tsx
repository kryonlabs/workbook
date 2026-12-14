// The formula bar: the name box jumps to a typed reference, the check and
// cross finish or cancel the cell edit, and the formula input shows the
// selected cell's full stored value: formulas as written and numbers at full
// precision, whatever the display format.

import type { Element, KeyEvent, PointerEvent, SelectionEvent } from "ziran";
import { columnName } from "ziran/formula/reference";
import {
  applyInput,
  beginEdit,
  cancelEdit,
  commitEdit,
  endEdit,
  selectText
} from "../editing";
import { focusFormula, focusGrid } from "../input/pointer";
import { fillSelection } from "../fill-selection";
import { formulaKeyDown } from "../input/keys";
import { goToReference } from "../navigation";
import { nameDraft, toolTip, closeToolTip } from "./menu-state";
import { selectCell, singleCellSelected } from "../selection";
import { FormulaInputId } from "../input/pointer";
import { invalidate, setStatus } from "../state";
import type { WorkbookState } from "../state";
import type { Host } from "./menus";

// The name box shows the selected cell's reference until a draft is typed.
function selectionReference(wb: WorkbookState): string {
  return columnName(wb.selection.column) + String(wb.selection.row + 1);
}

function acceptEdit(wb: WorkbookState): void {
  commitEdit(wb);
  endEdit(wb);
  selectCell(wb, wb.selection.row, wb.selection.column);
  focusGrid();
}

function nameBoxKey(wb: WorkbookState, event: KeyEvent): boolean {
  if (event.key === "Enter") {
    const draft = nameDraft.value;
    nameDraft.value = null;
    if (draft !== null && !goToReference(wb, draft)) {
      setStatus(wb, "Type a reference like B7");
    }
  } else if (event.key === "Escape") {
    nameDraft.value = null;
    focusGrid();
  }
  // The name box keeps its keys away from the grid's shortcuts.
  return true;
}

function editButton(
  id: string,
  title: string,
  label: string,
  available: boolean,
  run: () => void
): Element {
  return (
    <button
      id={id}
      className={available ? "wb-editbutton" : "wb-editbutton-off"}
      aria-label={title}
      aria-disabled={!available}
      onPointerMove={(event: PointerEvent) => {
        if (toolTip.value?.id === id) {
          return false;
        }
        toolTip.value = { id, title, x: event.clientX, y: event.clientY + 20 };
        return true;
      }}
      onPointerLeave={closeToolTip}
      onClick={() => {
        closeToolTip();
        if (available) {
          run();
        }
      }}
    >
      {label}
    </button>
  );
}

export function FormulaBar(props: { wb: WorkbookState; host: Host }): Element {
  const wb = props.wb;
  const editing = wb.edit.focused;
  return (
    <div className="wb-formula">
      <input
        id="wb-namebox"
        className="wb-namebox"
        type="text"
        value={nameDraft.value ?? selectionReference(wb)}
        placeholder="A1"
        spellcheck={false}
        onInput={(value: string) => {
          nameDraft.value = value;
        }}
        onKeyDown={(event: KeyEvent) => nameBoxKey(wb, event)}
      />
      {editButton("wb-edit-cancel", "Cancel change", "✕", editing, () => {
        cancelEdit(wb);
        focusGrid();
      })}
      {editButton("wb-edit-accept", "Accept change", "↵", editing, () =>
        acceptEdit(wb)
      )}
      {editButton(
        "wb-edit-multiple",
        "Accept change in multiple cells",
        "▾",
        editing && !singleCellSelected(wb),
        () => fillSelection(wb)
      )}
      {editButton("wb-enter-formula", "Enter formula...", "=", true, () => {
        beginEdit(wb);
        if (!wb.edit.text.startsWith("=")) {
          applyInput(wb, "=" + wb.edit.text);
        }
        focusFormula(wb);
        invalidate(wb);
      })}
      <input
        id={FormulaInputId}
        className="wb-formula-input"
        type="text"
        value={wb.edit.text}
        placeholder="Value or =formula"
        spellcheck={false}
        onClick={() => {
          beginEdit(wb);
        }}
        onInput={(value: string) => {
          applyInput(wb, value);
        }}
        onSelectionChange={(event: SelectionEvent) => {
          selectText(wb, event.anchor, event.caret);
        }}
        onKeyDown={(event: KeyEvent) => formulaKeyDown(wb, props.host, event)}
      />
    </div>
  );
}
