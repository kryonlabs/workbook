// The Workbook application: the document host (open path, dropped files,
// title, profile data locations), the menu and toolbar command dispatch, and
// the geld finance profile's one-shot rate refresh. The editor view renders
// everything; this file only hosts the document.

import { droppedFiles, signal } from "ziran";
import type { Element } from "ziran";
import { argv, env, access } from "../../../../modules/process/process";
import { createWorkbook, openWorkbook } from "../../../../modules/gnumeric/workbook";
import type { Workbook } from "../../../../modules/gnumeric/workbook";
import {
  Editor,
  documentPath,
  fileName,
  addSheet,
  createFormulaChart,
  editorNew,
  goToFirstCell,
  formatSelection,
  gridCommand,
  init,
  openPath,
  recalculate,
  save,
  saveAs,
  selectAllCells,
  selectSheet,
  setShowHiddenSheets,
  undoCommand,
  redoCommand
} from "./editor";
import { EditorView } from "./view";
import { geldCancel, geldPoll, geldStartRates, geldStyleSheet } from "./geld";
import "./workbook.css";

const editor: Editor = editorNew();
const title = signal("");
let financeProfile = false;

function homeDirectory(): string {
  const home = env("HOME");
  return home && home.length > 0 ? home : ".";
}

// A profile name is also a directory name: lowercase letters, digits, - and _.
function validProfile(name: string): boolean {
  if (name.length === 0 || name.length > 63) {
    return false;
  }
  for (let at = 0; at < name.length; at += 1) {
    const code = name.charCodeAt(at);
    const ok =
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      code === 45 ||
      code === 95;
    if (!ok) {
      return false;
    }
  }
  return true;
}

// The desktop launches profiles through argv0 names such as geld.
function startedAs(): string {
  const args = argv();
  if (args.length > 0) {
    return fileName(args[0]);
  }
  return "workbook";
}

function firstDocumentArgument(): string {
  const args = argv();
  for (let index = 1; index < args.length; index += 1) {
    if (documentPath(args[index])) {
      return args[index];
    }
  }
  return "";
}

function dataDirectory(application: string): string {
  const base = env("XDG_DATA_HOME");
  if (base && base.length > 0) {
    return base + "/" + application;
  }
  return homeDirectory() + "/.local/share/" + application;
}

function updateDocumentTitle(): void {
  title.value = fileName(editor.dataPath);
}

// Creates the workbook, resolves the document path from the profile and the
// command line, and starts the geld profile's one-shot refresh.
function loadWorkbook(): void {
  let application = "workbook";
  let override = env("WORKBOOK_DIR");
  const configured = env("WORKBOOK_PROFILE");
  let profile = configured ? configured : "";
  if (startedAs() === "geld") {
    profile = "geld";
  }
  if (profile !== "workbook" && validProfile(profile)) {
    application = profile;
    override = null;
    if (profile === "geld") {
      override = env("GELD_DIR");
    }
  }
  const explicitPath = firstDocumentArgument();
  const explicitDocument = explicitPath.length > 0;
  let path = explicitPath;
  let legacyProfile = application !== "workbook";
  if (!explicitDocument && override && override.length > 0) {
    legacyProfile = true;
    path = override + "/workbook.gnumeric";
  } else if (!explicitDocument && application === "geld") {
    // Geld and the finance workflow share the owner's one source file.
    legacyProfile = false;
    path = homeDirectory() + "/Documents/Geld/Geld_Portfolio.ods";
  } else if (
    !explicitDocument &&
    application === "workbook" &&
    access("workbook.gnumeric")
  ) {
    path = "workbook.gnumeric";
  } else if (!explicitDocument) {
    path = dataDirectory(application) + "/workbook.gnumeric";
  }
  let failed =
    application === "geld" && !explicitDocument && !legacyProfile && !access(path);
  let book = createWorkbook();
  if (!book) {
    init(editor, null, "", true);
    editor.status = "Could not create a workbook";
    updateDocumentTitle();
    return;
  }
  if (access(path)) {
    const loaded = openWorkbook(path);
    if (loaded) {
      // A file supplies its own sheets; the empty starter book goes away.
      book.free();
      book = loaded;
    } else {
      failed = true;
    }
  }
  if (book.sheetCount() === 0) {
    book.addSheet("Sheet1");
  }
  init(editor, book, path, failed);
  // The geld profile keeps its own presentation and refreshes the rates
  // once at open, including the canonical document opened explicitly.
  financeProfile =
    profile === "geld" &&
    (!explicitDocument || fileName(path) === "Geld_Portfolio.ods");
  if (financeProfile && !failed) {
    if (!book.isOds() && geldStyleSheet(editor) > 0) {
      save(editor, true);
    }
    geldStartRates(editor);
  }
  if (failed) {
    editor.status = "Could not open " + fileName(path);
  }
  updateDocumentTitle();
}

