// The Workbook window: menu bar, toolbar, formula bar, the grid with its
// overlays, sheet tabs and the status line.

import { themeClass } from "./menu-state";
import type { Element, KeyEvent, PointerEvent, WheelEvent } from "ziran";
import { viewport } from "ziran";
import { autosave } from "../document";
import { windowKeyDown } from "../input/keys";
import {
  focusGrid,
  GridId,
  openContextMenu,
  pointerDown,
  pointerMove,
  pointerUp,
  wheel
} from "../input/pointer";
import { layoutGrid } from "../layout";
import { GridTop, HeaderHeight, ScrollbarSize, TabsHeight } from "../metrics";
import type { WorkbookState } from "../state";
import { ObjectToolbar } from "../objects/toolbar";
import { SheetObjects } from "../objects/sheet";
import { FormulaBar } from "./FormulaBar";
import { gridRows } from "./grid-cells";
import { activeMenu, MenuBar } from "./MenuBar";
import type { Host } from "./menus";
import { gridOverlays } from "./overlays";
import { popupMenus } from "./Popups";
import { Scrollbar } from "./Scrollbar";
import { SheetTabs } from "./SheetTabs";
import { Toolbar } from "./Toolbar";

// One frame: autosave and the host's own work.
function frame(wb: WorkbookState, host: Host): boolean {
  const status = wb.status;
  autosave(wb);
  return host.frame() || wb.status !== status;
}

function Grid(props: { wb: WorkbookState; width: number; height: number }): Element {
  const wb = props.wb;
  const rows = gridRows(wb);
  return (
    <div
      id={GridId}
      tabIndex={0}
      className="wb-grid"
      style={`width:${props.width}px;height:${props.height}px`}
      onPointerDown={(event: PointerEvent) => {
        if (event.button === 0 || event.button === 2) {
          pointerDown(wb, event.clientX, event.clientY, event.shiftKey);
          if (!wb.edit.focused) {
            focusGrid();
          }
        }
      }}
      onPointerMove={(event: PointerEvent) =>
        pointerMove(wb, event.clientX, event.clientY)
      }
      onPointerUp={() => pointerUp(wb)}
      onPointerLeave={() => pointerUp(wb)}
      onWheel={(event: WheelEvent) => {
        wheel(
          wb,
          event.clientX,
          event.clientY,
          event.deltaX,
          event.deltaY,
          event.shiftKey
        );
        return true;
      }}
      onContextMenu={(event: PointerEvent) =>
        openContextMenu(wb, event.clientX, event.clientY)
      }
    >
      {rows.rows}
      <div className="wb-pins" style={`margin-top:${-rows.height}px`}>
        {gridOverlays(wb, rows.merged)}
        <SheetObjects wb={wb} />
      </div>
    </div>
  );
}

export function WorkbookView(props: { wb: WorkbookState; host: Host; dialog?: Element }): Element {
  const wb = props.wb;
  const host = props.host;
  const size = viewport();
  const gridWidth = Math.max(1, size.width - ScrollbarSize);
  const gridHeight = Math.max(
    HeaderHeight + 1,
    size.height - GridTop - TabsHeight - ScrollbarSize
  );
  wb.view.layout = layoutGrid(wb, {
    x: 0,
    y: GridTop,
    width: gridWidth,
    height: gridHeight
  });
  return (
    <div
      className={"wb-window" + (size.width < 600 ? " wb-touch" : "") + themeClass()}
      style={`width:${size.width}px;height:${size.height}px`}
      onKeyDown={(event: KeyEvent) => windowKeyDown(wb, host, event)}
      onFrame={() => frame(wb, host)}
    >
      <MenuBar wb={wb} host={host} />
      <div className="wb-rule" />
      <Toolbar wb={wb} host={host} />
      <ObjectToolbar wb={wb} />
      <div className="wb-rule" />
      <FormulaBar wb={wb} host={host} />
      <div className="wb-grid-row">
        <Grid wb={wb} width={gridWidth} height={gridHeight} />
        <Scrollbar wb={wb} vertical={true} />
      </div>
      <div className="wb-grid-row">
        <Scrollbar wb={wb} vertical={false} />
      </div>
      <div className="wb-rule" />
      <SheetTabs wb={wb} />
      {popupMenus(wb)}
      {activeMenu(wb, host)}
      {props.dialog}
    </div>
  );
}
