// The Workbook editor view: toolbar, formula bar, virtual-scrolling grid with
// in-cell editing mirror, embedded charts, sheet tabs, context and format
// menus. All state lives in the editor; this file renders it and forwards
// input. The formula bar and in-cell mirror always show the cell's full real
// value, never the rounded display text.

import type { Element } from "ziran";
import { signal, Signal } from "ziran";
import { focus, viewport } from "ziran/ui";
import { Popover } from "../../../../modules/ui/popover";
import {
  Editor,
  applyFill,
  aimFill,
  canPick,
  canRedo,
  canUndo,
  changeEdit,
  chartImage,
  colHidden,
  columnX,
  commitCell,
  copyCell,
  cutCell,
  endEdit,
  ensureVisible,
  fillHandleBounds,
  fillOutline,
  formulaEditing,
  formatSelection,
  glyphWidth,
  goToFirstCell,
  gridColWidth,
  gridColumnAt,
  gridCommand,
  gridColumns,
  gridRows,
  gridRowAt,
  gridRowHeight,
  handleGridKeys,
  hiddenSheetCount,
  inlineBounds,
  invalidate,
  moveSelection,
  nextVisibleRow,
  pasteCells,
  prepareGrid,
  readGridCell,
  readReferenceOutline,
  redoCommand,
  rowHidden,
  rowY,
  save,
  selectAllCells,
  selectCell,
  selectSheet,
  selectionFirstColumn,
  selectionFirstRow,
  selectionLastColumn,
  selectionLastRow,
  selectionOutline,
  setRowsHidden,
  setShowHiddenSheets,
  sheetCount,
  sheetPtsToScreenX,
  sheetPtsToScreenY,
  shownSheets,
  startEdit,
  startPick,
  tickFrame,
  undoCommand,
  writePick
} from "./editor";
import { HeaderHeight, RowHeaderWidth, Rect } from "./grid";
import { hasText } from "../../../../modules/clipboard/clipboard";

const MenuBarHeight = 26;
const ToolbarHeight = 32;
const TabsHeight = 28;
const AboveGrid = 60;

interface MenuItem {
  id: number;
  label: string;
  accelerator?: string;
  disabled?: boolean;
  separator?: boolean;
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
}

const openMenu: Signal<number> = signal(-1);

interface GridMenuState {
  open: boolean;
  row: boolean;
  column: boolean;
  x: number;
  y: number;
}

const gridMenu: Signal<GridMenuState> = signal({
  open: false,
  row: false,
  column: false,
  x: 0,
  y: 0
});

interface FormatMenuState {
  kind: number;
  x: number;
  y: number;
}

const formatMenu: Signal<FormatMenuState> = signal({ kind: 0, x: 0, y: 0 });

export interface ViewProps {
  ed: Editor;
  frame: () => boolean;
  command: (id: number) => void;
  pickDocument: (saveAs: boolean) => void;
}

function menuGroups(ed: Editor): MenuGroup[] {
  const hidden = hiddenSheetCount(ed);
  return [
    {
      label: "File",
      items: [
        { id: 101, label: "Open…", accelerator: "Ctrl+O" },
        { id: 102, label: "Save", accelerator: "Ctrl+S" },
        { id: 103, label: "Save As…", accelerator: "Ctrl+Shift+S" }
      ]
    },
    {
      label: "Edit",
      items: [
        { id: 201, label: "Undo", accelerator: "Ctrl+Z", disabled: !canUndo(ed) },
        { id: 202, label: "Redo", accelerator: "Ctrl+Y", disabled: !canRedo(ed) },
        { id: 0, label: "", separator: true },
        { id: 1, label: "Cut", accelerator: "Ctrl+X" },
        { id: 2, label: "Copy", accelerator: "Ctrl+C" },
        { id: 3, label: "Paste", accelerator: "Ctrl+V" },
        { id: 4, label: "Clear contents", accelerator: "Delete" },
        { id: 0, label: "", separator: true },
        { id: 203, label: "Select all", accelerator: "Ctrl+A" }
      ]
    },
    {
      label: "View",
      items: [
        { id: 301, label: "Go to first cell", accelerator: "Ctrl+Home" },
        {
          id: 302,
          label: ed.showHiddenSheets ? "Hide hidden sheets" : "Show hidden sheets",
          disabled: hidden === 0
        }
      ]
    },
    {
      label: "Insert",
      items: [
        { id: 6, label: "Row above" },
        { id: 10, label: "Row below" },
        { id: 8, label: "Column before" }
      ]
    },
    {
      label: "Sheet",
      items: [
        { id: 401, label: "Add sheet" },
        { id: 402, label: "Previous sheet", disabled: ed.sheetIndex === 0 },
        {
          id: 403,
          label: "Next sheet",
          disabled: ed.sheetIndex + 1 >= sheetCount(ed)
        },
        { id: 404, label: "Recalculate" },
        { id: 405, label: "Create formula chart from selection" }
      ]
    },
    {
      label: "Format",
      items: [
        { id: 500, label: "Bold" },
        { id: 501, label: "Italic" },
        { id: 503, label: "Increase font size" },
        { id: 504, label: "Decrease font size" },
        { id: 510, label: "Align left" },
        { id: 511, label: "Align center" },
        { id: 512, label: "Align right" },
        { id: 520, label: "General number" },
        { id: 521, label: "Two decimal places" },
        { id: 522, label: "USD currency" },
        { id: 523, label: "Percentage" },
        { id: 524, label: "Date" }
      ]
    },
    {
      label: "Font",
      items: [
        { id: 550, label: "Noto Sans" },
        { id: 551, label: "Noto Serif" },
        { id: 552, label: "DejaVu Sans Mono" },
        { id: 560, label: "10 pt" },
        { id: 561, label: "12 pt" },
        { id: 562, label: "14 pt" },
        { id: 563, label: "18 pt" },
        { id: 564, label: "24 pt" }
      ]
    },
    {
      label: "Color",
      items: [
        { id: 530, label: "Text: black" },
        { id: 531, label: "Text: red" },
        { id: 532, label: "Text: green" },
        { id: 533, label: "Text: blue" },
        { id: 534, label: "Text: white" },
        { id: 535, label: "Text: purple" },
        { id: 540, label: "Clear cell fill" },
        { id: 541, label: "Fill: yellow" },
        { id: 542, label: "Fill: green" },
        { id: 543, label: "Fill: blue" },
        { id: 544, label: "Fill: purple" },
        { id: 545, label: "Fill: red" }
      ]
    }
  ];
}

