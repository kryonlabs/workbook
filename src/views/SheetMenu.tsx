import { focus, signal, viewport } from "ziran";
import type { Element, KeyEvent } from "ziran";
import { Popover } from "ziran/ui/popover";
import { cssColor } from "../colors";
import { focusGrid } from "../input/pointer";
import {
  addSheet,
  colorSheet,
  duplicateSheet,
  hiddenSheetCount,
  listedSheets,
  moveSheet,
  removeTab,
  renameSheet,
  replacementSheet,
  sheetNameError,
  unhideSheet
} from "../sheets";
import type { WorkbookState } from "../state";
import { closeSheetMenu, menuPosition, sheetMenu, themeClass } from "./menu-state";
import type { SheetMenu, SheetPanel } from "./menu-state";
import { item, separator } from "./menus";
import type { MenuItem } from "./menus";
import { MenuList } from "./MenuList";

const draft = signal("");
const colors = [
  0xda4747ff, 0xf48e36ff, 0xf5cc47ff, 0x80c765ff, 0x078768ff, 0x32b6c7ff, 0x3476d4ff,
  0x5046abff, 0xa052c8ff, 0xe577aaff, 0x8797aaff, 0x374151ff
];
const labels = [
  "Red",
  "Orange",
  "Yellow",
  "Green",
  "Teal",
  "Cyan",
  "Blue",
  "Indigo",
  "Purple",
  "Pink",
  "Gray",
  "Slate"
];

function done(): void {
  closeSheetMenu();
  focusGrid();
}

function panel(menu: SheetMenu, kind: SheetPanel, offset = 0): void {
  sheetMenu.value = { panel: kind, sheet: menu.sheet, x: menu.x, y: menu.y, offset };
}

function commands(wb: WorkbookState, menu: SheetMenu): MenuItem[] {
  const book = wb.book;
  if (!book) {
    return [];
  }
  const sheet = menu.sheet;
  const listed = listedSheets(wb);
  const tab = listed.indexOf(sheet);
  const last = replacementSheet(wb, sheet) < 0;
  const visible = book.sheetVisible(sheet);
  return [
    item("Insert sheet before", () => addSheet(wb, sheet)),
    item("Insert sheet after", () => addSheet(wb, sheet + 1)),
    item("Rename…", () => {
      draft.value = book.sheetName(sheet);
      panel(menu, "rename");
      focus("wb-sheet-name", draft.value.length);
    }),
    item("Duplicate", () => duplicateSheet(wb, sheet)),
    separator(),
    item("Move left", () => moveSheet(wb, sheet, listed[tab - 1]), "", tab <= 0),
    item(
      "Move right",
      () => moveSheet(wb, sheet, listed[tab + 1]),
      "",
      tab + 1 >= listed.length
    ),
    item("Tab color…", () => panel(menu, "color")),
    separator(),
    visible
      ? item("Hide sheet", () => removeTab(wb, sheet, false), "", last)
      : item("Unhide this sheet", () => unhideSheet(wb, sheet)),
    item("Unhide…", () => panel(menu, "unhide"), "", !hiddenSheetCount(wb)),
    separator(),
    item("Delete sheet…", () => panel(menu, "delete"), "", last)
  ];
}

function hiddenItems(wb: WorkbookState, menu: SheetMenu): MenuItem[] {
  const items: MenuItem[] = [];
  const book = wb.book;
  if (book) {
    const limit = Math.max(1, Math.min(10, Math.floor((viewport().height - 108) / 28)));
    const hidden: number[] = [];
    for (let i = 0; i < book.sheetCount(); i += 1) {
      if (!book.sheetVisible(i)) {
        hidden.push(i);
      }
    }
    const start = menu.offset;
    if (start > 0) {
      items.push(
        item("Previous…", () => panel(menu, "unhide", Math.max(0, start - limit)))
      );
    }
    for (let i = start; i < Math.min(hidden.length, start + limit); i += 1) {
      const index = hidden[i];
      items.push(item(book.sheetName(index), () => unhideSheet(wb, index)));
    }
    if (start + limit < hidden.length) {
      items.push(item("More…", () => panel(menu, "unhide", start + limit)));
    }
  }
  return items;
}

