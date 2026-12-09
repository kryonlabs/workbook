// The formula bar shows the selected cell's full stored value: formulas as
// written and numbers at full precision, whatever the display format.

import type { Element, KeyEvent, SelectionEvent } from "ziran";
import { applyInput, beginEdit, selectText } from "../editing";
import { formulaKeyDown } from "../input/keys";
import { FormulaInputId } from "../input/pointer";
import type { WorkbookState } from "../state";
import type { Host } from "./menus";

export function FormulaBar(props: { wb: WorkbookState; host: Host }): Element {
  const wb = props.wb;
  return (
    <div className="wb-formula">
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
