import { parseJson } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { adoptDocument, saveDocument } from "./document";
import {
  clipboard,
  guestDocument,
  notifyHost,
  pickDocument,
  pollPick,
  printDocument,
  requestNewDocument
} from "./guest-document";
import { focusGrid } from "./input/pointer";
import { createState, setStatus } from "./state";
import type { Host } from "./views/menus";
import { theme } from "./views/menu-state";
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

let picking = "";

function transferred(response: string, saveAs: boolean): void {
  if (response === "ready" && !saveAs) {
    openWorkspaceDocument();
  } else if (response === "error") {
    setStatus(workbook, "Could not transfer the document");
  }
}

theme.value = "auto";
const host: Host = {
  inheritTheme: true,
  frame: () => {
    if (picking === "") {
      return false;
    }
    const response = pollPick();
    if (response === "pending") {
      return false;
    }
    const saveAs = picking === "save";
    picking = "";
    transferred(response, saveAs);
    return true;
  },
  pickDocument: (saveAs: boolean) => {
    if (picking !== "") {
      return;
    }
    if (
      (workbook.edit.focused || workbook.saving.dirty) &&
      !saveDocument(workbook, true)
    ) {
      return;
    }
    const response = pickDocument(saveAs);
    if (response === "pending") {
      picking = saveAs ? "save" : "open";
    } else {
      transferred(response, saveAs);
    }
  },
  newDocument: () => {
    if (
      (workbook.edit.focused || workbook.saving.dirty) &&
      !saveDocument(workbook, true)
    ) {
      return;
    }
    if (picking !== "") {
      return;
    }
    if (requestNewDocument()) {
      openWorkspaceDocument();
    } else {
      setStatus(workbook, "Could not create a new workbook");
    }
  },
  print: () => {
    if (!printDocument()) {
      setStatus(workbook, "Printing is not available here");
    }
  },
  notify: (message: string) => {
    notifyHost(message);
  }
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
