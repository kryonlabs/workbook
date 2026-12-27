import type { Element } from "ziran";
import { Popover } from "ziran/ui/popover";
import type { WorkbookState } from "../state";
import { closeMenus, hoverMenu, openMenu, toggleMenu } from "./menu-state";
import { MenuList } from "./MenuList";
import { menuBar } from "./menus";
import type { Host } from "./menus";

export function MenuBar(props: { wb: WorkbookState; host: Host }): Element {
  const menus = menuBar(props.wb, props.host);
  const active = openMenu.value;
  const buttons: Element[] = [];
  for (let index = 0; index < menus.length; index += 1) {
    const menu = menus[index];
    buttons.push(
      <div
        key={menu.label}
        id={"wb-menu-button-" + String(index)}
        className={"wb-menu-button" + (active === index ? " wb-menu-open" : "")}
        aria-expanded={active === index}
        onClick={() => toggleMenu(index)}
        onPointerEnter={() => hoverMenu(index)}
      >
        {menu.label}
      </div>
    );
  }
  return <div className="wb-menubar">{buttons}</div>;
}

// Place the popup after the grid so the grid cannot cover its click targets.
export function activeMenu(wb: WorkbookState, host: Host): Element | null {
  const active = openMenu.value;
  if (active < 0) return null;
  const menus = menuBar(wb, host);
  return (
    <Popover
      id="wb-menu"
      anchor={"wb-menu-button-" + String(active)}
      open={() => openMenu.value >= 0}
      width={240}
      onClose={closeMenus}
    >
      <MenuList items={menus[active].items} close={closeMenus} />
    </Popover>
  );
}
