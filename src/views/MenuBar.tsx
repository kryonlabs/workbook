import type { Element } from "ziran";
import { Popover } from "ziran/ui/popover";
import { MenuBarHeight } from "../metrics";
import type { WorkbookState } from "../state";
import { menuPosition, openMenu } from "./menu-state";
import { MenuList } from "./MenuList";
import { menuBar } from "./menus";
import type { Host } from "./menus";

const MenuButtonWidth = 58;

export function MenuBar(props: { wb: WorkbookState; host: Host }): Element {
  const menus = menuBar(props.wb, props.host);
  const buttons: Element[] = [];
  const popovers: Element[] = [];
  for (let index = 0; index < menus.length; index += 1) {
    const menu = menus[index];
    const close = (): void => {
      if (openMenu.value === index) {
        openMenu.value = -1;
      }
    };
    buttons.push(
      <div
        key={menu.label}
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
        {menu.label}
      </div>
    );
    popovers.push(
      <Popover
        id={"wb-menu-" + String(index)}
        open={() => openMenu.value === index}
        position={() => menuPosition(2 + index * MenuButtonWidth, MenuBarHeight, 240)}
        width={240}
        onClose={close}
      >
        <MenuList items={menu.items} close={close} />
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
