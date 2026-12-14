// The Gnumeric-style toolbars: file, clipboard, structure and data actions on
// the standard row; font, alignment, merge, colors and number formats on the
// format row. Every button has a tooltip, and toggles show their current
// state while unavailable buttons are disabled.

import type { Element, PointerEvent } from "ziran";
import type { CellStyle } from "ziran/gnumeric/workbook";
import { viewport } from "ziran";
import { measureTextWidth } from "ziran/ui/text-width";
import { Popover } from "ziran/ui/popover";
import { hasIcon, ToolIcon } from "./ToolIcon";
import { sortRows } from "../actions";
import { MenuList } from "./MenuList";
import { commands, editHyperlink } from "./commands";
import "./toolbar.css";
import { autoSum } from "../autosum";
import { mergeAt } from "../cells";
import { copyCells, cutCells, pasteCells } from "../clipboard";
import { createFormulaChart } from "../charts";
import { MenuBarHeight, ToolbarHeight, ToolMenusTop } from "../metrics";
import { bottomRow, leftColumn, rightColumn, topRow } from "../selection";
import type { WorkbookState } from "../state";
import { formatSelection } from "../structure";
import { canRedo, canUndo, redo, undo } from "../undo";
import {
  anyMenuOpen,
  closeCommands,
  commandMenu,
  showCommands,
  closeToolTip,
  colorMenu,
  menuPosition,
  openToolMenu,
  toolMenu,
  toolTip
} from "./menu-state";
import type { ColorKind } from "./menu-state";
import {
  CurrencyFormat,
  MergeFormat,
  PercentFormat,
  ThousandsFormat,
  UnmergeFormat,
  boldSelection,
  italicSelection,
  saveCurrent,
  underlineSelection
} from "./menus";
import type { Host } from "./menus";

const ToolbarPadding = 4;
const ToolGap = 2;
const SeparatorSpace = 7;

interface Tool {
  id: string;
  label: string;
  title: string;
  width: number;
  disabled: boolean;
  active: boolean;
  accent: boolean;
  labelClass: string;
  menu: "" | "font" | "size" | "commands";
  color: "" | ColorKind;
  run: () => void;
}

function tool(
  id: string,
  label: string,
  title: string,
  width: number,
  run: () => void
): Tool {
  return {
    id,
    label,
    title,
    width: hasIcon(id) ? 34 : width,
    disabled: false,
    active: false,
    accent: false,
    labelClass: "",
    menu: "",
    color: "",
    run
  };
}

function activeStyle(wb: WorkbookState): CellStyle | null {
  const book = wb.book;
  return book
    ? book.cellStyle(wb.view.sheet, wb.selection.row, wb.selection.column)
    : null;
}

function singleCellSelection(wb: WorkbookState): boolean {
  return topRow(wb) === bottomRow(wb) && leftColumn(wb) === rightColumn(wb);
}

function openColorMenu(kind: ColorKind, x: number): void {
  colorMenu.value = { kind, x, y: ToolMenusTop };
}

function describeTool(id: string, title: string, x: number, top: number): boolean {
  if (toolTip.value?.id === id) {
    return false;
  }
  toolTip.value = { id, title, x, y: top + ToolbarHeight };
  return true;
}

