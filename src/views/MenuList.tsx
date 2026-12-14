import { themeClass } from "./menu-state";
import type { Element } from "ziran";
import type { MenuItem } from "./menus";

export function MenuList(props: { items: MenuItem[]; close: () => void }): Element {
  return (
    <div className={"wb-menu-list" + themeClass()}>
      {props.items.map((entry: MenuItem): Element =>
        entry.separator ? (
          <div className="wb-menu-sep" />
        ) : (
          <div
            className={"wb-menu-item" + (entry.disabled ? " wb-menu-disabled" : "")}
            onClick={() => {
              if (!entry.disabled) {
                props.close();
                entry.run();
              }
            }}
          >
            <div className="wb-menu-label">{entry.label}</div>
            {entry.shortcut !== "" ? (
              <div className="wb-menu-accel">{entry.shortcut}</div>
            ) : null}
          </div>
        )
      )}
    </div>
  );
}
