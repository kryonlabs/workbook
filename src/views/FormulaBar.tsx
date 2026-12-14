// The formula bar: the name box jumps to a typed reference, the check and
// cross finish or cancel the cell edit, and the formula input shows the
// selected cell's full stored value: formulas as written and numbers at full
// precision, whatever the display format.

import type { Element, KeyEvent, SelectionEvent } from "ziran";
import { columnName } from "ziran/formula/reference";
import { applyInput, beginEdit, cancelEdit, commitEdit, endEdit, selectText } from "../editing";
import { focusGrid } from "../input/pointer";
import { formulaKeyDown } from "../input/keys";
import { goToReference } from "../navigation";
import { nameDraft } from "./menu-state";
import { selectCell } from "../selection";
import { FormulaInputId } from "../input/pointer";
import { setStatus } from "../state";
import type { WorkbookState } from "../state";
import type { Host } from "./menus";

// The name box shows the selected cell's reference until a draft is typed.
function selectionReference(wb: WorkbookState): string {
  return (
    columnName(wb.selection.column) + String(wb.selection.row + 1)
  );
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
      <div
        id="wb-edit-cancel"
        className={editing ? "wb-editbutton" : "wb-editbutton-off"}
        title="Cancel the edit (Escape)"
        onClick={() => {
          if (editing) {
            cancelEdit(wb);
            focusGrid();
          }
        }}
      >
        ✕
      </div>
      <div
        id="wb-edit-accept"
        className={editing ? "wb-editbutton" : "wb-editbutton-off"}
        title="Accept the edit (Enter)"
        onClick={() => {
          if (editing) {
            acceptEdit(wb);
          }
        }}
      >
        ✓
      </div>
      <div className="wb-fx">fx</div>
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