function Menubar(props: ViewProps): Element {
  const ed = props.ed;
  const groups = menuGroups(ed);
  const buttons: Element[] = [];
  const popovers: Element[] = [];
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    buttons.push(
      <div
        key={group.label}
        className={"wb-menu-button" + (openMenu.value === index ? " wb-menu-open" : "")}
        onClick={() => {
          openMenu.value = openMenu.value === index ? -1 : index;
        }}
        onPointerEnter={() => {
          if (openMenu.value >= 0 && openMenu.value !== index) {
            openMenu.value = index;
          }
          return false;
        }}
      >
        {group.label}
      </div>
    );
    popovers.push(
      <Popover
        id={"wb-menu-" + String(index)}
        open={() => openMenu.value === index}
        position={() => ({ x: 2 + index * 58, y: MenuBarHeight })}
        width={220}
        onClose={() => {
          if (openMenu.value === index) {
            openMenu.value = -1;
          }
        }}
      >
        <div className="wb-menu-list">
          {group.items.map((item: MenuItem): Element =>
            item.separator ? (
              <div className="wb-menu-sep" />
            ) : (
              <div
                className={"wb-menu-item" + (item.disabled ? " wb-menu-disabled" : "")}
                onClick={() => {
                  if (item.disabled || item.id === 0) {
                    return;
                  }
                  openMenu.value = -1;
                  props.command(item.id);
                }}
              >
                <span>{item.label}</span>
                <span className="wb-menu-accel">{item.accelerator ?? ""}</span>
              </div>
            )
          )}
        </div>
      </Popover>
    );
  }
  return (
    <div className="wb-menubar">
      {buttons}
      {popovers}
    </div>
  );
}

function ToolButton(props: {
  label: string;
  accent?: boolean;
  wide?: boolean;
  title?: string;
  onPress: () => void;
}): Element {
  return (
    <div
      className={
        "wb-tool" +
        (props.accent ? " wb-tool-accent" : "") +
        (props.wide ? " wb-tool-wide" : "")
      }
      title={props.title}
      onClick={() => props.onPress()}
    >
      {props.label}
    </div>
  );
}

function Toolbar(props: ViewProps): Element {
  const ed = props.ed;
  return (
    <div className="wb-toolbar" style={"top:" + String(MenuBarHeight) + "px"}>
      <ToolButton
        label="Save"
        accent={ed.dirty}
        title="Save (Ctrl+S)"
        onPress={() => save(ed, true)}
      />
      <ToolButton
        label="+Row"
        title="Insert row above"
        onPress={() => gridCommand(ed, 6)}
      />
      <ToolButton label="-Row" title="Delete row" onPress={() => gridCommand(ed, 7)} />
      <ToolButton
        label="+Col"
        title="Insert column before"
        onPress={() => gridCommand(ed, 8)}
      />
      <ToolButton
        label="-Col"
        title="Delete column"
        onPress={() => gridCommand(ed, 9)}
      />
      <ToolButton
        label="Chart"
        wide={true}
        title="Create formula chart from selection"
        onPress={() => props.command(405)}
      />
      <ToolButton label="B" title="Bold" onPress={() => formatSelection(ed, 500)} />
      <ToolButton label="I" title="Italic" onPress={() => formatSelection(ed, 501)} />
      <ToolButton
        label="A"
        title="Text color"
        onPress={() => {
          formatMenu.value = {
            kind: 1,
            x: 278,
            y: MenuBarHeight + ToolbarHeight + 2
          };
        }}
      />
      <ToolButton
        label="Fill"
        title="Cell fill"
        onPress={() => {
          formatMenu.value = {
            kind: 2,
            x: 308,
            y: MenuBarHeight + ToolbarHeight + 2
          };
        }}
      />
    </div>
  );
}

/** The formula input changed: diff against the previous buffer and feed the
    word-grouped edit machinery, exactly like the legacy field did. */
function applyFormulaInput(props: ViewProps, value: string): void {
  const ed = props.ed;
  if (value === ed.edit) {
    return;
  }
  let start = 0;
  const limit = Math.min(ed.edit.length, value.length);
  while (start < limit && ed.edit.charAt(start) === value.charAt(start)) {
    start += 1;
  }
  let endOld = ed.edit.length;
  let endNew = value.length;
  while (
    endOld > start &&
    endNew > start &&
    ed.edit.charAt(endOld - 1) === value.charAt(endNew - 1)
  ) {
    endOld -= 1;
    endNew -= 1;
  }
  let kind = 3;
  if (endNew === start) {
    kind = 2;
  } else if (endNew - start === 1) {
    kind = 1;
  }
  ed.pickStart = -1;
  changeEdit(ed, kind, start, endOld, value.slice(start, endNew));
}

