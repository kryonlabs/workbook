// Convert OpenFormula references and argument separators outside string literals.
function workbookFormula(source) {
  const formula = source.replace(/^[a-zA-Z]+:=/, "=");
  return formula.replace(/"(?:[^"]|"")*"|\[([^\]]+)\]|;/g, (match, reference) => {
    if (match === ";") {
      return ",";
    }
    if (!reference) {
      return match;
    }
    return reference
      .split(":")
      .map((address) => {
        const point = address.lastIndexOf(".");
        if (point <= 0) {
          return address.slice(point + 1);
        }
        return (
          address.slice(0, point).replace(/^\$/, "") + "!" + address.slice(point + 1)
        );
      })
      .join(":");
  });
}

function workbookOds(content) {
  const documentXml = new DOMParser().parseFromString(content, "application/xml");
  const table = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
  const office = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
  const textNamespace = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
  const root = documentXml.getElementsByTagNameNS(office, "spreadsheet")[0];
  if (!root) {
    throw Error("Missing spreadsheet in ODS document");
  }
  function count(node, attribute, limit) {
    const value = Number(node.getAttributeNS(table, attribute) || 1);
    if (!Number.isInteger(value) || value < 1 || value > limit) {
      throw Error("Invalid repeated cells in ODS document");
    }
    return value;
  }
  function read(node) {
    const formula = node.getAttributeNS(table, "formula");
    if (formula) {
      return workbookFormula(formula);
    }
    const number = node.getAttributeNS(office, "value");
    if (number !== null) {
      return number;
    }
    const bool = node.getAttributeNS(office, "boolean-value");
    if (bool) {
      return bool.toUpperCase();
    }
    const paragraphs = Array.from(node.getElementsByTagNameNS(textNamespace, "p"));
    return paragraphs.map((paragraph) => paragraph.textContent).join("\n");
  }
  const pages = Array.from(root.children).filter(
    (node) => node.namespaceURI === table && node.localName === "table"
  );
  if (!pages.length || pages.length > 64) {
    throw Error("Expected 1–64 sheets in ODS file");
  }
  let populated = 0;
  return pages.map((page) => {
    const name = page.getAttributeNS(table, "name");
    const cells = {},
      hidden = {},
      merges = [];
    let top = 0;
    for (const line of page.getElementsByTagNameNS(table, "table-row")) {
      const height = count(line, "number-rows-repeated", 16777216 - top);
      if (line.getAttributeNS(table, "visibility") === "collapse") {
        if (height > 100000) {
          throw Error("Too many hidden rows in ODS document");
        }
        for (let row = top; row < top + height; row++) {
          hidden[row] = true;
        }
      }
      let left = 0;
      for (const node of line.children) {
        if (
          node.namespaceURI !== table ||
          !["table-cell", "covered-table-cell"].includes(node.localName)
        ) {
          continue;
        }
        const width = count(node, "number-columns-repeated", 16384 - left);
        const rows = count(node, "number-rows-spanned", 16777216 - top);
        const columns = count(node, "number-columns-spanned", 16384 - left);
        const text = read(node);
        if (text || rows > 1 || columns > 1) {
          populated += width * height;
          if (populated > 100000) {
            throw Error("Too many populated cells in ODS file");
          }
          for (let row = top; row < top + height; row++) {
            for (let column = left; column < left + width; column++) {
              const item = { row, column, text };
              if (text.startsWith("=") && (row !== top || column !== left)) {
                item.shared = { text, rows: row - top, columns: column - left };
              }
              cells[row * 16384 + column] = item;
              if (rows > 1 || columns > 1) {
                merges.push({
                  startRow: row,
                  startCol: column,
                  endRow: row + rows - 1,
                  endCol: column + columns - 1
                });
              }
            }
          }
        }
        left += width;
      }
      top += height;
    }
    return {
      name,
      visible: page.getAttributeNS(table, "display") !== "false",
      cells,
      hidden,
      merges
    };
  });
}