function toolButton(entry: Tool, left: number, top: number): Element {
  let className = "wb-tool";
  if (entry.active) {
    className += " wb-tool-active";
  }
  if (entry.accent) {
    className += " wb-tool-accent";
  }
  if (entry.disabled) {
    className += " wb-tool-disabled";
  }
  if (entry.labelClass !== "") {
    className += " " + entry.labelClass;
  }
  return (
    <button
      id={entry.id}
      className={className}
      aria-label={entry.title}
      aria-disabled={entry.disabled}
      style={`width:${entry.width}px`}
      onPointerMove={(event: PointerEvent) =>
        describeTool(entry.id, entry.title, event.clientX, top)
      }
      onPointerLeave={() => {
        if (toolTip.value?.id === entry.id) {
          closeToolTip();
          return true;
        }
        return false;
      }}
      onClick={() => {
        if (entry.disabled) {
          return;
        }
        const tip = toolTip.value;
        const anchor = tip && tip.id === entry.id ? Math.min(left, tip.x) : left;
        closeToolTip();
        if (entry.menu === "commands") {
          showCommands(entry.id, anchor, top + ToolbarHeight);
        } else if (entry.menu !== "") {
          openToolMenu(entry.menu === "font" ? "font" : "size", anchor);
        } else if (entry.color !== "") {
          openColorMenu(entry.color === "text" ? "text" : "fill", anchor);
        } else {
          entry.run();
        }
      }}
    >
      {hasIcon(entry.id) ? <ToolIcon id={entry.id} /> : entry.label}
    </button>
  );
}

function historyButton(entry: Tool, x: number, top: number): Element {
  const id = entry.id + "-history";
  const title =
    entry.id === "wb-tool-undo" ? "Undo several actions" : "Redo several actions";
  return (
    <button
      className="wb-history"
      disabled={entry.disabled}
      id={id}
      aria-label={title}
      onPointerMove={(event: PointerEvent) =>
        describeTool(id, title, event.clientX, top)
      }
      onPointerLeave={closeToolTip}
      onClick={() => {
        closeToolTip();
        showCommands(entry.id, x, top + ToolbarHeight);
      }}
    >
      ▾
    </button>
  );
}

function toolbarRow(groups: Tool[][], top: number): Element[] {
  const elements: Element[] = [];
  let left = ToolbarPadding;
  for (let group = 0; group < groups.length; group += 1) {
    if (group > 0) {
      elements.push(<div className="wb-tool-sep" />);
      left += SeparatorSpace;
    }
    const tools = groups[group];
    for (let index = 0; index < tools.length; index += 1) {
      const entry = tools[index];
      elements.push(toolButton(entry, left, top));
      left += entry.width + ToolGap;
      if (entry.id === "wb-tool-undo" || entry.id === "wb-tool-redo") {
        elements.push(historyButton(entry, left, top));
        left += 18 + ToolGap;
      }
    }
  }
  return elements;
}

function dropdown(id: string, label: string, title: string, width: number): Tool {
  const entry = tool(id, label, title, width, () => {});
  entry.menu = "commands";
  entry.active = commandMenu.value.id === id;
  return entry;
}

function standardTools(wb: WorkbookState, host: Host): Tool[][] {
  const save = tool("wb-tool-save", "Save", "Save the current workbook", 44, () => {
    saveCurrent(wb, host);
  });
  save.disabled = !wb.book;
  save.accent = !save.disabled && wb.saving.dirty;
  const undoTool = tool("wb-tool-undo", "Undo", "Undo the last action", 44, () =>
    undo(wb)
  );
  undoTool.disabled = !canUndo(wb);
  const redoTool = tool("wb-tool-redo", "Redo", "Redo the undone action", 44, () =>
    redo(wb)
  );
  redoTool.disabled = !canRedo(wb);
  const paste = tool("wb-tool-paste", "Paste", "Paste the clipboard", 46, () =>
    pasteCells(wb)
  );
  paste.disabled = !wb.clipboard.hasText();
  const newTool = tool("wb-tool-new", "New", "Create a new workbook", 40, () => {
    if (host.newDocument) {
      host.newDocument();
    }
  });
  newTool.disabled = !host.newDocument;
  const print = tool("wb-tool-print", "Print", "Print the current file", 44, () => {
    if (host.print) {
      host.print();
    }
  });
  print.disabled = !host.print;
  const preview = tool("wb-tool-preview", "Preview", "Print preview", 34, () =>
    host.print?.(true)
  );
  preview.disabled = !host.print;
  return [
    [
      newTool,
      tool("wb-tool-open", "Open", "Open a file", 44, () => host.pickDocument(false)),
      save,
      print,
      preview
    ],
    [
      tool("wb-tool-cut", "Cut", "Cut the selection", 38, () => cutCells(wb)),
      tool("wb-tool-copy", "Copy", "Copy the selection", 44, () => copyCells(wb)),
      paste
    ],
    [undoTool, redoTool],
    [tool("wb-tool-link", "Link", "Insert a Hyperlink", 34, () => editHyperlink(wb))],
    [
      tool("wb-tool-sum", "Σ", "Sum into the current cell", 26, () => autoSum(wb)),
      dropdown("wb-tool-function", "ƒ(x)", "Edit a function in the current cell", 36)
    ],
    [
      tool(
        "wb-tool-sort-asc",
        "Sort ↑",
        "Sort the selected region in ascending order based on the first column selected",
        34,
        () => sortRows(wb, false)
      ),
      tool(
        "wb-tool-sort-desc",
        "Sort ↓",
        "Sort the selected region in descending order based on the first column selected",
        34,
        () => sortRows(wb, true)
      )
    ],
    [
      tool("wb-tool-chart", "Chart", "Insert a Chart", 48, () =>
        createFormulaChart(wb)
      ),
      dropdown("wb-tool-zoom", String(wb.view.zoom) + "%  ▾", "Zoom", 78)
    ]
  ];
}