function formulaKeyDown(
  props: ViewProps,
  event: { key: string; ctrlKey: boolean; shiftKey: boolean }
): boolean {
  const ed = props.ed;
  if (event.ctrlKey && event.key === "s") {
    if (event.shiftKey) {
      props.pickDocument(true);
    } else {
      save(ed, true);
    }
    return true;
  }
  if (!ed.editFocused) {
    return false;
  }
  if (event.key === "Enter" && !event.ctrlKey) {
    commitCell(ed);
    endEdit(ed);
    selectCell(ed, nextVisibleRow(ed, ed.selectedRow, 1), ed.selectedColumn);
    ensureVisible(ed);
    invalidate(ed);
    return true;
  }
  if (event.key === "Tab") {
    commitCell(ed);
    endEdit(ed);
    selectCell(ed, ed.selectedRow, Math.min(16383, ed.selectedColumn + 1));
    ensureVisible(ed);
    invalidate(ed);
    return true;
  }
  if (event.key === "Escape") {
    ed.edit = ed.editOriginal;
    ed.editCursor = ed.edit.length;
    ed.editAnchor = ed.editCursor;
    commitCell(ed);
    endEdit(ed);
    selectCell(ed, ed.selectedRow, ed.selectedColumn);
    invalidate(ed);
    return true;
  }
  if (event.ctrlKey && event.key === "z") {
    undoCommand(ed);
    return true;
  }
  if (event.ctrlKey && (event.key === "y" || (event.shiftKey && event.key === "Z"))) {
    redoCommand(ed);
    return true;
  }
  if (event.ctrlKey && event.key === "s") {
    save(ed, true);
    return true;
  }
  return false;
}

function FormulaBar(props: ViewProps): Element {
  const ed = props.ed;
  return (
    <div
      className="wb-formula"
      style={"top:" + String(MenuBarHeight + ToolbarHeight - 2) + "px"}
    >
      <div className="wb-fx">fx</div>
      <input
        id="wb-formula"
        className="wb-formula-input"
        type="text"
        value={ed.edit}
        placeholder="Value or =formula"
        spellcheck={false}
        onInput={(value: string) => {
          applyFormulaInput(props, value);
        }}
        onSelectionChange={(event: { anchor: number; caret: number }) => {
          ed.editAnchor = event.anchor;
          ed.editCursor = event.caret;
        }}
        onKeyDown={(event: { key: string; ctrlKey: boolean; shiftKey: boolean }) =>
          formulaKeyDown(props, event)
        }
      />
    </div>
  );
}

function cellOutline(
  key: string,
  bounds: Rect,
  color: string,
  thickness: number
): Element[] {
  const lines: Element[] = [];
  if (bounds.width <= 0 || bounds.height <= 0) {
    return lines;
  }
  for (let line = 0; line < thickness; line += 1) {
    const inset = line;
    lines.push(
      <div
        key={key + String(line)}
        className="wb-outline"
        style={
          "left:" +
          String(bounds.x + inset) +
          "px;top:" +
          String(bounds.y + inset) +
          "px;width:" +
          String(bounds.width - inset * 2) +
          "px;height:" +
          String(bounds.height - inset * 2) +
          "px;border-color:" +
          color
        }
      />
    );
  }
  return lines;
}

function ColumnLabel(column: number): string {
  let label = "";
  let value = column;
  while (value >= 26) {
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26) - 1;
  }
  return String.fromCharCode(65 + value) + label;
}

function Grid(props: ViewProps, table: Rect, here: boolean, spans: boolean): Element[] {
  const ed = props.ed;
  const book = ed.workbook;
  const out: Element[] = [];
  const isOds = book ? book.isOds() : false;
  const rows = Math.min(gridRows(ed), ed.scrollRow + ed.visibleRows);
  const columns = Math.min(gridColumns(ed), ed.scrollColumn + ed.visibleColumns);
  // Corner box
  out.push(
    <div
      key="corner"
      className="wb-head"
      style={
        "left:0px;top:" +
        String(table.y) +
        "px;width:" +
        String(RowHeaderWidth) +
        "px;height:" +
        String(HeaderHeight) +
        "px"
      }
    />
  );
  for (let column = ed.scrollColumn; column < columns; column += 1) {
    const width = gridColWidth(ed, column);
    if (width <= 0) {
      continue;
    }
    const selected = here && ed.selectionAxis === 2 && column === ed.selectedColumn;
    out.push(
      <div
        key={"col" + String(column)}
        className={"wb-head" + (selected ? " wb-head-selected" : "")}
        style={
          "left:" +
          String(columnX(ed, table, column)) +
          "px;top:" +
          String(table.y) +
          "px;width:" +
          String(width) +
          "px;height:" +
          String(HeaderHeight) +
          "px"
        }
      >
        {ColumnLabel(column)}
      </div>
    );
  }
  for (let row = ed.scrollRow; row < rows; row += 1) {
    const y = rowY(ed, table, row);
    const height = gridRowHeight(ed, row);
    if (rowHidden(ed, row)) {
      if (height > 0) {
        out.push(
          <div
            key={"hiddenrow" + String(row)}
            className="wb-head"
            style={
              "left:0px;top:" +
              String(y) +
              "px;width:" +
              String(table.width) +
              "px;height:" +
              String(height) +
              "px"
            }
          >
            <div className="wb-hidden-row-line" />
          </div>
        );
      }
      continue;
    }
    const rowSelected = here && ed.selectionAxis === 1 && row === ed.selectedRow;
    out.push(
      <div
        key={"row" + String(row)}
        className={"wb-head" + (rowSelected ? " wb-head-selected" : "")}
        style={
          "left:0px;top:" +
          String(y) +
          "px;width:" +
          String(RowHeaderWidth) +
          "px;height:" +
          String(height) +
          "px"
        }
      >
        {String(row + 1)}
      </div>
    );
    for (let column = ed.scrollColumn; column < columns; column += 1) {
      const width = gridColWidth(ed, column);
      if (width <= 0) {
        continue;
      }
      const cell = readGridCell(
        ed,
        table,
        here,
        isOds,
        spans,
        row,
        column,
        y,
        height,
        width
      );
      if (!cell) {
        continue;
      }
      const clippedWidth = Math.min(cell.width, ed.gridRight - cell.x);
      const clippedHeight = Math.min(cell.height, ed.gridBottom - cell.y);
      if (clippedWidth <= 0 || clippedHeight <= 0) {
        continue;
      }
      const borders = cell.style;
      out.push(
        <div
          key={"cell" + String(row) + "_" + String(column)}
          className="wb-cell"
          style={
            "left:" +
            String(cell.x) +
            "px;top:" +
            String(cell.y) +
            "px;width:" +
            String(clippedWidth) +
            "px;height:" +
            String(clippedHeight) +
            "px;background:" +
            cell.fill +
            ";color:" +
            cell.ink +
            ";font-size:" +
            String(cell.fontSize) +
            "px" +
            (cell.bold ? ";font-weight:700" : "") +
            (cell.italic ? ";font-style:italic" : "") +
            (cell.align === 1
              ? ";text-align:center"
              : cell.align === 2
                ? ";text-align:right"
                : "") +
            (borders && borders.borderTopWidth > 0
              ? ";border-top:" +
                String(borders.borderTopWidth) +
                "px solid " +
                packedCss(borders.borderTopRgba)
              : "") +
            (borders && borders.borderBottomWidth > 0
              ? ";border-bottom:" +
                String(borders.borderBottomWidth) +
                "px solid " +
                packedCss(borders.borderBottomRgba)
              : "") +
            (borders && borders.borderLeftWidth > 0
              ? ";border-left:" +
                String(borders.borderLeftWidth) +
                "px solid " +
                packedCss(borders.borderLeftRgba)
              : "") +
            (borders && borders.borderRightWidth > 0
              ? ";border-right:" +
                String(borders.borderRightWidth) +
                "px solid " +
                packedCss(borders.borderRightRgba)
              : "")
          }
        >
          {cell.display}
        </div>
      );
    }
  }
  return out;
}

