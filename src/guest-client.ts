import { gridCharts } from "./candidate/grid-charts";
import { documentNotices } from "./candidate/notices";
import { parseJson } from "ziran";
import type {
  SheetChart,
  CellStyle,
  MergeRange,
  Snapshot,
  TabColor
} from "ziran/spreadsheet/workbook";
import type { ChartBounds, EditorRange, EditorDocument, EditorSnapshot, WorkbookClipboard } from "./state";

type Argument = number | string | boolean;

interface RangeToken extends EditorRange {
  token: number;
}

interface SnapshotToken extends EditorSnapshot {
  token: number;
}

// Bind a client to one host session. Document IDs and snapshot tokens are
// meaningful only on the transport that issued them.
export function workbookClient(request: (raw: string) => string | undefined) {
  function exchange(op: string, id = 0, args: Argument[] = []): unknown {
    const response = request(JSON.stringify({ op, id, args }));
    if (response === undefined) {
      return undefined;
    }
    const parsed = parseJson(response);
    if (parsed.ok && parsed.value && typeof parsed.value === "object") {
      const result = parsed.value as { ok: boolean; value?: unknown };
      if (result.ok) {
        return result.value;
      }
    }
    return undefined;
  }

  function pickDocument(saveAs: boolean): string {
    return (exchange("pick", 0, [saveAs]) as string | undefined) ?? "error";
  }

  function pollPick(): string {
    return (exchange("pickPoll") as string | undefined) ?? "error";
  }

  // The host creates a fresh workbook and then reports documentChanged; false
  // when this host does not provide new documents.
  function requestNewDocument(): boolean {
    return exchange("newDocument") === true;
  }

  // Asks the host to print the workbook; false when it cannot.
  function printDocument(): boolean {
    return exchange("print") === true;
  }

  // Shows a message outside the document view; hosts without notifications
  // ignore it.
  function notifyHost(message: string): void {
    exchange("notify", 0, [message]);
  }

  const clipboard: WorkbookClipboard = {
    read: () => (exchange("clipboardRead") as string | undefined) ?? "",
    write: (text) => exchange("clipboardWrite", 0, [text]) === true,
    hasText: () => exchange("clipboardHasText") === true
  };

  function guestDocument():
    { document: EditorDocument; name: string } | undefined {
    const file = exchange("document") as { id: number; name: string } | undefined;
    if (!file || typeof file.name !== "string" || typeof file.id !== "number") {
      return undefined;
    }
    const id = file.id;

    function invoke(name: string, args: Argument[] = []): unknown {
      return exchange(name, id, args);
    }

    function yes(name: string, args: Argument[] = []): boolean {
      return invoke(name, args) === true;
    }

    function number(name: string, args: Argument[] = []): number {
      return (invoke(name, args) as number | undefined) ?? 0;
    }

    function text(name: string, args: Argument[] = []): string {
      return (invoke(name, args) as string | undefined) ?? "";
    }

    function snapshot(): SnapshotToken | null {
      const result = invoke("snapshot") as { token: number; cells: number } | undefined;
      return result
        ? {
            token: result.token,
            cells: () => result.cells,
            uri: () => "",
            release: () => {
              invoke("releaseSnapshot", [result.token]);
            }
          }
        : null;
    }

    function restore(snapshot: Snapshot): boolean {
      return yes("restore", [(snapshot as SnapshotToken).token]);
    }

    const document: EditorDocument = {
      free: () => {
        invoke("free");
      },
      revision: () => number("revision"),
      sheetCount: () => number("sheetCount"),
      sheetName: (sheet) => text("sheetName", [sheet]),
      sheetVisible: (sheet) => yes("sheetVisible", [sheet]),
      setSheetVisible: (sheet, visible) => yes("setSheetVisible", [sheet, visible]),
      addSheet: (name) => yes("addSheet", [name]),
      renameSheet: (sheet, name) => yes("renameSheet", [sheet, name]),
      duplicateSheet: (sheet, name) => yes("duplicateSheet", [sheet, name]),
      moveSheet: (sheet, to) => yes("moveSheet", [sheet, to]),
      deleteSheet: (sheet) => yes("deleteSheet", [sheet]),
      setSheetTabColor: (sheet, rgba) => yes("setSheetTabColor", [sheet, rgba]),
      rows: (sheet) => number("rows", [sheet]),
      columns: (sheet) => number("columns", [sheet]),
      cellCount: () => number("cellCount"),
      cellText: (sheet, row, column) => text("cellText", [sheet, row, column]),
      cellDisplay: (sheet, row, column) => text("cellDisplay", [sheet, row, column]),
      setCell: (sheet, row, column, value) => yes("setCell", [sheet, row, column, value]),
      evaluate: () => {
        invoke("evaluate");
      },
      evaluateChanged: (sheet) => {
        invoke("evaluateChanged", [sheet]);
      },
      editStructure: (sheet, at, count, rows, insert) =>
        yes("editStructure", [sheet, at, count, rows, insert]),
      rowHidden: (sheet, row) => yes("rowHidden", [sheet, row]),
      colHidden: (sheet, column) => yes("colHidden", [sheet, column]),
      setRowsHidden: (sheet, first, last, hidden) =>
        yes("setRowsHidden", [sheet, first, last, hidden]),
      colWidth: (sheet, column) => number("colWidth", [sheet, column]),
      rowHeight: (sheet, row) => number("rowHeight", [sheet, row]),
      colDistancePts: (sheet, from, to) => number("colDistancePts", [sheet, from, to]),
      rowDistancePts: (sheet, from, to) => number("rowDistancePts", [sheet, from, to]),
      cellMerge: (sheet, row, column) =>
        (invoke("cellMerge", [sheet, row, column]) as MergeRange | undefined) ?? null,
      cellStyle: (sheet, row, column) =>
        (invoke("cellStyle", [sheet, row, column]) as CellStyle | undefined) ?? null,
      styleRange: (sheet, r0, c0, r1, c1, background, ink, bold) =>
        yes("styleRange", [sheet, r0, c0, r1, c1, background, ink, bold]),
      formatRange: (sheet, r0, c0, r1, c1, format) =>
        yes("formatRange", [sheet, r0, c0, r1, c1, format]),
      sheetTabColor: (sheet) =>
        (invoke("sheetTabColor", [sheet]) as TabColor | undefined) ?? null,
      chartCount: (sheet) => number("chartCount", [sheet]),
      chartBounds: (sheet, chart) =>
        (invoke("chartBounds", [sheet, chart]) as ChartBounds | undefined) ?? null,
      copyRange: (sheet, r0, c0, r1, c1) => {
        const reply = invoke("copyRange", [sheet, r0, c0, r1, c1]) as
          { token: number; rows: number; columns: number } | undefined;
        const range: RangeToken | null = reply
          ? {
              token: reply.token,
              rows: () => reply.rows,
              columns: () => reply.columns,
              release: () => { invoke("releaseRange", [reply.token]); }
            }
          : null;
        return range;
      },
      pasteRange: (sheet, row, column, range) =>
        yes("pasteRange", [sheet, row, column, (range as RangeToken).token]),
      snapshot,
      restore,
      save: () => yes("save"),
      csvText: () => (invoke("csvText") as string | undefined) ?? null
    };
    gridCharts(document, {
      revision: document.revision,
      chart: (sheet, index) => (invoke("chart", [sheet, index]) as SheetChart | undefined) ?? null
    });
    documentNotices({
      importOmissions: () => (invoke("importOmissions") as string[] | undefined) ?? [],
      unsupportedFunctions: () => (invoke("unsupportedFunctions") as string[] | undefined) ?? []
    }).onOpen(notifyHost);
    return { document, name: file.name };
  }

  return { guestDocument, pickDocument, pollPick, requestNewDocument, printDocument, notifyHost, clipboard };
}
