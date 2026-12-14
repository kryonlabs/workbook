// The right-click menu, the toolbar's color menu and the toolbar's font and
// size menus.

import type { Element } from "ziran";
import { Popover } from "ziran/ui/popover";
import { ToolMenusTop } from "../metrics";
import type { WorkbookState } from "../state";
import {
  closeColorMenu,
  closeContextMenu,
  closeToolMenu,
  colorMenu,
  contextMenu,
  menuPosition,
  toolMenu
} from "./menu-state";
import { sheetPopup } from "./SheetMenu";
import { MenuList } from "./MenuList";
import { colorItems, contextItems, toolMenuItems } from "./menus";
import type { MenuItem } from "./menus";

// The right-click menu reads the clipboard, so it is built only while open.
function contextMenuItems(wb: WorkbookState): MenuItem[] {
  const items: MenuItem[] = [];
  if (contextMenu.value.kind === "none") {
    return items;
  }
  return contextItems(wb, contextMenu.value.kind);
}

export function popupMenus(wb: WorkbookState): Element[] {
  return [
    sheetPopup(wb),
    <Popover
      id="wb-color-menu"
      open={() => colorMenu.value.kind !== "none"}
      position={() => menuPosition(colorMenu.value.x, colorMenu.value.y, 180)}
      width={180}
      onClose={closeColorMenu}
    >
      <MenuList items={colorItems(wb, colorMenu.value.kind)} close={closeColorMenu} />
    </Popover>,
    <Popover
      id="wb-grid-menu"
      open={() => contextMenu.value.kind !== "none"}
      position={() => menuPosition(contextMenu.value.x, contextMenu.value.y, 200, 300)}
      width={200}
      onClose={closeContextMenu}
    >
      <MenuList items={contextMenuItems(wb)} close={closeContextMenu} />
    </Popover>,
    <Popover
      id="wb-tool-menu"
      open={() => toolMenu.value.kind !== "none"}
      position={() => menuPosition(toolMenu.value.x, ToolMenusTop, 180)}
      width={180}
      onClose={closeToolMenu}
    >
      <MenuList items={toolMenuItems(wb, toolMenu.value.kind)} close={closeToolMenu} />
    </Popover>
  ];
}