import { packedToCss } from "./grid";

function packedCss(packed: number): string {
  return packedToCss(packed);
}

function Charts(props: ViewProps, table: Rect): Element[] {
  const ed = props.ed;
  const book = ed.workbook;
  const out: Element[] = [];
  if (!book) {
    return out;
  }
  const count = Math.min(book.chartCount(ed.sheetIndex), 24);
  for (let index = 0; index < count; index += 1) {
    const bounds = book.chartBounds(ed.sheetIndex, index);
    if (!bounds) {
      continue;
    }
    const x1 = sheetPtsToScreenX(ed, table, bounds.leftPts);
    const y1 = sheetPtsToScreenY(ed, table, bounds.topPts);
    const x2 = sheetPtsToScreenX(ed, table, bounds.rightPts);
    const y2 = sheetPtsToScreenY(ed, table, bounds.bottomPts);
    if (x2 - x1 < 24 || y2 - y1 < 24) {
      continue;
    }
    let rw = Math.floor(x2 - x1 + 0.5);
    let rh = Math.floor(y2 - y1 + 0.5);
    rw = Math.max(80, Math.min(1280, rw));
    rh = Math.max(60, Math.min(960, rh));
    const image = chartImage(ed, index, rw, rh);
    if (!image) {
      continue;
    }
    out.push(
      <img
        key={"chart" + String(index) + "_" + String(ed.changeCount)}
        className="wb-chart"
        src={image}
        width={Math.floor(x2 - x1)}
        height={Math.floor(y2 - y1)}
        style={"left:" + String(x1) + "px;top:" + String(y1) + "px"}
      />
    );
  }
  return out;
}

function InlineMirror(props: ViewProps, table: Rect): Element | null {
  const ed = props.ed;
  const bounds = inlineBounds(ed, table, ed.edit);
  if (bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }
  const caret =
    4 + glyphWidth(ed.edit.slice(0, Math.min(ed.editCursor, ed.edit.length)));
  return (
    <div
      className="wb-inline"
      style={
        "left:" +
        String(bounds.x) +
        "px;top:" +
        String(bounds.y) +
        "px;width:" +
        String(bounds.width) +
        "px;height:" +
        String(bounds.height) +
        "px;font-size:" +
        String(fontSizeFor(ed)) +
        "px"
      }
    >
      <span className="wb-inline-text">{ed.edit}</span>
      <div
        className="wb-caret"
        style={
          "left:" +
          String(Math.min(caret, bounds.width - 2)) +
          "px;height:" +
          String(Math.max(4, bounds.height - 10)) +
          "px"
        }
      />
    </div>
  );
}

function fontSizeFor(ed: Editor): number {
  const book = ed.workbook;
  if (!book) {
    return 14;
  }
  const style = book.cellStyle(ed.sheetIndex, ed.selectedRow, ed.selectedColumn);
  if (style && style.fontSize > 0) {
    return Math.max(6, Math.min(96, Math.floor(style.fontSize * 1.33 + 0.5)));
  }
  return 14;
}

