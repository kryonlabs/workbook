// One set of paths for the native renderer and the browser. Keep the shape
// legible at the small toolbar size, including high-contrast themes.
import type { Element } from "ziran";

const paths: Record<string, string> = {
  "wb-tool-new": "M10 17H4V2h8l4 4v4 M12 2v5h4 M14 12v6 M11 15h6",
  "wb-tool-open": "M2 15V4h6l2 2h6v3 M2 16l4-7h12l-4 7Z",
  "wb-tool-save": "M10 2v11 M6 9l4 4 4-4 M3 17h14",
  "wb-tool-print": "M5 6V2h10v4 M5 14H2V6h16v8h-3 M5 11h10v7H5Z M14 8.5h1",
  "wb-tool-preview":
    "M5 6V2h10v4 M6 14H2V6h16v4 M5 17v-6h3 M16 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M15 15.5l3 3",
  "wb-tool-cut":
    "M7 5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0 M7 15a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0 M6 7l11 10 M6 13L17 3",
  "wb-tool-copy": "M5 12H2V2h10v3 M7 7h10v11H7Z",
  "wb-tool-paste": "M7 4H4v14h12V4h-3 M7 2h6v4H7Z",
  "wb-tool-undo": "M8 3L3 8l5 5 M3 8h10a4 4 0 0 1 0 8h-2",
  "wb-tool-redo": "M12 3l5 5-5 5 M17 8H7a4 4 0 0 0 0 8h2",
  "wb-tool-link":
    "M8 7l4-4a3.6 3.6 0 0 1 5 5l-4 4 M12 13l-4 4a3.6 3.6 0 0 1-5-5l4-4 M7 13l6-6",
  "wb-tool-sum": "M16 6V2H4l7 8-7 8h12v-4",
  "wb-tool-sort-asc": "M5 18V2 M2 5l3-3 3 3 M10 8h2 M10 12h5 M10 16h8",
  "wb-tool-sort-desc": "M5 2v16 M2 15l3 3 3-3 M10 4h8 M10 8h5 M10 12h2",
  "wb-tool-chart": "M2 2v16h16 M5 15V8h3v7 M10 15V4h3v11 M15 15v-5h3v5",
  "wb-tool-align-left": "M3 4h14 M3 8h9 M3 12h14 M3 16h9",
  "wb-tool-align-right": "M3 4h14 M8 8h9 M3 12h14 M8 16h9",
  "wb-tool-align-center": "M3 4h14 M6 8h8 M3 12h14 M6 16h8",
  "wb-tool-across": "M2 4h16v12H2Z M7 4v4 M13 4v4 M2 8h16 M7 12h6",
  "wb-tool-merge": "M2 5h16v10H2Z M10 5v10 M2 10h16",
  "wb-tool-unmerge": "M2 3h6v5H2z M12 3h6v5h-6z M2 12h6v5H2z M12 12h6v5h-6z",
  "wb-tool-vertical": "M10 2v8 M7 7l3 3 3-3 M3 13h14 M3 17h14",
  "wb-tool-indent": "M2 3h16 M2 17h16 M10 8h8 M10 12h8 M2 7l4 3-4 3Z",
  "wb-tool-outdent": "M2 3h16 M2 17h16 M10 8h8 M10 12h8 M6 7l-4 3 4 3Z",
  "wb-tool-border": "M2 2h16v16H2Z M2 10h16 M10 2v16",
  "wb-tool-ink": "M4 14L10 2l6 12 M6 10h8 M2 17h16",
  "wb-tool-fill": "M2 10l8-8 7 7-8 8Z M6 2l4 5 M3 10h13 M17 13q-3 5 0 5t0-5Z",
  "wb-object-0": "M1 3h18v14H1Z",
  "wb-object-1": "M19 10a9 7 0 1 1-18 0 9 7 0 1 1 18 0Z",
  "wb-object-2": "M3 5H1v13h18V5h-8 M4 7l2-5 2 5 M5 5h2",
  "wb-object-3": "M2 2l16 16",
  "wb-object-4": "M2 18L18 2 M12 2h6v6",
  "wb-object-5": "M12 5H2v12h13v-6 M5 9l4 4L18 3",
  "wb-object-6":
    "M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M11 10a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  "wb-object-7": "M1 4h18v12H1Z M5 8h3v4H5Z M11 8v4 M14 8l-3 2 3 2",
  "wb-object-8": "M5 1h10v18H5Z M5 7h10 M5 13h10 M9 5l1-1 1 1 M9 15l1 1 1-1",
  "wb-object-9": "M1 5h18v10H1Z M13 5v10 M13 10h6 M4 11h1",
  "wb-object-10": "M1 10h5 M11 10h8 M6 6h5v8H6Z",
  "wb-object-11": "M2 1h16v18H2Z M5 5h10 M5 8h8 M5 11h9 M5 14h6",
  "wb-object-12": "M2 1h16v18H2Z M2 8h16 M5 5h4 M13 4l1 1 1-1 M5 11h9 M5 14h6"
};

export function hasIcon(id: string): boolean {
  return !!paths[id];
}

export function ToolIcon(props: { id: string }): Element {
  const object = props.id.startsWith("wb-object-");
  return (
    <svg
      width={object ? 20 : 17}
      height={object ? 20 : 17}
      viewBox="0 0 20 20"
      aria-hidden={true}
    >
      <path
        d={paths[props.id]}
        stroke="currentColor"
        strokeWidth={object ? 1.25 : 1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
