// The isolated acceptance package can opt in through its private library.
// Run the real File menu handlers, leaving each system dialog to the host test.
import { print } from "ziran";
import { beginEdit, commitEdit, endEdit } from "../../src/editing";
import { selectCell } from "../../src/selection";
import type { WorkbookState } from "../../src/state";
import { menuBar, type Host } from "../../src/views/menus";

export function checkDialogs(wb: WorkbookState, host: Host): void {
  const poll = host.frame;
  let stage = 0;
  let status = wb.status;
  function invoke(label: string) {
    const action = menuBar(wb, host)[0].items.find(item => item.label === label);
    if (!action || action.disabled) throw new Error("Missing " + label);
    status = wb.status;
    stage++;
    print("Checking dialog " + label);
    action.run();
  }
  host.frame = () => {
    if (stage === 0) {
      invoke("Open…");
      return true;
    }
    if (!poll()) return false;
    if (wb.status !== status || wb.path !== "acceptance.xlsx") {
      throw new Error("Unexpected file transfer result " + wb.status);
    }
    if (stage === 1) {
      selectCell(wb, 0, 0);
      beginEdit(wb);
      wb.edit.text = "333";
      commitEdit(wb);
      endEdit(wb);
      invoke("Save As…");
    } else if (stage === 2) {
      if (!wb.saving.dirty || wb.book?.cellDisplay(0, 1, 0) !== "666") {
        throw new Error("Cancellation lost the pending edit");
      }
      print("Both file dialogs cancelled with edit pending");
      host.frame = poll;
      invoke("Print preview");
    }
    return true;
  };
}
