import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../src/browser-host.js", import.meta.url), "utf8");
const draft = JSON.stringify({ name: "Workbook.gnumeric", sheets: [{ name: "Sheet1", cells: {
  0: { row: 0, column: 0, text: "'=literal" }, 1: { row: 0, column: 1, text: "=A1" }
} }] });
for (const input of [null, draft, new Error("denied")]) {
  const files = new Map();
  const Module = {};
  vm.runInNewContext(source, { Module, FS: { writeFile: (path, value) => files.set(path, value) },
    localStorage: { getItem(key) {
      assert.equal(key, "kryon.workbook.v1");
      if (input instanceof Error) throw input;
      return input;
    } } });
  Module.preRun[0]();
  assert.equal(files.get("/tmp/workbook-v1.json"), input instanceof Error ? "" : input ?? undefined);
}
