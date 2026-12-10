import { parseJson } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { adoptDocument, saveDocument } from "./document";
import { clipboard, guestDocument } from "./guest-document";
import { focusGrid } from "./input/pointer";
import { createState, setStatus } from "./state";
import type { Host } from "./views/menus";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";

const workbook = createState(clipboard);

function openWorkspaceDocument(): boolean {
  const file = guestDocument();
  if (!file) {
    setStatus(workbook, "Workbook storage is unavailable");
    return false;
  }
  adoptDocument(workbook, file.document, file.name, false);
  focusGrid();
  return true;
}

const host: Host = {
  frame: () => false,
  pickDocument: () =>
    setStatus(workbook, "File dialogs are unavailable in this workspace")
};

openWorkspaceDocument();

export function hostedView() {
  return <WorkbookView wb={workbook} host={host} />;
}

export function hostedCommand(raw: string): string | undefined {
  const message = parseJson(raw);
  if (!message.ok || !isObject(message.value)) {
    return undefined;
  }
  const request = message.value;
  if (request.mode === modes.save) {
    const saved =
      (!workbook.edit.focused && !workbook.saving.dirty) ||
      saveDocument(workbook, true);
    return JSON.stringify({ reply: saved ? "saved" : "failed" });
  }
  if (request.mode === modes.command && request.command === "documentChanged") {
    const opened = openWorkspaceDocument();
    return JSON.stringify({ reply: opened ? "opened" : "failed" });
  }
  return undefined;
}
