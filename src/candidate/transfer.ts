import { encodeUtf8 } from "ziran/text/utf8";
import { fileName } from "../paths";
import { printTable } from "ziran/print/print";
import { printableSheet } from "../printing";
import { importFile, exportFile, poll, type TransferResult } from "ziran/files/transfer";
import { workspace, type Workspace } from "ziran/files/workspace";
import { openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { adoptDocument } from "../document";
import { leaveEdit } from "../editing";
import { setStatus, type WorkbookState } from "../state";
import type { Host } from "../views/menus";
import { candidateDocument } from "./document";
import { gridCharts } from "./grid-charts";
import { documentNotices } from "./notices";

// A system picker grants one transfer, never a reusable path. Only the provider
// knows the chosen destination and can ask before overwriting an existing file.
const maxBytes = 16 * 1024 * 1024;
const mime: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  gnumeric: "application/x-gnumeric",
  csv: "text/csv"
};
function extension(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = name.slice(dot + 1).toLowerCase();
  if (dot < 1 || !Object.keys(mime).includes(ext))
    throw new Error("Unknown workbook type");
  return ext;
}

export function readTransfer(folder: Workspace, name: string): Workbook {
  extension(name);
  const file = folder.open("incoming", maxBytes);
  try {
    const size = file.size();
    const bytes = new Uint8Array(size);
    for (let at = 0; at < size;) {
      const chunk = file.read(at, Math.min(65536, size - at));
      if (!chunk.length) throw new Error("Short read");
      for (const b of chunk) bytes[at++] = b;
    }
    return openWorkbook(bytes, name);
  } finally {
    file.close();
  }
}

export function stageTransfer(folder: Workspace, book: Workbook, name: string) {
  const ext = extension(name);
  if (ext === "csv" && book.sheetCount() !== 1) throw new Error("Multiple sheets");
  const bytes = book.fileBytes(name);
  if (!bytes || bytes.length > maxBytes) throw new Error("Cannot represent workbook");
  stageBytes(folder, bytes);
}

function stageBytes(folder: Workspace, bytes: Uint8Array | number[]) {
  if (bytes.length > maxBytes) throw new Error("Export too large");
  const file = folder.create("outgoing", maxBytes);
  try {
    for (let at = 0; at < bytes.length;) {
      const chunk: number[] = [];
      const end = Math.min(bytes.length, at + 65536);
      while (at < end) chunk.push(bytes[at++]);
      file.write(chunk);
    }
    file.finish();
  } catch (error) {
    file.abort();
    throw error;
  }
}

export function transferHost(wb: WorkbookState, initial: Workbook, name: string): Host {
  mountTransfer(wb, initial, name);
  return transferPicker(wb, (book, path) => mountTransfer(wb, book, path));
}

export function mountTransfer(wb: WorkbookState, book: Workbook, path: string) {
  const old = wb.book;
  let notice = "";
  const doc = candidateDocument(book, message => { notice = message; }, () => false, () => false);
  doc.canAutosave = () => false;
  gridCharts(doc, book);
  adoptDocument(wb, doc, path, false);
  if (old && old !== doc) old.free();
  if (notice) setStatus(wb, notice);
}

export function transferPicker(wb: WorkbookState, mount: (book: Workbook, path: string) => void): Host {
  const folder = workspace("workbook-transfers");
  let pending: { id: number; save: boolean; revision: number } | undefined;
  let source = wb.book;
  let csvOnly = false;
  const notify = (message: string) => setStatus(wb, message);

  function finish(result: TransferResult, save: boolean, revision: number) {
    if (result.state === "cancelled") return;
    if (result.state === "downloading") {
      notify("Download started. Check the file before closing your workbook.");
      return;
    }
    if (result.state !== "done") {
      notify(
        save
          ? "Could not export the workbook. Try another destination."
          : "Could not open the file chooser."
      );
      return;
    }
    const unchanged = source === wb.book && revision === wb.revision && !wb.edit.focused;
    if (save) {
      if (!unchanged) {
        notify("Exported an earlier version. Save your latest edits again.");
        return;
      }
      // A copy does not commit changes to a separate autosave target.
      if (!csvOnly && (!wb.path || wb.saving.loadFailed || wb.book?.canAutosave?.(wb.path) === false)) {
        wb.saving.dirty = false;
      }
      wb.saving.count++;
      notify("Saved " + result.name);
    } else if (!unchanged || wb.saving.dirty) {
      notify("Save your changes before opening another workbook.");
    } else {
      try {
        mount(readTransfer(folder, result.name), result.name);
      } catch {
        notify(
          "Could not read " + result.name + ". Choose a supported workbook up to 16 MiB."
        );
      }
    }
  }

  const host: Host = {
    saveAsOnly: true,
    print(preview = false) {
      const sheet = printableSheet(wb);
      if (sheet && !printTable(sheet.name, sheet.lines, preview)) {
        notify("Could not open the print dialog. Check the sheet size and printer settings.");
      }
    },
    notify,
    exportCsv: () => host.pickDocument(true, true),
    pickDocument(save, csv = false) {
      if (pending) return;
      leaveEdit(wb);
      if (!save && wb.saving.dirty) {
        notify("Save your changes before opening another workbook.");
        return;
      }
      source = wb.book;
      csvOnly = csv;
      const revision = wb.revision;
      try {
        let result: TransferResult;
        if (save) {
          if (!source) return;
          const book = source as unknown as Workbook;
          const name = csv ? "Workbook.csv" : fileName(wb.path) || "Workbook.gnumeric";
          const ext = extension(name);
          if (!documentNotices(book).allowExport(name, notify)) return;
          if (csv) {
            const text = book.csvText(0);
            if (text === null) throw new Error("Cannot encode CSV");
            stageBytes(folder, encodeUtf8(text));
          } else {
            stageTransfer(folder, book, name);
          }
          const suggested = wb.path ? name.slice(0, name.lastIndexOf(".")) + " - copy." + ext : name;
          result = exportFile(
            {
              title: "Save a copy",
              confirm: "Save",
              cancel: "Cancel",
              types: [mime[ext]]
            },
            folder.root(),
            "outgoing",
            suggested,
            maxBytes
          );
        } else {
          result = importFile(
            {
              title: "Open workbook",
              confirm: "Open",
              cancel: "Cancel",
              types: Object.keys(mime).map((k) => mime[k])
            },
            folder.root(),
            "incoming",
            maxBytes
          );
        }
        if (result.state === "started") pending = { id: result.id, save, revision };
        else finish(result, save, revision);
      } catch {
        notify(
          save
            ? "Could not export this workbook safely. Your edits are still open."
            : "Could not open the file chooser."
        );
      }
    },
    frame() {
      if (!pending) return false;
      const result = poll(pending.id);
      if (result.state === "pending") return false;
      const task = pending;
      pending = undefined;
      finish(result, task.save, task.revision);
      return true;
    }
  };
  return host;
}