function colorPicker(wb: WorkbookState, sheet: number): Element {
  const choose = (rgba: number): void => {
    done();
    colorSheet(wb, sheet, rgba);
  };
  const rows: Element[] = [];
  for (let i = 0; i < colors.length; i += 6) {
    const buttons: Element[] = [];
    for (let j = i; j < i + 6; j += 1) {
      const rgba = colors[j];
      buttons.push(
        <button
          className="wb-tab-swatch"
          title={labels[j]}
          aria-label={labels[j]}
          style={`background:${cssColor(rgba)}`}
          onClick={() => choose(rgba)}
        />
      );
    }
    rows.push(<div className="wb-tab-actions">{buttons}</div>);
  }
  return (
    <div className={"wb-menu-list" + themeClass()}>
      <div className="wb-tab-heading">Tab color</div>
      {rows}
      <div className="wb-menu-item" onClick={() => choose(0)}>
        <div className="wb-menu-label">No color</div>
      </div>
    </div>
  );
}

function promptSheet(wb: WorkbookState, menu: SheetMenu): Element {
  const sheet = menu.sheet;
  const rename = menu.panel === "rename";
  const name = wb.book ? wb.book.sheetName(sheet) : "";
  const error = rename ? sheetNameError(wb, sheet, draft.value) : "";
  const accept = (): void => {
    if (error) {
      return;
    }
    done();
    if (rename) {
      renameSheet(wb, sheet, draft.value);
    } else {
      removeTab(wb, sheet, true);
    }
  };
  return (
    <div className={"wb-menu-list" + themeClass()}>
      <div className="wb-tab-heading">{rename ? "Rename sheet" : "Delete sheet?"}</div>
      {rename ? (
        <input
          id="wb-sheet-name"
          className="wb-sheet-name"
          type="text"
          aria-label="Sheet name"
          value={draft.value}
          spellcheck={false}
          onInput={(value: string) => {
            draft.value = value;
          }}
          onKeyDown={(event: KeyEvent) => {
            if (event.key === "Enter") {
              accept();
            } else if (event.key === "Escape") {
              done();
            } else {
              return false;
            }
            return true;
          }}
        />
      ) : (
        <div className="wb-tab-message">{name}</div>
      )}
      {rename && !error ? null : (
        <div className="wb-tab-message">
          {rename ? error : "This will remove all its data."}
        </div>
      )}
      <div className="wb-tab-actions">
        <button className="wb-tab-option" onClick={done}>
          Cancel
        </button>
        <button
          className={
            rename ? "wb-tab-option wb-tab-accept" : "wb-tab-option wb-tab-delete"
          }
          disabled={!!error}
          onClick={accept}
        >
          {rename ? "Rename" : "Delete"}
        </button>
      </div>
    </div>
  );
}

export function sheetPopup(wb: WorkbookState): Element {
  const menu = sheetMenu.value;
  const width = menu?.panel === "menu" ? 208 : 280;
  let content: Element | null = null;
  let height = 155;
  if (menu) {
    if (menu.panel === "menu" || menu.panel === "unhide") {
      const items = menu.panel === "menu" ? commands(wb, menu) : hiddenItems(wb, menu);
      height = 10;
      for (let i = 0; i < items.length; i += 1) {
        height += items[i].separator ? 9 : 28;
      }
      content = <MenuList items={items} close={done} />;
    } else if (menu.panel === "color") {
      content = colorPicker(wb, menu.sheet);
    } else {
      content = promptSheet(wb, menu);
    }
  }
  return (
    <Popover
      id="wb-sheet-menu"
      width={width}
      open={() => sheetMenu.value !== null}
      position={() =>
        menuPosition(menu ? menu.x : 0, menu ? menu.y - height : 0, width, height)
      }
      onClose={closeSheetMenu}
    >
      {content}
    </Popover>
  );
}