// Finish and save the current document before replacing it. A failed load
// leaves the current workbook, its path, selection and undo history intact.
function openDocument(path: string): void {
  if (!openPath(editor, path)) {
    return;
  }
  if (financeProfile) {
    financeProfile = false;
    geldCancel();
  }
  updateDocumentTitle();
}

// The desktop file dialog is not available yet; File > Open and Save As need
// the GTK file-dialog module. Until it lands the host reports that in the
// status bar instead of pretending to pick a file.
function pickDocument(saveAs_: boolean): void {
  editor.status = saveAs_
    ? "File dialogs are not available yet; save with Ctrl+S"
    : "File dialogs are not available yet; open by path or drop";
  editor.touch.value = editor.touch.value + 1;
}

function runCommand(id: number): void {
  if (id === 101) {
    pickDocument(false);
    return;
  }
  if (id === 102) {
    save(editor, true);
    return;
  }
  if (id === 103) {
    pickDocument(true);
    return;
  }
  if (id === 201) {
    undoCommand(editor);
    return;
  }
  if (id === 202) {
    redoCommand(editor);
    return;
  }
  if (id === 203) {
    selectAllCells(editor);
    return;
  }
  if (id === 301) {
    goToFirstCell(editor);
    return;
  }
  if (id === 302) {
    setShowHiddenSheets(editor, !editor.showHiddenSheets);
    return;
  }
  if (id === 401) {
    addSheet(editor);
    return;
  }
  if (id === 402) {
    selectSheet(editor, editor.sheetIndex - 1);
    return;
  }
  if (id === 403) {
    selectSheet(editor, editor.sheetIndex + 1);
    return;
  }
  if (id === 404) {
    recalculate(editor);
    return;
  }
  if (id === 405) {
    createFormulaChart(editor);
    return;
  }
  if (
    id === 1 ||
    id === 2 ||
    id === 3 ||
    id === 4 ||
    id === 6 ||
    id === 7 ||
    id === 8 ||
    id === 9 ||
    id === 10 ||
    id === 11 ||
    id === 12
  ) {
    gridCommand(editor, id);
    return;
  }
  if (id >= 500 && id <= 564) {
    formatSelection(editor, id);
    return;
  }
}

function frame(): boolean {
  const dropped = droppedFiles();
  let changed = dropped.length > 0;
  for (let at = 0; at < dropped.length; at += 1) {
    if (dropped[at].length > 0) {
      openDocument(dropped[at]);
    }
  }
  if (financeProfile && geldPoll(editor)) {
    changed = true;
  }
  return changed;
}

loadWorkbook();

// Component JSX compiles to an eager call at module-eval time, before the UI
// host exists; a brace child becomes a tree thunk evaluated per refresh, which
// is when viewport() becomes available.
export default (
  <window title={title.value} w={1280} h={800}>
    {EditorView({ ed: editor, frame, command: runCommand, pickDocument })}
  </window>
);
