import { printTable } from "ziran/print/print";
import { printableSheet } from "../printing";
import { importFile, exportFile, poll, type TransferResult } from "ziran/files/transfer";
import { workspace, type Workspace } from "ziran/files/workspace";
import { openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { decodeUtf8, encodeUtf8 } from "ziran/text/utf8";
import { adoptDocument } from "../document";
import { leaveEdit } from "../editing";
import { setStatus, type WorkbookState } from "../state";
import type { Host } from "../views/menus";
import { candidateDocument } from "./document";
import { gridCharts } from "./grid-charts";
import { openLegacyJson, legacyJson } from "./legacy";
import { documentNotices } from "./notices";

// A system picker grants one transfer, never a reusable path. Only the provider
// knows the chosen destination and can ask before overwriting an existing file.
const maxBytes = 16 * 1024 * 1024;
const mime: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  gnumeric: "application/x-gnumeric",
  csv: "text/csv",
  json: "application/json"
};
function extension(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = name.slice(dot + 1).toLowerCase();
  if (dot < 1 || !Object.keys(mime).includes(ext))
    throw new Error("Unknown workbook type");
  return ext;
}

export function readTransfer(folder: Workspace, name: string): Workbook {
  const ext = extension(name);
  const file = folder.open("incoming", maxBytes);
  try {
    const size = file.size();
    const bytes = new Uint8Array(size);
    for (let at = 0; at < size;) {
      const chunk = file.read(at, Math.min(65536, size - at));
      if (!chunk.length) throw new Error("Short read");
      for (const b of chunk) bytes[at++] = b;
    }
    if (ext === "json") {
      const text = decodeUtf8(Array.from(bytes));
      if (!text) throw new Error("Invalid JSON encoding");
      return openLegacyJson(text);
    }
    return openWorkbook(bytes, name);
  } finally {
    file.close();
  }
}

export function stageTransfer(folder: Workspace, book: Workbook, name: string) {
  const ext = extension(name);
  if (ext === "csv" && book.sheetCount() !== 1) throw new Error("Multiple sheets");
  const bytes = ext === "json" ? encodeUtf8(legacyJson(book)) : book.fileBytes(name);
  if (!bytes || bytes.length > maxBytes) throw new Error("Cannot represent workbook");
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
  const folder = workspace("workbook-transfers");
  let book = initial;
  let pending: { id: number; save: boolean; revision: number } | undefined;
  const notify = (message: string) => setStatus(wb, message);
  function mount(next: Workbook, path: string) {
    let notice = "";
    const doc = candidateDocument(
      next,
      (message) => {
        notice = message;
      },
      () => false,
      () => false
    );
    doc.canAutosave = () => false;
    gridCharts(doc, next);
    adoptDocument(wb, doc, path, false);
    if (book !== next) book.free();
    book = next;
    if (notice) notify(notice);
  }
  mount(initial, name);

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
    const unchanged = revision === wb.revision && !wb.edit.focused;
    if (save) {
      if (!unchanged) {
        notify("Exported an earlier version. Save your latest edits again.");
        return;
      }
      wb.saving.dirty = false;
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

  return {
    saveAsOnly: true,
    print(preview = false) {
      const sheet = printableSheet(wb);
      if (sheet && !printTable(sheet.name, sheet.lines, preview)) {
        notify("Could not open the print dialog. Check the sheet size and printer settings.");
      }
    },
    notify,
    pickDocument(save) {
      if (pending) return;
      leaveEdit(wb);
      if (!save && wb.saving.dirty) {
        notify("Save your changes before opening another workbook.");
        return;
      }
      const revision = wb.revision;
      try {
        let result: TransferResult;
        if (save) {
          const ext = extension(wb.path);
          if (!documentNotices(book).allowExport(wb.path, notify)) return;
          stageTransfer(folder, book, wb.path);
          const suggested = wb.path.slice(0, wb.path.lastIndexOf(".")) + " - copy." + ext;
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
}
