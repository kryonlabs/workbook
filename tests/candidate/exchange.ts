import { openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { android, browser, cached, linux, werkzeug } from "./build/fixtures";

function check(ok: boolean, label: string) {
  if (!ok) throw new Error("Saved workbook mismatch in " + label);
}

function verify(book: Workbook, name: string) {
  if (name === "werkzeug.gnumeric") {
    check(
      book.cellText(0, 1, 0) === "=A1*2" &&
        book.cellValue(0, 1, 0) === 642 &&
        book.cellValue(0, 2, 0) === "hello" &&
        !!book.cellStyle(0, 2, 0)?.bold,
      name
    );
    return;
  }
  for (let row = 1; row <= 3; row++) {
    const n = String(row + 1);
    check(book.cellText(0, row, 3) === "=B" + n + "*C" + n, name + " shared formula");
  }
  check(book.cellValue(0, 3, 0) === "Käse, alt", name + " Unicode");
  if (name === "android.gnumeric" || name === "browser.gnumeric") {
    check(
      book.rowHidden(0, 2) &&
        book.sheetTabColor(1)?.bgRgba === 862362111 &&
        book.cellStyle(0, 4, 1)?.format === "$#,##0.00" &&
        book.cellValue(1, 0, 0) === 45.5 &&
        book.cellDisplay(0, 4, 3) === "$22.75" &&
        book.cellValue(0, 5, 1) === "yes",
      name
    );
  } else {
    check(
      book.cellDisplay(0, 4, 3) === "21.45" &&
        book.cellValue(0, 5, 1) === '=IF(D5>20,"yes","no")',
      name
    );
  }
}

export function exchangeGnumeric(
  fresh: boolean,
  write: (name: string, bytes: number[]) => void,
  read: (name: string) => number[],
  returned = false
) {
  const sources: Record<string, number[]> = {
    "android.gnumeric": android, "browser.gnumeric": browser,
    "linux.gnumeric": linux, "werkzeug.gnumeric": werkzeug
  };
  for (const name of Object.keys(sources)) {
    if (fresh) {
      const book = openWorkbook(sources[name], name);
      if (name === "android.gnumeric" || name === "browser.gnumeric") {
        check(book.setCell(0, 1, 2, "4"), name + " C2");
      } else if (name === "linux.gnumeric") {
        check(book.setCell(0, 2, 2, "5"), name + " C3");
      } else {
        check(
          book.setCell(0, 0, 0, "321") && book.formatRange(0, 2, 0, 2, 0, 500),
          name + " A1"
        );
      }
      book.evaluate();
      verify(book, name);
      write(name, Array.from(book.fileBytes(name)!));
      book.free();
    }
    const saved = openWorkbook(read(name), name);
    verify(saved, name);
    if (returned) {
      check(saved.cellText(0, 7, 0) === "=A2&A3" &&
        saved.cellDisplay(0, 7, 0) === (name === "werkzeug.gnumeric" ? "642hello" : "BreadMilk"),
        name + " returned A8");
    }
    saved.free();
  }
  // Check the same results across process boundaries, including 32-bit hosts.
  const path = "cached.gnumeric";
  const cases = [
    ['=XLOOKUP(3,{1;3;5},{2;4;6},1/0,0,2)', "4"],
    ['=XMATCH(3,{5;3;1},0,-2)', "2"],
    ['=INDEX(TEXTSPLIT("a,b;c",",",";"),2,1)', "c"],
    ['=TEXTAFTER("a:b:c",":",-1)', "c"],
    ['=TEXTBEFORE("a:b:c",":",2)', "a:b"],
    ['=TEXT(NORM.DIST(1,0,1,TRUE),"0.00000000")', "0.84134475"],
    ['=GETENV("HOME")', "#N/A"],
    ['=ATL_LAST("room")', "#N/A"]
  ];
  if (fresh) {
    const book = openWorkbook(cached, "kept.xlsx");
    check(book.cellDisplay(0, 1, 1) === "77", "cached original");
    for (let i = 0; i < cases.length; i++) {
      check(book.setCell(0, 9, i, cases[i][0]), cases[i][0]);
    }
    book.evaluateChanged(0);
    check(book.cellDisplay(0, 1, 1) === "77", "unrelated calculation");
    check(book.fileBytes(path) === null, "cannot preserve cached results in Gnumeric");
    check(book.setCell(0, 0, 0, "13"), "cached input edit");
    book.evaluateChanged(0);
    write(path, Array.from(book.fileBytes(path)!));
    book.free();
  }
  const saved = openWorkbook(read(path), path);
  check(saved.cellDisplay(0, 1, 1) === "#NAME?" &&
    saved.cellDisplay(0, 1, 2) === "#NAME?", "dependent results " + saved.cellDisplay(0, 1, 1) + " and " + saved.cellDisplay(0, 1, 2));
  saved.evaluate();
  for (let i = 0; i < cases.length; i++) {
    const actual = saved.cellDisplay(0, 9, i);
    check(actual === cases[i][1], cases[i][0] + " gave " + actual);
  }
  saved.free();
}

import { pivot } from "./build/fixtures";
import { candidateDocument } from "../../src/candidate/document";

export function exchangePivot(
  fresh: boolean,
  write: (name: string, bytes: number[]) => void,
  read: (name: string) => number[]
) {
  const name = "report.xlsx";
  if (fresh) {
    const book = openWorkbook(pivot, name);
    check(
      book.cellValue(0, 0, 15) === 100 && book.setCell(1, 1, 19, "25"),
      "pivot input"
    );
    let confirmed = false;
    let writes = 0;
    const doc = candidateDocument(
      book,
      (text) => {
        throw new Error(text);
      },
      () => confirmed,
      (path, bytes) => {
        const data: number[] = [];
        for (let i = 0; i < bytes.length; i++) data.push(bytes[i]);
        write(path, data);
        writes++;
        return true;
      }
    );
    check(!doc.save(name) && !writes, "pivot cancellation");
    confirmed = true;
    check(doc.save(name) && writes === 1, "pivot confirmation");
    book.free();
  }
  const report = openWorkbook(read(name), name);
  check(
    report.cellValue(0, 0, 15) === 115 &&
      report.cellValue(1, 1, 19) === 25 &&
      report.cellValue(0, 3, 3) === 115 &&
      report.importOmissions().length === 0,
    "pivot reopen"
  );
  check(
    report.setCell(1, 1, 19, "55") &&
      report.cellValue(0, 0, 15) === 145 &&
      !!report.fileBytes(name),
    "second pivot update"
  );
  check(report.fileBytes("report.gnumeric") === null, "private Gnumeric pivot refused");
  const intermediate = "report.ods";
  const converted = openWorkbook(report.fileBytes(intermediate)!, intermediate);
  check(converted.cellValue(0, 0, 15) === 145, intermediate + " imported total");
  const rebuilt = converted.fileBytes(name);
  if (!rebuilt) throw new Error(intermediate + " to XLSX");
  converted.free();
  const next = openWorkbook(rebuilt, name);
  check(next.importOmissions().length === 0 && next.cellValue(0, 0, 15) === 145 &&
    next.setCell(1, 1, 19, "35") && next.cellValue(0, 0, 15) === 125 &&
    next.cellValue(0, 3, 3) === 125, intermediate + " pivot refresh after export");
  next.free();
  report.free();
}