function gridPointerDown(
  props: ViewProps,
  table: Rect,
  x: number,
  y: number,
  shift: boolean
): void {
  const ed = props.ed;
  closeMenus();
  const bodyX = table.x + RowHeaderWidth;
  const bodyY = table.y + HeaderHeight;
  const hitRow = gridRowAt(ed, table, y);
  const hitColumn = gridColumnAt(ed, table, x);
  const onCell =
    x >= bodyX &&
    y >= bodyY &&
    hitRow < gridRows(ed) &&
    hitRow < ed.scrollRow + ed.visibleRows &&
    hitColumn < gridColumns(ed) &&
    hitColumn < ed.scrollColumn + ed.visibleColumns;
  const handle = fillHandleBounds(ed, table);
  const inHandle =
    handle.width > 0 &&
    x >= handle.x &&
    y >= handle.y &&
    x < handle.x + handle.width &&
    y < handle.y + handle.height;
  if (x >= bodyX && y >= bodyY && rowHidden(ed, hitRow)) {
    setRowsHidden(ed, hitRow, hitRow, false);
    selectCell(ed, hitRow, ed.selectedColumn);
    invalidate(ed);
    return;
  }
  if (inHandle) {
    ed.dragMode = 3;
    ed.fillAxis = 0;
    invalidate(ed);
    return;
  }
  if (onCell && canPick(ed)) {
    startPick(ed, hitRow, hitColumn);
    ed.dragMode = 2;
    invalidate(ed);
    return;
  }
  if (onCell && shift && !ed.editFocused && here(ed)) {
    ed.selectionAxis = 0;
    ed.rangeRow = hitRow;
    ed.rangeColumn = hitColumn;
    ed.dragMode = 1;
    invalidate(ed);
    return;
  }
  if (onCell) {
    const second =
      ed.framesSinceClick < 24 &&
      hitRow === ed.lastClickRow &&
      hitColumn === ed.lastClickColumn;
    if (ed.editFocused) {
      commitCell(ed);
      endEdit(ed);
    }
    selectCell(ed, hitRow, hitColumn);
    if (second) {
      startEdit(ed);
      focusFormula(ed);
    }
    ed.framesSinceClick = 0;
    ed.lastClickRow = hitRow;
    ed.lastClickColumn = hitColumn;
    ed.dragMode = 1;
    invalidate(ed);
    return;
  }
  if (x >= bodyX && y < bodyY && y >= table.y) {
    if (
      hitColumn < gridColumns(ed) &&
      hitColumn < ed.scrollColumn + ed.visibleColumns
    ) {
      if (ed.editFocused) {
        commitCell(ed);
        endEdit(ed);
      }
      selectCell(ed, ed.selectedRow, hitColumn);
      ed.selectionAxis = 2;
      ed.framesSinceClick = 1000;
      invalidate(ed);
    }
    return;
  }
  if (x < bodyX && y >= bodyY && y < table.y + table.height) {
    if (hitRow < gridRows(ed) && hitRow < ed.scrollRow + ed.visibleRows) {
      if (ed.editFocused) {
        commitCell(ed);
        endEdit(ed);
      }
      if (shift && ed.selectionAxis === 1) {
        ed.rangeRow = hitRow;
      } else {
        selectCell(ed, hitRow, ed.selectedColumn);
        ed.selectionAxis = 1;
      }
      ed.framesSinceClick = 1000;
      invalidate(ed);
    }
  }
}

function here(ed: Editor): boolean {
  return ed.sheetIndex === ed.editSheet;
}

let dragTick = 0;

function gridPointerMove(props: ViewProps, table: Rect, x: number, y: number): void {
  const ed = props.ed;
  if (ed.dragMode === 0) {
    return;
  }
  const bodyX = table.x + RowHeaderWidth;
  const bodyY = table.y + HeaderHeight;
  dragTick += 1;
  if (dragTick % 4 === 0) {
    if (y >= bodyY + ed.gridBodyHeight && ed.scrollRow + ed.visibleRows < 16777216) {
      ed.scrollRow += 1;
    }
    if (y < bodyY && ed.scrollRow > 0) {
      ed.scrollRow -= 1;
    }
    if (
      x >= bodyX + table.width - RowHeaderWidth &&
      ed.scrollColumn + ed.visibleColumns < 16384
    ) {
      ed.scrollColumn += 1;
    }
    if (x < bodyX && ed.scrollColumn > 0) {
      ed.scrollColumn -= 1;
    }
  }
  let row = ed.scrollRow;
  if (y > bodyY) {
    row = gridRowAt(ed, table, y);
  }
  row = Math.min(row, Math.min(ed.scrollRow + ed.visibleRows - 1, 16777215));
  let column = ed.scrollColumn;
  if (x > bodyX) {
    column = gridColumnAt(ed, table, x);
  }
  column = Math.min(column, Math.min(ed.scrollColumn + ed.visibleColumns - 1, 16383));
  if (ed.dragMode === 1 && !ed.editFocused && here(ed)) {
    ed.selectionAxis = 0;
    ed.rangeRow = row;
    ed.rangeColumn = column;
  }
  if (
    ed.dragMode === 2 &&
    ed.pickStart >= 0 &&
    (row !== ed.pickRow || column !== ed.pickColumn)
  ) {
    ed.pickRow = row;
    ed.pickColumn = column;
    writePick(ed, ed.pickStart, ed.pickEnd, false);
  }
  if (ed.dragMode === 3) {
    aimFill(ed, row, column);
  }
  invalidate(ed);
}

function gridPointerUp(props: ViewProps): void {
  const ed = props.ed;
  if (ed.dragMode === 0) {
    return;
  }
  if (ed.dragMode === 3) {
    applyFill(ed);
  }
  ed.dragMode = 0;
  ed.dragFrames = 0;
  invalidate(ed);
}

function focusFormula(ed: Editor): void {
  focus("wb-formula", ed.editCursor);
}

