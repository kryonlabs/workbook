// Sheet object names, bounds and offsets in Gnumeric XML, version 10.
const objectElements = [
  "SheetObjectFilled",
  "SheetObjectFilled",
  "SheetWidgetFrame",
  "SheetObjectGraphic",
  "SheetObjectGraphic",
  "SheetWidgetCheckbox",
  "SheetWidgetRadioButton",
  "SheetWidgetButton",
  "SheetWidgetScrollbar",
  "SheetWidgetSpinbutton",
  "SheetWidgetSlider",
  "SheetWidgetList",
  "SheetWidgetCombo"
];

function objectCell(row, column) {
  let name = "";
  for (let index = column + 1; index; index = Math.floor((index - 1) / 26)) {
    name = String.fromCharCode(65 + ((index - 1) % 26)) + name;
  }
  return name + (row + 1);
}

function parseObjectCell(ref) {
  const match = /^\$?([A-Z]{1,3})\$?([1-9][0-9]{0,7})$/.exec(ref);
  if (!match) {
    return null;
  }
  let column = 0;
  for (const c of match[1]) {
    column = 26 * column + c.charCodeAt(0) - 64;
  }
  const row = Number(match[2]);
  return column <= 16384 && row <= 16777216 ? [row - 1, column - 1] : null;
}

function readSheetObjects(page) {
  const result = [];
  const container = Array.from(page.children).find((n) => n.localName === "Objects");
  if (!container) {
    return result;
  }
  for (const node of container.children) {
    let kind = objectElements.indexOf(node.localName);
    if (kind < 0) {
      continue;
    }
    const refs = (node.getAttribute("ObjectBound") || "").split(":");
    const start = parseObjectCell(refs[0]);
    const end = parseObjectCell(refs[1] || refs[0]);
    if (!start || !end) {
      continue;
    }
    if (kind === 0 && node.getAttribute("Type") === "102") {
      kind = 1;
    }
    if (kind === 3 && node.hasAttribute("EndArrowType")) {
      kind = 4;
    }
    const value = Number(node.getAttribute(kind === 6 ? "Active" : "Value"));
    result.push({
      kind,
      row: start[0],
      column: start[1],
      endRow: end[0],
      endColumn: end[1],
      label: node.getAttribute("Label") || "",
      value: Number.isFinite(value) ? value : 0,
      source: new XMLSerializer().serializeToString(node)
    });
  }
  return result;
}

function writeSheetObjects(page, objects, append) {
  if (!objects?.length) {
    return;
  }
  const container = append(page, "Objects");
  for (const obj of objects) {
    const { kind, row, column, endRow, endColumn, value, label } = obj;
    const start = objectCell(row, column);
    const end = objectCell(endRow, endColumn);
    const attrs = {
      ObjectBound: start === end ? start : `${start}:${end}`,
      ObjectOffset: "0 0 1 1",
      Direction: 17,
      Print: kind < 7 ? 1 : 0
    };
    if (kind <= 1) {
      attrs.Type = 101 + kind;
    }
    if (kind === 3 || kind === 4) {
      attrs.Type = 1;
    }
    if (kind === 4) {
      Object.assign(attrs, {
        EndArrowType: "kite",
        EndArrowShapeA: 8,
        EndArrowShapeB: 10,
        EndArrowShapeC: 3
      });
    }
    if (label) {
      attrs.Label = label;
    }
    if (kind === 6) {
      Object.assign(attrs, { ValueType: 10, Value: "", Active: value });
    } else if (kind >= 5 && kind <= 10) {
      attrs.Value = value;
    }
    if (kind >= 8 && kind <= 10) {
      Object.assign(attrs, { Min: 0, Max: 100, Inc: 1, Page: 10, Horizontal: 1 });
    }
    if (kind >= 11) {
      Object.assign(attrs, { OutputAsIndex: 1, Input: `${start}:${end}` });
    }
    if (obj.source) {
      // Keep styles and linked expressions from an imported object intact.
      const old = new DOMParser().parseFromString(
        obj.source,
        "application/xml"
      ).documentElement;
      const node = page.ownerDocument.importNode(old, true);
      node.setAttribute("ObjectBound", attrs.ObjectBound);
      if (kind >= 5 && kind <= 10) {
        node.setAttribute(kind === 6 ? "Active" : "Value", String(value));
      }
      if (label) {
        node.setAttribute("Label", label);
      }
      container.appendChild(node);
    } else {
      append(container, objectElements[kind], attrs);
    }
  }
}
