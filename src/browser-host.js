const workbookKey = "kryon.workbook.v1";
let incomingWorkbook = "";
let workbookClipboard = "";
let workbookData = "";
let workbookArchive;
let workbookChanged = false;
const gnmNamespace = "http://www.gnumeric.org/v10.dtd";
const workbookFormats = [
  "General",
  "0.00",
  "$#,##0.00",
  "0.00%",
  "yyyy-mm-dd",
  "#,##0.00",
  "yyyy-mm-dd hh:mm:ss"
];
const workbookAlignment = {
  2: "LEFT",
  4: "RIGHT",
  8: "CENTER",
  64: "CENTER_ACROSS_SELECTION"
};
const workbookVertical = { 1: "TOP", 2: "BOTTOM", 4: "CENTER" };

function workbookDownload(name, blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function workbookNumberPattern(style) {
  const pattern = workbookFormats[style.format - 520] || "General";
  const digits = style.digits ?? 2;
  return pattern.replace(".00", digits ? "." + "0".repeat(digits) : "");
}

// Gnumeric stores literal text separately from its type. The editor uses a
// leading apostrophe when the same input would otherwise be interpreted.
function workbookEditText(text, type) {
  if (type === "60" && (/^[=']/.test(text) || /^(true|false)$/i.test(text) ||
      (text.trim() && Number.isFinite(Number(text))))) {
    return "'" + text;
  }
  return text;
}

function workbookCellValue(text) {
  if (text.startsWith("'")) return { text: text.slice(1), type: 60 };
  if (text.startsWith("=")) return { text, type: null };
  if (/^(true|false)$/i.test(text)) return { text: text.toUpperCase(), type: 20 };
  return { text, type: text.trim() && Number.isFinite(Number(text)) ? 40 : 60 };
}

function workbookXml(sheets) {
  const xml = document.implementation.createDocument(gnmNamespace, "gnm:Workbook");
  function append(parent, name, attrs = {}, text = "") {
    const node = xml.createElementNS(gnmNamespace, `gnm:${name}`);
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  function color(rgba) {
    return [24, 16, 8]
      .map((bits) => (((rgba >>> bits) & 255) * 257).toString(16))
      .join(":");
  }
  const root = xml.documentElement;
  const index = append(root, "SheetNameIndex");
  const pages = append(root, "Sheets");
  for (const sheet of sheets) {
    const entry = append(index, "SheetName", {}, sheet.name);
    entry.setAttributeNS(gnmNamespace, "gnm:Cols", "16384");
    entry.setAttributeNS(gnmNamespace, "gnm:Rows", "16777216");
    const page = append(pages, "Sheet", {
      Visibility: `GNM_SHEET_VISIBILITY_${sheet.visible ? "VISIBLE" : "HIDDEN"}`
    });
    append(page, "Name", {}, sheet.name);
    const styles = append(page, "Styles");
    if (sheet.tabColor?.hasBg) {
      page.setAttribute("TabColor", color(sheet.tabColor.bgRgba));
    }
    if (sheet.tabColor?.hasFg) {
      page.setAttribute("TabTextColor", color(sheet.tabColor.fgRgba));
    }
    for (const axis of ["Col", "Row"]) {
      const rows = axis === "Row";
      const unit = rows ? sheet.defaultHeight || 16.5 : sheet.defaultWidth || 72;
      const lines = append(page, axis + "s", { DefaultSizePts: unit });
      const sizes = (rows ? sheet.heights : sheet.widths) || {};
      const hidden = (rows ? sheet.hidden : sheet.hiddenColumns) || {};
      const positions = new Set([...Object.keys(sizes), ...Object.keys(hidden)]);
      for (const position of positions) {
        if (hidden[position] || sizes[position]) {
          append(lines, axis + "Info", {
            No: position,
            Hidden: +!!hidden[position],
            Unit: sizes[position] || unit,
            HardSize: +!!sizes[position]
          });
        }
      }
    }
    const cells = append(page, "Cells");
    for (const item of Object.values(sheet.cells)) {
      if (!item) {
        continue;
      }
      const { row, column, text, style } = item;
      if (style) {
        const region = append(styles, "StyleRegion", {
          startCol: column,
          startRow: row,
          endCol: column,
          endRow: row
        });
        const attributes = {
          HAlign: `GNM_HALIGN_${workbookAlignment[style.alignH] || "GENERAL"}`,
          VAlign: `GNM_VALIGN_${workbookVertical[style.alignV] || "BOTTOM"}`,
          WrapText: +!!style.wrap,
          Shade: +!!style.hasBg,
          Indent: style.indent || 0,
          Format: workbookNumberPattern(style)
        };
        if (style.hasFg) {
          attributes.Fore = color(style.fgRgba);
        }
        if (style.hasBg) {
          attributes.Back = color(style.bgRgba);
        }
        const look = append(region, "Style", attributes);
        let borders;
        for (const side of ["Top", "Bottom", "Left", "Right"]) {
          if (style[`border${side}Width`]) {
            borders ||= append(look, "StyleBorder");
            append(borders, side, {
              Style: 1,
              Color: color(style[`border${side}Rgba`])
            });
          }
        }
        append(
          look,
          "Font",
          {
            Unit: style.fontSize,
            Bold: +!!style.bold,
            Italic: +!!style.italic,
            Underline: +!!style.underline,
            Script: style.script || 0,
            StrikeThrough: +!!style.strike
          },
          style.fontName
        );
      }
      if (text) {
        const attrs = { Row: row, Col: column };
        const value = workbookCellValue(text);
        if (value.type !== null) attrs.ValueType = value.type;
        append(cells, "Cell", attrs, value.text);
      }
    }
    writeSheetObjects(page, sheet.objects, append);
    if (sheet.merges?.length) {
      const ranges = append(page, "MergedRegions");
      for (const range of sheet.merges) {
        const start = objectCell(range.startRow, range.startCol);
        const end = objectCell(range.endRow, range.endCol);
        append(ranges, "Merge", {}, `${start}:${end}`);
      }
    }
  }
  return new XMLSerializer().serializeToString(xml);
}

function readWorkbookXml(xml) {
  function nodes(parent, name) {
    return Array.from(parent.getElementsByTagNameNS(gnmNamespace, name));
  }
  function color(value) {
    const [red, green, blue] = value
      .split(":")
      .map((channel) => parseInt(channel, 16) >>> 8);
    return ((red * 256 + green) * 256 + blue) * 256 + 255;
  }
  const pages = nodes(xml, "Sheet");
  if (!pages.length || pages.length > 64) {
    throw Error("Expected 1–64 sheets in Gnumeric XML");
  }
  return pages.map((page) => {
    const name = nodes(page, "Name")[0].textContent;
    const visible = !page.getAttribute("Visibility")?.endsWith("HIDDEN");
    const cells = {},
      hidden = {},
      expressions = new Map();
    const sheet = {
      name,
      visible,
      cells,
      hidden,
      hiddenColumns: {},
      widths: {},
      heights: {},
      merges: []
    };
    for (const [attr, flag, key] of [
      ["TabColor", "hasBg", "bgRgba"],
      ["TabTextColor", "hasFg", "fgRgba"]
    ]) {
      if (page.hasAttribute(attr)) {
        sheet.tabColor ||= {};
        sheet.tabColor[flag] = true;
        sheet.tabColor[key] = color(page.getAttribute(attr));
      }
    }
    for (const axis of ["Col", "Row"]) {
      const rows = axis === "Row";
      const container = nodes(page, axis + "s")[0];
      const unit = Number(container?.getAttribute("DefaultSizePts"));
      if (unit > 0) {
        sheet[rows ? "defaultHeight" : "defaultWidth"] = unit;
      }
      for (const line of nodes(page, axis + "Info")) {
        const first = Number(line.getAttribute("No"));
        const length = Number(line.getAttribute("Count") || 1);
        if (
          !Number.isInteger(first) ||
          !Number.isInteger(length) ||
          first < 0 ||
          length < 1 ||
          length > 100000 ||
          first + length > (rows ? 16777216 : 16384)
        ) {
          throw Error("Invalid row or column span");
        }
        const size = Number(line.getAttribute("Unit"));
        for (let offset = 0; offset < length; offset++) {
          if (line.getAttribute("Hidden") === "1") {
            (rows ? hidden : sheet.hiddenColumns)[first + offset] = true;
          }
          if (size > 0) {
            (rows ? sheet.heights : sheet.widths)[first + offset] = size;
          }
        }
      }
    }
    for (const merge of nodes(page, "Merge")) {
      const [first, last] = merge.textContent.split(":");
      const [startRow, startCol] = parseObjectCell(first);
      const [endRow, endCol] = parseObjectCell(last);
      sheet.merges.push({ startRow, startCol, endRow, endCol });
    }
    for (const node of nodes(page, "Cell")) {
      const row = Number(node.getAttribute("Row")),
        column = Number(node.getAttribute("Col"));
      if (
        !Number.isInteger(row) ||
        !Number.isInteger(column) ||
        row < 0 ||
        row >= 16777216 ||
        column < 0 ||
        column >= 16384
      ) {
        throw Error("Invalid cell position");
      }
      const text = workbookEditText(node.textContent, node.getAttribute("ValueType"));
      const item = { row, column, text };
      const id = node.getAttribute("ExprID");
      if (id && item.text) {
        expressions.set(id, item);
      } else if (id) {
        const origin = expressions.get(id);
        if (!origin) {
          throw Error("Missing shared expression");
        }
        item.shared = {
          text: origin.text,
          rows: row - origin.row,
          columns: column - origin.column
        };
      }
      cells[row * 16384 + column] = item;
    }
    const populated = Object.values(cells);
    for (const region of nodes(page, "StyleRegion")) {
      const look = nodes(region, "Style")[0];
      const font = nodes(region, "Font")[0];
      const attrs = look.getAttribute.bind(look);
      const style = {
        fontSize: Number(font?.getAttribute("Unit") || 10),
        fontName: font?.textContent || "Noto Sans",
        bold: font?.getAttribute("Bold") === "1",
        italic: font?.getAttribute("Italic") === "1",
        underline: font?.getAttribute("Underline") === "1",
        script: Number(font?.getAttribute("Script")) || 0,
        alignV: Number(
          Object.keys(workbookVertical).find(
            (key) => attrs("VAlign") === `GNM_VALIGN_${workbookVertical[key]}`
          ) || 2
        ),
        strike: font?.getAttribute("StrikeThrough") === "1",
        wrap: attrs("WrapText") === "1",
        format: 520 + Math.max(0, workbookFormats.indexOf(attrs("Format"))),
        alignH: Number(
          Object.keys(workbookAlignment).find(
            (key) => attrs("HAlign") === `GNM_HALIGN_${workbookAlignment[key]}`
          ) || 0
        )
      };
      style.indent = Number(attrs("Indent")) || 0;
      const pattern = attrs("Format") || "";
      const precision = /^(\$?)(#,##)?0(?:\.(0{1,15}))?(%?)$/.exec(pattern);
      if (precision) {
        style.format = precision[1]
          ? 522
          : precision[4]
            ? 523
            : precision[2]
              ? 525
              : 521;
        style.digits = precision[3]?.length || 0;
      }
      for (const side of ["Top", "Bottom", "Left", "Right"]) {
        const border = nodes(look, side)[0];
        if (border && Number(border.getAttribute("Style"))) {
          style[`border${side}Width`] = 1;
          style[`border${side}Rgba`] = color(border.getAttribute("Color") || "0:0:0");
        }
      }
      if (attrs("Fore")) {
        style.hasFg = true;
        style.fgRgba = color(attrs("Fore"));
      }
      if (attrs("Back") && Number(attrs("Shade"))) {
        style.hasBg = true;
        style.bgRgba = color(attrs("Back"));
      }
      const [top, left, bottom, right] = [
        "startRow",
        "startCol",
        "endRow",
        "endCol"
      ].map((key) => Number(region.getAttribute(key)));
      if (top === bottom && left === right) {
        const id = top * 16384 + left;
        cells[id] ||= { row: top, column: left, text: "" };
        cells[id].style = style;
      } else {
        for (const item of populated) {
          if (
            item.row >= top &&
            item.row <= bottom &&
            item.column >= left &&
            item.column <= right
          ) {
            item.style = style;
          }
        }
      }
    }
    sheet.objects = readSheetObjects(page);
    return sheet;
  });
}

function workbookCanReplace() {
  return (
    !workbookChanged ||
    confirm(
      "Replace the workbook stored in this browser? Use Save As to download a copy first."
    )
  );
}

async function openWorkbookFile(file) {
  if (!file || !workbookCanReplace()) {
    return;
  }
  try {
    const name = file.name;
    if (/\.csv$/i.test(name)) {
      incomingWorkbook = JSON.stringify({ name, sheets: [], csv: await file.text() });
      return;
    }
    if (/\.ods$/i.test(name)) {
      if (file.size > 8 * 1024 * 1024) {
        throw Error("ODS archive exceeds 8 MiB");
      }
      workbookArchive = new Uint8Array(await file.arrayBuffer());
      incomingWorkbook = JSON.stringify({ name, archiveSize: workbookArchive.length });
      return;
    }
    if (!/\.gnumeric$/i.test(name)) {
      throw Error("Choose a Gnumeric workbook, ODS or CSV file");
    }
    const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    let stream = file.stream();
    if (header[0] === 31 && header[1] === 139) {
      stream = stream.pipeThrough(new DecompressionStream("gzip"));
    }
    const xml = new DOMParser().parseFromString(
      await new Response(stream).text(),
      "application/xml"
    );
    incomingWorkbook = JSON.stringify({ name, sheets: readWorkbookXml(xml) });
  } catch (error) {
    incomingWorkbook = JSON.stringify({
      error: `Cannot open ${file.name}: ${error.message}`
    });
  }
}

// Automatic mode follows the embedding page, or the site's preference and
// the OS in a standalone tab. Explicit choices are scoped to Workbook.
function followWorkbookTheme() {
  const frame = window.frameElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const sync = () => {
    let scheme = frame
      ? getComputedStyle(frame).colorScheme
      : new URLSearchParams(location.search).get("theme");
    if (!frame && !scheme) {
      try {
        scheme = localStorage.getItem("kryon-theme");
      } catch {}
    }
    const dark = scheme === "dark" || (scheme !== "light" && system.matches);
    document.documentElement.classList.toggle("wb-dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  };
  sync();
  system.addEventListener("change", sync);
  if (frame) {
    new MutationObserver(sync).observe(frame.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"]
    });
  } else {
    window.addEventListener("storage", (event) => {
      if (event.key === "kryon-theme") {
        sync();
      }
    });
  }
}

function workbookRequest(operation, payload) {
  if (operation === "theme") {
    const key = "kryon.workbook.theme";
    try {
      if (!payload) {
        const saved = localStorage.getItem(key);
        return saved === "dark" || saved === "light" ? saved : "auto";
      }
      if (payload === "auto") {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, payload);
      }
      return "ok";
    } catch {
      return payload ? "error" : "auto";
    }
  }
  if (operation === "init") {
    const embedded = payload === "embedded";
    if (!embedded) {
      followWorkbookTheme();
    }
    const acceptsDrop = (event) => !embedded || event.target.closest?.(".wb-window");
    document.addEventListener("dragover", (event) => {
      if (acceptsDrop(event)) {
        event.preventDefault();
      }
    });
    document.addEventListener("drop", (event) => {
      if (!acceptsDrop(event)) {
        return;
      }
      event.preventDefault();
      const file = event.dataTransfer.files[0];
      if (file) {
        openWorkbookFile(file);
      }
    });
    window.addEventListener(
      "keydown",
      (event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "v" &&
          event.target.closest(".wb-grid")
        ) {
          event.stopImmediatePropagation();
        }
      },
      true
    );
    window.addEventListener(
      "paste",
      (event) => {
        if (event.target.closest(".wb-grid")) {
          event.preventDefault();
          event.stopImmediatePropagation();
          const text = event.clipboardData.getData("text/plain");
          if (text) {
            workbookClipboard = text.replaceAll("\r\n", "\n");
            incomingWorkbook = "paste";
          }
        }
      },
      true
    );
    try {
      workbookData = localStorage.getItem(workbookKey) || "";
      workbookChanged = !!workbookData;
      return workbookData;
    } catch {
      return JSON.stringify({ error: "Browser storage is unavailable" });
    }
  }
  if (operation === "copy") {
    workbookClipboard = payload;
    navigator.clipboard?.writeText(payload).catch(() => {
      incomingWorkbook = JSON.stringify({
        error: "Copied inside Workbook only. Browser clipboard access denied."
      });
    });
    return "ok";
  }
  if (operation === "clipboard") {
    return workbookClipboard;
  }
  if (operation === "replace") {
    return workbookCanReplace() ? "ok" : "";
  }
  if (operation === "print" || operation === "preview") {
    const { name, lines } = JSON.parse(payload);
    const table = document.createElement("table");
    Reflect.set(table, Symbol.for("ziran.web.hostNode"), true);
    table.className = "wb-print";
    table.createCaption().textContent = name;
    for (const line of lines) {
      const row = table.insertRow();
      for (const value of line) {
        row.insertCell().textContent = value;
      }
    }
    function printTable() {
      document.body.appendChild(table);
      window.print();
      table.remove();
    }
    if (operation === "preview") {
      const preview = document.createElement("dialog");
      Reflect.set(preview, Symbol.for("ziran.web.hostNode"), true);
      preview.className = "wb-preview";
      preview.setAttribute("aria-label", "Print preview");
      const print = document.createElement("button");
      print.textContent = "Print…";
      print.onclick = () => {
        preview.close();
        printTable();
      };
      const close = document.createElement("button");
      close.textContent = "Close";
      close.onclick = () => preview.close();
      preview.append(print, close, table);
      preview.onclose = () => preview.remove();
      // The app reconciles every direct child of body on a redraw. Keep
      // this browser-owned modal outside that subtree until it closes.
      document.documentElement.appendChild(preview);
      preview.showModal();
    } else {
      printTable();
    }
    return "";
  }
  if (operation === "open") {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".csv,.gnumeric,.ods";
    picker.onchange = () => openWorkbookFile(picker.files[0]);
    picker.click();
    return "";
  }
  if (operation === "filename") {
    const name = prompt(
      "Download .gnumeric or first sheet as .csv",
      payload.replace(/\.(csv|ods)$/i, ".gnumeric")
    );
    return name && !/\.(gnumeric|csv)$/i.test(name) ? name + ".gnumeric" : name;
  }
  if (operation === "csv") {
    const { name, csv } = JSON.parse(payload);
    workbookDownload(name, new Blob([csv], { type: "text/csv;charset=utf-8" }));
    return "";
  }
  if (operation === "download") {
    const { sheets } = JSON.parse(workbookData);
    const stream = new Blob([workbookXml(sheets)])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const requested = workbookData;
    new Response(stream)
      .blob()
      .then((blob) => {
        workbookDownload(payload, blob);
        if (requested === workbookData) {
          workbookChanged = false;
        }
      })
      .catch((error) => {
        incomingWorkbook = JSON.stringify({ error: `Cannot export: ${error.message}` });
      });
    return "";
  }
  if (operation === "chunk") {
    const offset = Number(payload);
    const block = workbookArchive.subarray(offset, offset + 65536);
    if (offset + block.length === workbookArchive.length) {
      workbookArchive = undefined;
    }
    return JSON.stringify(Array.from(block));
  }
  if (operation === "ods") {
    try {
      return JSON.stringify(workbookOds(payload));
    } catch {
      return "";
    }
  }
  if (operation === "poll") {
    const message = incomingWorkbook;
    incomingWorkbook = "";
    return message;
  }
  if (operation === "save") {
    if (payload !== workbookData) {
      workbookChanged = true;
      workbookData = payload;
    }
    try {
      localStorage.setItem(workbookKey, payload);
      return "ok";
    } catch {
      return "error";
    }
  }
  if (operation === "format") {
    const { value, format, digits = 2 } = JSON.parse(payload);
    if (format === 524 || format === 526) {
      const date = new Date((value - 25569) * 86400000);
      return Number.isNaN(date.valueOf())
        ? "#####"
        : date
            .toISOString()
            .slice(0, format === 524 ? 10 : 19)
            .replace("T", " ");
    }
    const options = {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: format === 525 || format === 522
    };
    if (format === 522) {
      options.style = "currency";
      options.currency = "USD";
    } else if (format === 523) {
      options.style = "percent";
    }
    return value.toLocaleString("en-US", options);
  }
  throw new Error(`Unknown Workbook operation: ${operation}`);
}
