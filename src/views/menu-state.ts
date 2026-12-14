// Which menu is open: one of the menu bar's menus, a right-click menu on the
// grid, the toolbar's color menu or the toolbar's font and size menus, plus
// the toolbar tooltip and the name box draft.

import { signal, viewport } from "ziran";
import type { Signal } from "ziran";

export function menuPosition(
  x: number,
  y: number,
  width: number,
  height = 0
): { x: number; y: number } {
  const size = viewport();
  return {
    x: Math.max(0, Math.min(x, size.width - width - 4)),
    y: Math.max(0, Math.min(y, size.height - height - 4))
  };
}

export type ContextKind = "none" | "rows" | "columns" | "cells";
export type ColorKind = "none" | "text" | "fill";
export type ToolMenuKind = "none" | "font" | "size";

export type SheetPanel = "menu" | "rename" | "color" | "unhide" | "delete";

export interface SheetMenu {
  panel: SheetPanel;
  sheet: number;
  x: number;
  y: number;
  offset: number;
}

export const sheetMenu: Signal<SheetMenu | null> = signal(null);

export function closeSheetMenu(): void {
  sheetMenu.value = null;
}

export interface ContextMenu {
  kind: ContextKind;
  x: number;
  y: number;
}

export interface ColorMenu {
  kind: ColorKind;
  x: number;
  y: number;
}

export interface ToolMenu {
  kind: ToolMenuKind;
  x: number;
}

// The toolbar button a tooltip describes, with its top-left corner.
export interface ToolTip {
  id: string;
  title: string;
  x: number;
  y: number;
}

function closedContextMenu(): ContextMenu {
  return { kind: "none", x: 0, y: 0 };
}

function closedColorMenu(): ColorMenu {
  return { kind: "none", x: 0, y: 0 };
}

function closedToolMenu(): ToolMenu {
  return { kind: "none", x: 0 };
}

export const theme = signal("light");

export function themeClass(): string {
  return theme.value === "auto" ? "" : " wb-" + theme.value;
}

export const openMenu: Signal<number> = signal(-1);
export const contextMenu: Signal<ContextMenu> = signal(closedContextMenu());
export const colorMenu: Signal<ColorMenu> = signal(closedColorMenu());
export const toolMenu: Signal<ToolMenu> = signal(closedToolMenu());
export const toolTip: Signal<ToolTip | null> = signal(null);
export const nameDraft: Signal<string | null> = signal(null);

export const commandMenu = signal({ id: "", x: 0, y: 0 });

export function showCommands(id: string, x: number, y: number): void {
  closeMenus();
  commandMenu.value = { id, x, y };
}

export function closeCommands(): void {
  commandMenu.value = { id: "", x: 0, y: 0 };
}

export function closeContextMenu(): void {
  contextMenu.value = closedContextMenu();
}

export function closeColorMenu(): void {
  colorMenu.value = closedColorMenu();
}

export function closeToolMenu(): void {
  toolMenu.value = closedToolMenu();
}

export function openToolMenu(kind: "font" | "size", x: number): void {
  toolMenu.value = toolMenu.value.kind === kind ? closedToolMenu() : { kind, x };
}

export function closeToolTip(): void {
  toolTip.value = null;
}

// A click following a hover switch confirms that menu. A second click on
// the same heading toggles it closed.
let switchedByHover = false;

export function hoverMenu(index: number): boolean {
  if (openMenu.value < 0 || openMenu.value === index) {
    return false;
  }
  switchedByHover = true;
  openMenu.value = index;
  return true;
}

export function toggleMenu(index: number): void {
  const close = openMenu.value === index && !switchedByHover;
  closeMenus();
  if (!close) {
    openMenu.value = index;
  }
}

export function closeMenus(): void {
  switchedByHover = false;
  openMenu.value = -1;
  closeCommands();
  closeSheetMenu();
  closeContextMenu();
  closeColorMenu();
  closeToolMenu();
  closeToolTip();
  nameDraft.value = null;
}

export function anyMenuOpen(): boolean {
  return (
    openMenu.value >= 0 ||
    sheetMenu.value !== null ||
    commandMenu.value.id !== "" ||
    contextMenu.value.kind !== "none" ||
    colorMenu.value.kind !== "none" ||
    toolMenu.value.kind !== "none"
  );
}
