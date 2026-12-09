import type { Element } from "ziran";
import { createFormulaChart } from "../charts";
import { saveDocument } from "../document";
import { MenuBarHeight, ToolbarHeight } from "../metrics";
import type { WorkbookState } from "../state";
import { editLines } from "../structure";
import { colorMenu } from "./menu-state";
import type { ColorKind } from "./menu-state";
import { boldSelection, italicSelection } from "./menus";

interface Tool {
  label: string;
  title: string;
  width: number;
  run: () => void;
}

const ToolbarPadding = 4;
const ToolGap = 2;

function openColorMenu(kind: ColorKind, x: number): void {
  colorMenu.value = { kind, x, y: MenuBarHeight + ToolbarHeight + 2 };
}

export function Toolbar(props: { wb: WorkbookState }): Element {
  const wb = props.wb;
  const tools: Tool[] = [
    {
      label: "Save",
      title: "Save (Ctrl+S)",
      width: 44,
      run: () => saveDocument(wb, true)
    },
    {
      label: "+Row",
      title: "Insert row above",
      width: 44,
      run: () => editLines(wb, "rows", "before")
    },
    {
      label: "-Row",
      title: "Delete row",
      width: 44,
      run: () => editLines(wb, "rows", "delete")
    },
    {
      label: "+Col",
      title: "Insert column before",
      width: 42,
      run: () => editLines(wb, "columns", "before")
    },
    {
      label: "-Col",
      title: "Delete column",
      width: 42,
      run: () => editLines(wb, "columns", "delete")
    },
    {
      label: "Chart",
      title: "Create formula chart from selection",
      width: 56,
      run: () => createFormulaChart(wb)
    },
    { label: "B", title: "Bold", width: 28, run: () => boldSelection(wb) },
    { label: "I", title: "Italic", width: 28, run: () => italicSelection(wb) }
  ];
  const colors: { label: string; title: string; width: number; kind: ColorKind }[] = [
    { label: "A", title: "Text color", width: 28, kind: "text" },
    { label: "Fill", title: "Cell fill", width: 36, kind: "fill" }
  ];
  const buttons: Element[] = [];
  let x = ToolbarPadding;
  for (let index = 0; index < tools.length; index += 1) {
    const tool = tools[index];
    const accent = index === 0 && wb.saving.dirty ? " wb-tool-accent" : "";
    buttons.push(
      <div
        key={tool.label}
        className={"wb-tool" + accent}
        title={tool.title}
        style={`width:${tool.width - 2}px`}
        onClick={() => tool.run()}
      >
        {tool.label}
      </div>
    );
    x += tool.width + ToolGap;
  }
  for (let index = 0; index < colors.length; index += 1) {
    const color = colors[index];
    const left = x;
    buttons.push(
      <div
        key={color.label}
        className="wb-tool"
        title={color.title}
        style={`width:${color.width - 2}px`}
        onClick={() => openColorMenu(color.kind, left)}
      >
        {color.label}
      </div>
    );
    x += color.width + ToolGap;
  }
  return <div className="wb-toolbar">{buttons}</div>;
}