function formatTools(wb: WorkbookState, style: CellStyle | null): Tool[][] {
  const font = style && style.fontName.length > 0 ? style.fontName : "Sans";
  const size = style && style.fontSize > 0 ? String(Math.round(style.fontSize)) : "10";
  const alignH = style ? style.alignH : 0;
  const bold = tool("wb-tool-bold", "B", "Bold", 34, () => boldSelection(wb));
  bold.active = style ? style.bold : false;
  bold.labelClass = "wb-tool-bold";
  const italic = tool("wb-tool-italic", "I", "Italic", 34, () => italicSelection(wb));
  italic.active = style ? style.italic : false;
  italic.labelClass = "wb-tool-italic";
  const underline = tool("wb-tool-underline", "U", "Underline", 34, () =>
    underlineSelection(wb)
  );
  underline.active = style ? style.underline : false;
  underline.labelClass = "wb-tool-underline";
  const left = tool("wb-tool-align-left", "L", "Align left", 24, () =>
    formatSelection(wb, 510)
  );
  left.active = alignH === 2;
  const center = tool("wb-tool-align-center", "C", "Center horizontally", 24, () =>
    formatSelection(wb, 511)
  );
  center.active = alignH === 8;
  const right = tool("wb-tool-align-right", "R", "Align right", 24, () =>
    formatSelection(wb, 512)
  );
  right.active = alignH === 4;
  const merge = tool("wb-tool-merge", "Merge", "Merge a range of cells", 50, () =>
    formatSelection(wb, MergeFormat)
  );
  merge.disabled = singleCellSelection(wb);
  const unmerge = tool(
    "wb-tool-unmerge",
    "Unmerge",
    "Split merged ranges of cells",
    62,
    () => formatSelection(wb, UnmergeFormat)
  );
  unmerge.disabled = mergeAt(wb, wb.selection.row, wb.selection.column) === null;
  const across = tool(
    "wb-tool-across",
    "Center across",
    "Center horizontally across the selection",
    34,
    () => formatSelection(wb, 518)
  );
  across.active = alignH === 64;
  const superscript = tool("wb-tool-superscript", "A²", "Superscript", 34, () =>
    formatSelection(wb, 583)
  );
  const subscript = tool("wb-tool-subscript", "A₂", "Subscript", 34, () =>
    formatSelection(wb, 584)
  );
  superscript.active = style?.script === 1;
  subscript.active = style?.script === -1;
  return [
    [
      tool("wb-tool-font", font + " ▾", "Change font", 96, () => {}),
      tool("wb-tool-size", size + " ▾", "Change font size", 56, () => {})
    ],
    [bold, italic, underline],
    [left, center, right, across],
    [
      merge,
      unmerge,
      dropdown("wb-tool-vertical", "Vertical", "Vertical Alignment", 34)
    ],
    [
      tool("wb-tool-currency", "$", "Format the selection as accounting", 26, () =>
        formatSelection(wb, CurrencyFormat)
      ),
      tool("wb-tool-percent", "%", "Format the selection as percentage", 26, () =>
        formatSelection(wb, PercentFormat)
      ),
      tool(
        "wb-tool-thousands",
        "1,000",
        "Set the format of the selected cells to include a thousands separator",
        52,
        () => formatSelection(wb, ThousandsFormat)
      ),
      tool(
        "wb-tool-precision-plus",
        "+.0",
        "Increase the number of decimals displayed",
        34,
        () => formatSelection(wb, 527)
      ),
      tool(
        "wb-tool-precision-minus",
        "−.0",
        "Decrease the number of decimals displayed",
        34,
        () => formatSelection(wb, 528)
      )
    ],
    [
      tool(
        "wb-tool-outdent",
        "Outdent",
        "Decrease the indent, and align the contents to the left",
        34,
        () => formatSelection(wb, 515)
      ),
      tool(
        "wb-tool-indent",
        "Indent",
        "Increase the indent, and align the contents to the left",
        34,
        () => formatSelection(wb, 516)
      )
    ],
    [superscript, subscript],
    [
      dropdown("wb-tool-border", "Borders", "Borders", 34),
      tool("wb-tool-fill", "Fill", "Background", 34, () => {}),
      tool("wb-tool-ink", "A", "Foreground", 34, () => {})
    ]
  ];
}

