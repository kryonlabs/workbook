import { jsonParity } from "./json-parity";
import { cachedResults, legacyParity } from "./legacy-parity";
import { env, unlink } from "ziran/process/process";
import type { Workbook } from "ziran/gnumeric/workbook";
import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import { createDocument } from "ziran/gnumeric/document";
import { cases, expect, finish, type Book } from "./structure-cases";

function nativeBook(): Workbook {
  const book = createWorkbook();
  if (!book) throw new Error("createWorkbook failed");
  if (!book.renameSheet(0, "Übersicht")) throw new Error("rename failed");
  if (!book.addSheet("Kurse")) throw new Error("addSheet failed");
  return book;
}

function documentBook(): Book {
  const book = createDocument(
    [
      { name: "Übersicht", cells: {} },
      { name: "Kurse", cells: {} }
    ],
    {
      calculate: (names: unknown, cells: unknown) => {
        const list = cells as unknown[];
        const results: unknown[] = [];
        for (let index = 0; index < list.length; index++) {
          results.push(null);
        }
        return results;
      }
    }
  ) as unknown as Book;
  if (!book) throw new Error("createDocument failed");
  return book;
}

function roundTripKeepsFormulas(tag: string): void {
  const book = nativeBook();
  book.setCell(0, 0, 0, "5");
  book.setCell(0, 4, 0, "=A1");
  book.setCell(1, 0, 0, "='Übersicht'!A1");
  book.setCell(0, 0, 1, "=SUM(A1,A2,A4)");
  if (!book.editStructure(0, 1, 1, true, false)) throw new Error(tag + " delete failed");
  const path = (env("TMPDIR") || "/tmp") + "/workbook-tests-roundtrip.gnumeric";
  if (!book.save(path)) throw new Error(tag + " save failed");
  book.free();
  const back = openWorkbook(path);
  unlink(path);
  if (!back) throw new Error(tag + " reopen failed");
  expect(back, tag + " saved relative", 0, 3, 0, "=A1");
  expect(back, tag + " saved sum", 0, 0, 1, "=sum(A1,0,A3)");
  expect(back, tag + " saved cross-sheet", 1, 0, 0, "=Übersicht!A1");

  const before = back.snapshot();
  if (!before || !back.editStructure(0, 1, 1, true, false)) {
    throw new Error(tag + " delete after reopen failed");
  }
  expect(back, tag + " shifted after reopen", 0, 2, 0, "=A1");
  if (!back.restore(before)) throw new Error(tag + " undo failed");
  back.evaluate();
  expect(back, tag + " restored position", 0, 3, 0, "=A1");
  expect(back, tag + " restored sum", 0, 0, 1, "=sum(A1,0,A3)");
  expect(back, tag + " restored cross-sheet", 1, 0, 0, "=Übersicht!A1");
  back.free();
}

for (const [name, run] of cases) {
  run(nativeBook, "native  " + name);
  run(documentBook, "builtin " + name);
}
roundTripKeepsFormulas("native  round trip");
finish();

const samples = env("WORKBOOK_SAMPLES");
if (samples) {
  const output = env("TMPDIR");
  if (!output) throw new Error("Set TMPDIR to a private output directory");
  legacyParity(samples, output, false);
  legacyParity(samples, output, true);
  jsonParity(samples);
  cachedResults("../../../ziran/modules/spreadsheet/tests/cases/kept.xlsx", output);
  print("Legacy workbook round trips passed");
}
