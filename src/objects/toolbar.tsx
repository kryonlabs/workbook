import type { Element, PointerEvent } from "ziran";
import { closeToolTip, toolTip } from "../views/menu-state";
import { ToolIcon } from "../views/ToolIcon";
import type { WorkbookState } from "../state";
import { choose, placement, supported, tools } from "./model";
import "./objects.css";

export function ObjectToolbar(props: { wb: WorkbookState }): Element {
  const wb = props.wb;
  const buttons: Element[] = [];
  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    buttons.push(
      <button
        key={tool.name}
        id={"wb-object-" + i}
        className={"wb-object-tool" + (placement.kind === i ? " wb-object-on" : "")}
        disabled={!supported(wb)}
        aria-label={tool.title}
        aria-pressed={placement.kind === i}
        onPointerMove={(event: PointerEvent) => {
          if (toolTip.value?.id === "wb-object-" + i) {
            return false;
          }
          toolTip.value = {
            id: "wb-object-" + i,
            title: tool.title,
            x: event.clientX,
            y: event.clientY + 20
          };
          return true;
        }}
        onPointerLeave={closeToolTip}
        onClick={() => {
          closeToolTip();
          choose(wb, i);
        }}
      >
        <ToolIcon id={"wb-object-" + i} />
      </button>
    );
  }
  return (
    <div className="wb-objects" id="wb-objects" role="toolbar" aria-label="Objects">
      {buttons}
    </div>
  );
}
