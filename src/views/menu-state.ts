// Which menu is open: one of the menu bar's menus, a right-click menu on the
// grid or the toolbar's color menu.

import { signal } from "ziran";
import type { Signal } from "ziran";

export type ContextKind = "none" | "rows" | "columns" | "cells";
export type ColorKind = "none" | "text" | "fill";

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

function closedContextMenu(): ContextMenu {
  return { kind: "none", x: 0, y: 0 };
}

function closedColorMenu(): ColorMenu {
  return { kind: "none", x: 0, y: 0 };
}

export const openMenu: Signal<number> = signal(-1);
export const contextMenu: Signal<ContextMenu> = signal(closedContextMenu());
export const colorMenu: Signal<ColorMenu> = signal(closedColorMenu());

export function closeContextMenu(): void {
  contextMenu.value = closedContextMenu();
}

export function closeColorMenu(): void {
  colorMenu.value = closedColorMenu();
}

export function closeMenus(): void {
  openMenu.value = -1;
  closeContextMenu();
  closeColorMenu();
}

export function anyMenuOpen(): boolean {
  return (
    openMenu.value >= 0 ||
    contextMenu.value.kind !== "none" ||
    colorMenu.value.kind !== "none"
  );
}