function gridContextMenu(props: ViewProps, table: Rect, x: number, y: number): boolean {
  const ed = props.ed;
  const bodyX = table.x + RowHeaderWidth;
  const bodyY = table.y + HeaderHeight;
  const hitRow = gridRowAt(ed, table, y);
  const hitColumn = gridColumnAt(ed, table, x);
  if (x < bodyX && y >= bodyY) {
    if (hitRow < gridRows(ed) && !rowHidden(ed, hitRow)) {
      if (ed.editFocused) {
        commitCell(ed);
        endEdit(ed);
      }
      if (ed.selectionAxis !== 1) {
        selectCell(ed, hitRow, ed.selectedColumn);
      }
      ed.selectionAxis = 1;
      ed.framesSinceClick = 1000;
      gridMenu.value = { open: true, row: true, column: false, x, y };
      invalidate(ed);
      return true;
    }
    return false;
  }
  if (y < bodyY && y >= table.y && x >= bodyX) {
    if (hitColumn < gridColumns(ed)) {
      if (ed.editFocused) {
        commitCell(ed);
        endEdit(ed);
      }
      if (ed.selectionAxis !== 2) {
        selectCell(ed, ed.selectedRow, hitColumn);
      }
      ed.selectionAxis = 2;
      ed.framesSinceClick = 1000;
      gridMenu.value = { open: true, row: false, column: true, x, y };
      invalidate(ed);
      return true;
    }
    return false;
  }
  if (x >= bodyX && y >= bodyY) {
    if (hitRow < gridRows(ed) && !rowHidden(ed, hitRow)) {
      if (ed.editFocused) {
        commitCell(ed);
        endEdit(ed);
      }
      const inside =
        here(ed) &&
        ed.selectionAxis === 0 &&
        hitRow >= Math.min(ed.selectedRow, ed.rangeRow) &&
        hitRow <= Math.max(ed.selectedRow, ed.rangeRow) &&
        hitColumn >= Math.min(ed.selectedColumn, ed.rangeColumn) &&
        hitColumn <= Math.max(ed.selectedColumn, ed.rangeColumn);
      if (!inside) {
        selectCell(ed, hitRow, hitColumn);
      }
      gridMenu.value = { open: true, row: false, column: false, x, y };
      invalidate(ed);
      return true;
    }
  }
  return false;
}

function gridWheel(
  props: ViewProps,
  table: Rect,
  x: number,
  y: number,
  deltaX: number,
  deltaY: number,
  shift: boolean
): void {
  const ed = props.ed;
  if (
    x < table.x ||
    y < table.y ||
    x > table.x + table.width ||
    y > table.y + table.height
  ) {
    return;
  }
  const rows = Math.max(1, Math.round(Math.abs(deltaY) / 48));
  if (shift) {
    const columns = Math.max(1, Math.round(Math.abs(deltaY) / 48));
    if (deltaY < 0) {
      ed.scrollColumn -= columns;
    } else {
      ed.scrollColumn += columns;
    }
    if (ed.scrollColumn < 0) {
      ed.scrollColumn = 0;
    }
    if (ed.scrollColumn >= 16384) {
      ed.scrollColumn = 16383;
    }
    invalidate(ed);
    return;
  }
  if (deltaY < 0) {
    ed.scrollRow -= rows;
  } else {
    ed.scrollRow += rows;
  }
  if (ed.scrollRow < 0) {
    ed.scrollRow = 0;
  }
  if (ed.scrollRow >= 16777216) {
    ed.scrollRow = 16777215;
  }
  if (deltaX !== 0) {
    const columns = Math.max(1, Math.round(Math.abs(deltaX) / 48));
    if (deltaX < 0) {
      ed.scrollColumn -= columns;
    } else {
      ed.scrollColumn += columns;
    }
    if (ed.scrollColumn < 0) {
      ed.scrollColumn = 0;
    }
    if (ed.scrollColumn >= 16384) {
      ed.scrollColumn = 16383;
    }
  }
  invalidate(ed);
}

function closeMenus(): void {
  openMenu.value = -1;
  gridMenu.value = { open: false, row: false, column: false, x: 0, y: 0 };
  formatMenu.value = { kind: 0, x: 0, y: 0 };
}

// ------------------------------------------------------------- sheet tabs

const MaxShownTabs = 16;

function tabLuma(packed: number): number {
  const value = packed >>> 0;
  const r = (value >>> 24) & 255;
  const g = (value >>> 16) & 255;
  const b = (value >>> 8) & 255;
  return (r * 299 + g * 587 + b * 114) / 1000;
}

interface TabStyle {
  active: boolean;
  fill: string;
  ink: string;
  accent: string;
}

function tabStyle(ed: Editor, sheet: number): TabStyle {
  const book = ed.workbook;
  const color = book ? book.sheetTabColor(sheet) : null;
  const active = sheet === ed.sheetIndex;
  const colored = color !== null && color.hasBg;
  if (colored && color) {
    const fill = packedCss(color.bgRgba);
    return {
      active,
      fill,
      ink: color.hasFg ? packedCss(color.fgRgba) : autoInkFor(fill),
      accent: "rgba(255,255,255,0.92)"
    };
  }
  if (active) {
    return {
      active,
      fill: "#f1f5f9",
      ink: "#111827",
      accent: "#2563eb"
    };
  }
  return {
    active,
    fill: "#eef1f5",
    ink: "#64748b",
    accent: "#2563eb"
  };
}

function autoInkFor(background: string): string {
  // Parse "rgb(r,g,b)" back out for the contrast rule.
  let at = 0;
  const numbers: number[] = [];
  while (at < background.length && numbers.length < 3) {
    const ch = background.charAt(at);
    if (ch >= "0" && ch <= "9") {
      let value = 0;
      while (at < background.length) {
        const digit = background.charAt(at);
        if (digit < "0" || digit > "9") {
          break;
        }
        value = value * 10 + (background.charCodeAt(at) - 48);
        at += 1;
      }
      numbers.push(value);
    } else {
      at += 1;
    }
  }
  if (numbers.length < 3) {
    return "#111827";
  }
  return tabLuma(
    ((numbers[0] << 24) | (numbers[1] << 16) | (numbers[2] << 8) | 255) >>> 0
  ) < 140
    ? "rgb(248,250,252)"
    : "rgb(17,24,39)";
}

