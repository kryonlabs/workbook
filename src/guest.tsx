import { parseJson, service } from "ziran";
import { modes } from "ziran/app/protocol";
import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import { isObject } from "ziran/json/json";
import { access } from "ziran/process/process";
import { adoptDocument, openDocument, saveDocument } from "./document";
import { fileName } from "./paths";
import { createState, setStatus } from "./state";
import type { Host } from "./views/menus";
import { WorkbookView } from "./views/WorkbookView";
import "ziran/ui/popover.css";
import "./workbook.css";

const workbook = createState();
const workspace = service("workbook");
const documentPath = workspace("document") ?? "";

function openWorkspaceDocument(): void {
  if (documentPath === "") {
    setStatus(workbook, "Workbook storage is unavailable");
    return;
  }
  const exists = access(documentPath);
  const book = exists ? openWorkbook(documentPath) : createWorkbook();
  adoptDocument(workbook, book, documentPath, !book);
  if (!book) {
    setStatus(
      workbook,
      exists
        ? "Could not open " + fileName(documentPath)
        : "Could not create a workbook"
    );
  }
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
  if (request.mode === modes.command && typeof request.path === "string") {
    const opened = openDocument(workbook, request.path);
    return JSON.stringify({ reply: opened ? "opened" : "failed" });
  }
  return undefined;
}