function withMenus(wb: WorkbookState, groups: Tool[][]): Tool[][] {
  groups[0][0].menu = "font";
  groups[0][0].active = toolMenu.value.kind === "font";
  groups[0][1].menu = "size";
  groups[0][1].active = toolMenu.value.kind === "size";
  const colors = groups[groups.length - 1];
  colors[1].color = "fill";
  colors[1].active = colorMenu.value.kind === "fill";
  colors[2].color = "text";
  colors[2].active = colorMenu.value.kind === "text";
  return groups;
}

export function Toolbar(props: { wb: WorkbookState; host: Host }): Element {
  const wb = props.wb;
  const groups = withMenus(wb, formatTools(wb, activeStyle(wb)));
  // Use the renderer's font metrics. Gnumeric centers the full label under
  // the tool and only wraps it when the window is too narrow.
  const label = measureTextWidth("wb-tip-measure", () => toolTip.value?.title || "");
  const tipWidth = (): number =>
    Math.min(viewport().width, Math.ceil(label.width()) + 28);

  return (
    <div className="wb-toolbars">
      <div className="wb-toolbar" role="toolbar" aria-label="Standard">
        {toolbarRow(standardTools(wb, props.host), MenuBarHeight + 1)}
      </div>
      <div className="wb-toolbar" role="toolbar" aria-label="Format">
        {toolbarRow(groups, MenuBarHeight + ToolbarHeight)}
      </div>
      <Popover
        id="wb-command-menu"
        open={() => commandMenu.value.id !== ""}
        position={() => menuPosition(commandMenu.value.x, commandMenu.value.y, 180)}
        width={180}
        onClose={closeCommands}
      >
        <MenuList items={commands(wb)} close={closeCommands} />
      </Popover>
      {label.measurements}
      <Popover
        id="wb-toolbar-tip"
        open={() => toolTip.value !== null && !anyMenuOpen()}
        position={() =>
          menuPosition(
            (toolTip.value?.x || 0) - Math.floor(tipWidth() / 2),
            (toolTip.value?.y || 0) + 5,
            tipWidth(),
            56
          )
        }
        placement="bottom-start"
        width={tipWidth}
        onClose={closeToolTip}
      >
        <div className="wb-tip" role="tooltip">
          {toolTip.value ? toolTip.value.title : ""}
        </div>
      </Popover>
    </div>
  );
}