function SheetTabs(props: ViewProps, height: number): Element {
  const ed = props.ed;
  const shown = shownSheets(ed);
  const count = shown.length;
  const top = height - TabsHeight;
  if (count === 0) {
    return <div className="wb-tabs" style={"top:" + String(top) + "px"} />;
  }
  const maxScroll = count - MaxShownTabs;
  if (ed.tabScroll > maxScroll) {
    ed.tabScroll = maxScroll;
  }
  if (ed.tabScroll < 0) {
    ed.tabScroll = 0;
  }
  const scrolling = maxScroll > 0;
  const visible = Math.min(count - ed.tabScroll, MaxShownTabs);
  const tabs: Element[] = [];
  for (let index = 0; index < visible; index += 1) {
    const sheet = shown[ed.tabScroll + index];
    const style = tabStyle(ed, sheet);
    tabs.push(
      <div
        key={"tab" + String(sheet)}
        className={"wb-tab" + (style.active ? " wb-tab-selected" : "")}
        style={"background:" + style.fill + ";color:" + style.ink}
        onClick={() => {
          if (sheet !== ed.sheetIndex) {
            selectSheet(ed, sheet);
          }
        }}
      >
        {ed.workbook ? ed.workbook.sheetName(sheet) : ""}
      </div>
    );
  }
  return (
    <div className="wb-tabs" style={"top:" + String(top) + "px"}>
      {scrolling ? (
        <div
          className="wb-tab-nav"
          onClick={() => {
            if (ed.tabScroll > 0) {
              ed.tabScroll -= 1;
              invalidate(ed);
            }
          }}
        >
          {"<"}
        </div>
      ) : null}
      {tabs}
      {scrolling ? (
        <div
          className="wb-tab-nav"
          onClick={() => {
            if (ed.tabScroll < maxScroll) {
              ed.tabScroll += 1;
              invalidate(ed);
            }
          }}
        >
          {">"}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- keys

function rootKeyDown(
  props: ViewProps,
  event: { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }
): boolean {
  const ed = props.ed;
  if (event.key === "F10" && !ed.editFocused) {
    openMenu.value = openMenu.value < 0 ? 0 : -1;
    return true;
  }
  if (event.key === "Escape") {
    if (openMenu.value >= 0 || gridMenu.value.open || formatMenu.value.kind !== 0) {
      closeMenus();
      invalidate(ed);
      return true;
    }
    return false;
  }
  if (ed.editFocused || openMenu.value >= 0) {
    return false;
  }
  if (event.ctrlKey && event.key === "o") {
    props.pickDocument(false);
    return true;
  }
  if (event.ctrlKey && event.key === "s") {
    if (event.shiftKey) {
      props.pickDocument(true);
    } else {
      save(ed, true);
    }
    return true;
  }
  if (event.ctrlKey && event.key === "Home") {
    goToFirstCell(ed);
    ensureVisible(ed);
    invalidate(ed);
    return true;
  }
  const gridKeys =
    event.key === "ArrowUp" ||
    event.key === "ArrowDown" ||
    event.key === "ArrowLeft" ||
    event.key === "ArrowRight" ||
    event.key === "Tab" ||
    event.key === "Enter" ||
    event.key === "Delete" ||
    event.key === "Backspace";
  const controlPick =
    event.ctrlKey &&
    (event.key === "a" || event.key === "c" || event.key === "x" || event.key === "v");
  if (gridKeys || controlPick) {
    handleGridKeys(ed, event.key, event.ctrlKey, "");
    return true;
  }
  if (event.key.length === 1 && !event.ctrlKey && !event.altKey) {
    handleGridKeys(ed, "", false, event.key);
    if (ed.editFocused) {
      focusFormula(ed);
    }
    return true;
  }
  return false;
}

// ------------------------------------------------------------- popovers

function formatItems(kind: number): MenuItem[] {
  const text = [
    "Text: black",
    "Text: red",
    "Text: green",
    "Text: blue",
    "Text: white",
    "Text: purple"
  ];
  const fills = [
    "Clear cell fill",
    "Fill: yellow",
    "Fill: green",
    "Fill: blue",
    "Fill: purple",
    "Fill: red"
  ];
  const base = kind === 1 ? 530 : 540;
  const labels = kind === 1 ? text : fills;
  const items: MenuItem[] = [];
  for (let index = 0; index < 6; index += 1) {
    items.push({ id: base + index, label: labels[index] });
  }
  return items;
}

function gridItems(): MenuItem[] {
  const pasteDisabled = !hasText();
  if (gridMenu.value.row) {
    return [
      { id: 6, label: "Insert above" },
      { id: 10, label: "Insert below" },
      { id: 7, label: "Delete row" },
      { id: 11, label: "Hide rows" }
    ];
  }
  if (gridMenu.value.column) {
    return [
      { id: 8, label: "Insert column before" },
      { id: 12, label: "Insert column after" },
      { id: 9, label: "Delete column" },
      { id: 0, label: "", separator: true },
      { id: 1, label: "Cut" },
      { id: 2, label: "Copy" },
      { id: 3, label: "Paste", disabled: pasteDisabled },
      { id: 4, label: "Clear contents" }
    ];
  }
  return [
    { id: 1, label: "Cut" },
    { id: 2, label: "Copy" },
    { id: 3, label: "Paste", disabled: pasteDisabled },
    { id: 4, label: "Clear" },
    { id: 0, label: "", separator: true },
    { id: 6, label: "Insert above" },
    { id: 10, label: "Insert below" },
    { id: 7, label: "Delete row" },
    { id: 8, label: "Insert column" },
    { id: 9, label: "Delete column" }
  ];
}

function MenuList(props: ViewProps, items: MenuItem[], close: () => void): Element {
  return (
    <div className="wb-menu-list">
      {items.map((item: MenuItem): Element =>
        item.separator ? (
          <div className="wb-menu-sep" />
        ) : (
          <div
            className={"wb-menu-item" + (item.disabled ? " wb-menu-disabled" : "")}
            onClick={() => {
              if (item.disabled || item.id === 0) {
                return;
              }
              close();
              props.command(item.id);
            }}
          >
            <span>{item.label}</span>
            <span className="wb-menu-accel">{item.accelerator ?? ""}</span>
          </div>
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------- root

export function EditorView(props: ViewProps): Element {
  const ed = props.ed;
  const size = viewport();
  const table: Rect = {
    x: 0,
    y: MenuBarHeight + AboveGrid,
    width: size.width,
    height: Math.max(120, size.height - MenuBarHeight - AboveGrid - TabsHeight)
  };
  prepareGrid(ed, table);
  const isHere = here(ed);
  const cells = Grid(props, table, isHere, true);
  const parts: Element[] = [];
  for (let index = 0; index < cells.length; index += 1) {
    parts.push(cells[index]);
  }
  if (isHere && !ed.editFocused && ed.selectionAxis === 0) {
    const outline = selectionOutline(ed, table, true);
    const lines = cellOutline("sel", outline, "#2563eb", 2);
    for (let index = 0; index < lines.length; index += 1) {
      parts.push(lines[index]);
    }
    const handle = fillHandleBounds(ed, table);
    if (handle.width > 0) {
      parts.push(
        <div
          key="fillhandle"
          className="wb-outline"
          style={
            "left:" +
            String(handle.x + 2) +
            "px;top:" +
            String(handle.y + 2) +
            "px;width:7px;height:7px;background:#2563eb;border-color:#2563eb"
          }
        />
      );
    }
    const fill = fillOutline(ed, table);
    if (fill.width > 0 && fill.height > 0) {
      parts.push(
        <div
          key="filloutline"
          className="wb-outline"
          style={
            "left:" +
            String(fill.x) +
            "px;top:" +
            String(fill.y) +
            "px;width:" +
            String(fill.width) +
            "px;height:" +
            String(fill.height) +
            "px;border-color:rgba(37,99,235,0.55)"
          }
        />
      );
    }
  }
  if (isHere && formulaEditing(ed)) {
    for (let index = 0; index < 32; index += 1) {
      const ref = readReferenceOutline(ed, table, index);
      if (!ref) {
        break;
      }
      const lines = cellOutline("ref" + String(index), ref.bounds, ref.color, 1);
      for (let line = 0; line < lines.length; line += 1) {
        parts.push(lines[line]);
      }
    }
  }
  const charts = Charts(props, table);
  for (let index = 0; index < charts.length; index += 1) {
    parts.push(charts[index]);
  }
  const mirror = InlineMirror(props, table);
  if (mirror) {
    parts.push(mirror);
  }
  // A parent element holds at most 128 children; layer the table contents in
  // zero-size absolute chunks so the virtual grid can exceed that.
  const children: Element[] = [];
  for (let start = 0; start < parts.length; start += 96) {
    const chunk: Element[] = [];
    for (let index = start; index < start + 96 && index < parts.length; index += 1) {
      chunk.push(parts[index]);
    }
    children.push(
      <div key={"chunk" + String(start)} className="wb-chunk">
        {chunk}
      </div>
    );
  }
  const status = ed.status;
  return (
    <div
      className="wb-grid"
      style={"width:" + String(size.width) + "px;height:" + String(size.height) + "px"}
      onKeyDown={(event: {
        key: string;
        ctrlKey: boolean;
        shiftKey: boolean;
        altKey: boolean;
      }) => rootKeyDown(props, event)}
      onFrame={(_time: number) => {
        ed.shiftHeld = false;
        const statusBefore = ed.status;
        tickFrame(ed);
        return props.frame() || ed.status !== statusBefore;
      }}
    >
      {Menubar(props)}
      {Toolbar(props)}
      {FormulaBar(props)}
      <div
        className="wb-grid-table"
        style={
          "left:0px;top:" +
          String(table.y) +
          "px;width:" +
          String(table.width) +
          "px;height:" +
          String(table.height) +
          "px"
        }
        onPointerDown={(event: {
          clientX: number;
          clientY: number;
          button: number;
          shiftKey: boolean;
        }) => {
          if (event.button !== 0 && event.button !== 2) {
            return;
          }
          gridPointerDown(props, table, event.clientX, event.clientY, event.shiftKey);
        }}
        onPointerMove={(event: { clientX: number; clientY: number }) => {
          gridPointerMove(props, table, event.clientX, event.clientY);
        }}
        onPointerUp={() => {
          gridPointerUp(props);
        }}
        onPointerLeave={() => {
          gridPointerUp(props);
        }}
        onWheel={(event: {
          clientX: number;
          clientY: number;
          deltaX: number;
          deltaY: number;
          shiftKey: boolean;
        }) => {
          gridWheel(
            props,
            table,
            event.clientX,
            event.clientY,
            event.deltaX,
            event.deltaY,
            event.shiftKey
          );
          return true;
        }}
        onContextMenu={(event: { clientX: number; clientY: number }) => {
          return gridContextMenu(props, table, event.clientX, event.clientY);
        }}
      >
        {children}
      </div>
      {SheetTabs(props, size.height)}
      <Popover
        id="wb-format-menu"
        open={() => formatMenu.value.kind !== 0}
        position={() => ({ x: formatMenu.value.x, y: formatMenu.value.y })}
        width={180}
        onClose={() => {
          formatMenu.value = { kind: 0, x: 0, y: 0 };
        }}
      >
        {MenuList(props, formatItems(formatMenu.value.kind), () => {
          formatMenu.value = { kind: 0, x: 0, y: 0 };
        })}
      </Popover>
      <Popover
        id="wb-grid-menu"
        open={() => gridMenu.value.open}
        position={() => ({ x: gridMenu.value.x, y: gridMenu.value.y })}
        width={200}
        onClose={() => {
          gridMenu.value = { open: false, row: false, column: false, x: 0, y: 0 };
        }}
      >
        {MenuList(props, gridItems(), () => {
          gridMenu.value = { open: false, row: false, column: false, x: 0, y: 0 };
        })}
      </Popover>
      {status !== "" ? (
        <div
          className="wb-status"
          style={"left:180px;top:" + String(size.height - 24) + "px"}
        >
          {status}
        </div>
      ) : null}
    </div>
  );
}
