import type { Element } from "ziran";
import { listedSheets, showSheet, tabColors } from "../sheets";
import { invalidate } from "../state";
import type { WorkbookState } from "../state";

const MaxShownTabs = 16;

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
  const furthest = Math.max(0, listed.length - MaxShownTabs);
  wb.view.tabScroll = Math.max(0, Math.min(wb.view.tabScroll, furthest));
  const scrolls = furthest > 0;
  const tabs: Element[] = [];
  const shown = Math.min(listed.length - wb.view.tabScroll, MaxShownTabs);
  for (let index = 0; index < shown; index += 1) {
    const sheet = listed[wb.view.tabScroll + index];
    const colors = tabColors(wb, sheet);
    tabs.push(
      <div
        key={"tab" + String(sheet)}
        className={"wb-tab" + (sheet === wb.view.sheet ? " wb-tab-selected" : "")}
        style={`background:${colors.fill};color:${colors.ink}`}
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
      <div className="wb-status">{wb.status}</div>
    </div>
  );
}
