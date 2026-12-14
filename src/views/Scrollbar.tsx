import type { Element, KeyEvent, PointerEvent, WheelEvent } from "ziran";
import { GridId } from "../input/pointer";
import { contentColumns, contentRows, visibleColumns, visibleRows } from "../layout";
import { MaxColumns, MaxRows } from "../metrics";
import { clamp, invalidate } from "../state";
import type { WorkbookState } from "../state";
import { scrollBy, wheelSteps } from "../viewport";

const MinThumb = 28;

// The sheet is virtual. Size the track for the used cells and at least one
// page of empty space ahead, rather than millions of unused rows. Freeze the
// scale while dragging so the thumb stays under the pointer.
export function Scrollbar(props: { wb: WorkbookState; vertical: boolean }): Element {
  const wb = props.wb;
  const vertical = props.vertical;
  const view = wb.view;
  const layout = view.layout;
  const bounds = layout.bounds;
  const length = vertical ? bounds.height : bounds.width;
  const page = vertical ? visibleRows(layout) : visibleColumns(layout);
  const first = vertical ? view.scrollRow : view.scrollColumn;
  const used = vertical ? contentRows(wb) : contentColumns(wb);
  const drag = view.scrollDrag;
  const dragging = drag && drag.vertical === vertical ? drag : null;
  const limit = dragging
    ? dragging.limit
    : Math.min(
        (vertical ? MaxRows : MaxColumns) - 1,
        Math.max(vertical ? 100 : 26, used - 1, first + page)
      );
  const size = Math.min(
    length,
    Math.max(MinThumb, Math.round((length * page) / (limit + page)))
  );
  const travel = length - size;
  const offset = Math.round((first * travel) / limit);
  const coordinate = (event: PointerEvent): number =>
    vertical ? event.clientY - bounds.y : event.clientX - bounds.x;
  const move = (by: number): void => {
    scrollBy(wb, vertical ? by : 0, vertical ? 0 : by);
    invalidate(wb);
  };
  const start = (event: PointerEvent): void => {
    const at = coordinate(event);
    if (at < offset || at >= offset + size) {
      move(at < offset ? -page : page);
    } else if (travel > 0) {
      view.scrollDrag = { vertical, origin: at, first, limit };
      invalidate(wb);
    }
  };
  const slide = (event: PointerEvent): boolean => {
    const active = view.scrollDrag;
    if (!active || active.vertical !== vertical || travel <= 0) {
      return false;
    }
    const delta = coordinate(event) - active.origin;
    const next = clamp(
      active.first + Math.round((delta * active.limit) / travel),
      0,
      active.limit
    );
    const current = vertical ? view.scrollRow : view.scrollColumn;
    if (next === current) {
      return false;
    }
    move(next - current);
    return true;
  };
  const finish = (): void => {
    if (view.scrollDrag) {
      view.scrollDrag = null;
      invalidate(wb);
    }
  };
  const keyDown = (event: KeyEvent): boolean => {
    if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) {
      move(1);
    } else if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) {
      move(-1);
    } else if (event.key === "PageDown" || event.key === "PageUp") {
      move(event.key === "PageDown" ? page : -page);
    } else if (event.key === "Home" || event.key === "End") {
      move(event.key === "Home" ? -first : limit - first);
    } else {
      return false;
    }
    return true;
  };
  const axis = vertical ? "vertical" : "horizontal";
  return (
    <div
      id={"wb-scroll-" + axis}
      className={"wb-scrollbar wb-scroll-" + axis}
      role="scrollbar"
      tabIndex={0}
      aria-label={vertical ? "Scroll rows" : "Scroll columns"}
      aria-orientation={axis}
      aria-controls={GridId}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={first}
      style={vertical ? `height:${length}px` : `width:${length}px`}
      onPointerDown={start}
      onPointerMove={slide}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={keyDown}
      onWheel={(event: WheelEvent) => {
        move(wheelSteps(vertical || event.deltaX === 0 ? event.deltaY : event.deltaX));
        return true;
      }}
    >
      <div
        className={"wb-thumb" + (dragging ? " wb-thumb-dragging" : "")}
        style={
          vertical
            ? `height:${size}px;margin-top:${offset}px`
            : `width:${size}px;margin-left:${offset}px`
        }
      />
    </div>
  );
}
