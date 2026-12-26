// Exercise the same conversion functions that the web build includes as pre-js.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../src/browser-host.js", import.meta.url), "utf8");
const { workbookEditText, workbookCellValue } = runInNewContext(
  source + "\n({ workbookEditText, workbookCellValue })"
);

const literal = '=IF(D5>20,"yes","no")'; // Linux fixture B6
for (const [text, type, input] of [
  [literal, 60, "'" + literal],
  [literal, null, literal],
  ["=B2*C2", null, "=B2*C2"],
  ["'word", 60, "''word"],
  ["0012", 60, "'0012"],
  ["2.5", 40, "2.5"],
  ["Käse, alt", 60, "Käse, alt"],
  ["TRUE", 20, "TRUE"],
  ["FALSE", 20, "FALSE"],
  ["false", 60, "'false"],
  ["TRUE", 60, "'TRUE"]
]) {
  const edit = workbookEditText(text, type === null ? null : String(type));
  assert.equal(edit, input);
  const saved = workbookCellValue(edit);
  assert.equal(saved.type, type);
  assert.equal(saved.text, text);
}
