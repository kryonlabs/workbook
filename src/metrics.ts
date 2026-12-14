// Sizes in CSS pixels and the sheet limits shared by the grid and its input.

export const MaxRows = 16777216;
export const MaxColumns = 16384;

export const MenuBarHeight = 26;
export const ToolbarHeight = 32;
export const ToolMenusTop = MenuBarHeight + 2 * ToolbarHeight;
export const ObjectToolbarHeight = 32;
export const GridTop = MenuBarHeight + 2 * ToolbarHeight + ObjectToolbarHeight + 1 + 28;
export const ScrollbarSize = 16;
export const TabsHeight = 28;

export const HeaderHeight = 24;
export const RowHeaderWidth = 40;

export const DefaultRowHeight = 22;
export const HiddenRowHeight = 6;
export const MinRowHeight = 18;
export const MaxRowHeight = 200;

export const DefaultColumnWidth = 96;
export const MinColumnWidth = 28;
export const MaxColumnWidth = 560;

export const DefaultFontSize = 14;

// The UI tree has a fixed element budget, so very narrow rows and columns
// show fewer cells instead of overflowing it.
export const MaxVisibleRows = 512;
export const MaxVisibleColumns = 120;
export const MaxVisibleCells = 600;

// Points to pixels at 96 dots per inch.
export const PixelsPerPoint = 96 / 72;
