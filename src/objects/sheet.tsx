import type { Element } from "ziran";
import { rangeBounds } from "../layout";
import type { WorkbookState } from "../state";
import { drawings, placement } from "./model";
import type { Drawing } from "./model";
import { currentObject } from "./pointer";

function content(
  wb: WorkbookState,
  item: Drawing,
  width: number,
  height: number
): Element {
  const kind = item.kind;
  const value = item.value;
  if (kind === 3 || kind === 4) {
    const angle = (Math.atan2(height, width) * 180) / Math.PI;
    const length = Math.sqrt(width * width + height * height);
    return (
      <div
        className="wb-drawn-line"
        style={`width:${length}px;transform:rotate(${angle}deg)`}
      >
        {kind === 4 ? "▶" : ""}
      </div>
    );
  }
  if (kind === 8 || kind === 10) {
    return (
      <div className="wb-object-track">
        <div
          className="wb-object-thumb"
          style={`margin-left:${Math.round(((width - 20) * value) / 100)}px`}
        />
      </div>
    );
  }
  if (kind === 9) {
    return <div className="wb-object-spin">{value + "   ▲ ▼"}</div>;
  }
  if (kind === 11 || kind === 12) {
    const options: Element[] = [];
    const first = kind === 12 ? item.row + value : item.row;
    const last =
      kind === 12 ? first : Math.min(item.endRow, first + Math.ceil(height / 18));
    for (let r = first; r <= last; r++) {
      const text = wb.book ? wb.book.cellDisplay(wb.view.sheet, r, item.column) : "";
      options.push(
        <div
          key={"row" + r}
          className={
            kind === 11 && r === item.row + value
              ? "wb-option wb-option-on"
              : "wb-option"
          }
        >
          {text + (kind === 12 ? "  ▾" : "")}
        </div>
      );
    }
    return <div className="wb-options">{options}</div>;
  }
  const mark =
    kind === 5 ? (value ? "☑ " : "☐ ") : kind === 6 ? (value ? "◉ " : "○ ") : "";
  return <div>{mark + item.label}</div>;
}

export function SheetObjects(props: { wb: WorkbookState }): Element {
  const wb = props.wb;
  const layout = wb.view.layout;
  const items = drawings(wb);
  const pins: Element[] = [];
  const preview = placement.kind >= 0 && placement.row >= 0;
  for (let index = 0; index < items.length + (preview ? 1 : 0); index++) {
    const item =
      index === items.length ? { ...placement, label: "", value: 0 } : items[index];
    const area = rangeBounds(
      layout,
      Math.min(item.row, item.endRow),
      Math.min(item.column, item.endColumn),
      Math.max(item.row, item.endRow),
      Math.max(item.column, item.endColumn)
    );
    if (area.width <= 6 || area.height <= 6) {
      continue;
    }
    const width = area.width - 6,
      height = area.height - 6;
    const style = `margin-left:${area.x - layout.bounds.x + 3}px;margin-top:${area.y - layout.bounds.y + 3}px;width:${width}px;height:${height}px`;
    const selected = index === currentObject(wb) || index === items.length;
    const state = selected ? " wb-drawing-selected" : "";
    const pressed = item.kind === 7 && item.value ? " wb-object-on" : "";
    pins.push(
      <div key={"object" + index} className="wb-pin">
        <div
          className={"wb-drawing wb-drawing-" + item.kind + state + pressed}
          style={style}
        >
          {content(wb, item, width, height)}
        </div>
      </div>
    );
  }
  return <div className="wb-sheet-objects">{pins}</div>;
}
