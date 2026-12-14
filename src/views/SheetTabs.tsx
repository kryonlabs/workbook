import { viewport } from "ziran";
import type { Element, PointerEvent } from "ziran";
import { focusGrid } from "../input/pointer";
import { closeMenus, sheetMenu } from "./menu-state";
import { leaveEdit } from "../editing";
import { addSheet, canEditSheets, listedSheets, showSheet, tabColors } from "../sheets";
import { invalidate } from "../state";
import type { WorkbookState } from "../state";

const TabWidth = 89;
const AddButtonWidth = 32;
const NavWidth = 24;

function TabScroll(props: { label: string; onPress: () => void }): Element {
  return (
    <div className="wb-tab-nav" onClick={() => props.onPress()}>
      {props.label}
    </div>
  );
}

export function SheetTabs(props: { wb: WorkbookState }): Element {
  const wb = props.wb;
  const listed = listedSheets(wb);
  const available = viewport().width - AddButtonWidth;
  const needsNav = listed.length * TabWidth > available;
  const capacity = Math.max(
    1,
    Math.min(16, Math.floor((available - (needsNav ? 2 * NavWidth : 0)) / TabWidth))
  );
  const furthest = Math.max(0, listed.length - capacity);
  // Reveal the selected sheet on a switch or resize, but allow browsing
  // the strip without moving the selection.
  if (wb.view.tabSheet !== wb.view.sheet || wb.view.tabCapacity !== capacity) {
    const selected = listed.indexOf(wb.view.sheet);
    wb.view.tabScroll = Math.max(
      selected - capacity + 1,
      Math.min(selected, wb.view.tabScroll)
    );
    wb.view.tabSheet = wb.view.sheet;
    wb.view.tabCapacity = capacity;
  }
  wb.view.tabScroll = Math.max(0, Math.min(wb.view.tabScroll, furthest));
  const scrolls = furthest > 0;
  const tabs: Element[] = [];
  const shown = Math.min(listed.length - wb.view.tabScroll, capacity);
  for (let index = 0; index < shown; index += 1) {
    const sheet = listed[wb.view.tabScroll + index];
    const colors = tabColors(wb, sheet);
    tabs.push(
      <div
        key={"tab" + String(sheet)}
        className={"wb-tab" + (sheet === wb.view.sheet ? " wb-tab-selected" : "")}
        style={colors ? `background:${colors.fill};color:${colors.ink}` : ""}
        title={wb.book ? wb.book.sheetName(sheet) : ""}
        onContextMenu={(event: PointerEvent) => {
          closeMenus();
          leaveEdit(wb);
          if (sheet !== wb.view.sheet) {
            showSheet(wb, sheet);
          }
          focusGrid();
          if (canEditSheets(wb)) {
            sheetMenu.value = {
              panel: "menu",
              sheet,
              x: event.clientX,
              y: event.clientY,
              offset: 0
            };
          }
          return true;
        }}
        onClick={() => {
          if (sheet !== wb.view.sheet) {
            showSheet(wb, sheet);
          }
        }}
      >
        {wb.book ? wb.book.sheetName(sheet) : ""}
      </div>
    );
  }
  const scrollTabs = (by: number): void => {
    wb.view.tabScroll = Math.max(0, Math.min(wb.view.tabScroll + by, furthest));
    invalidate(wb);
  };
  return (
    <div className="wb-tabs">
      {scrolls ? <TabScroll label="<" onPress={() => scrollTabs(-1)} /> : null}
      {tabs}
      {scrolls ? <TabScroll label=">" onPress={() => scrollTabs(1)} /> : null}
      <button
        id="wb-add-sheet"
        className="wb-add-sheet"
        aria-label="Add sheet"
        title="Add sheet"
        disabled={!wb.book}
        onClick={() => {
          addSheet(wb);
          focusGrid();
        }}
      >
        +
      </button>
      <div className="wb-status">{wb.status}</div>
    </div>
  );
}
