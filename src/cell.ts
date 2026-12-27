// cell: Workbook's documents from the command line. Output formats follow
// the output file's extension (.ods, .csv or .gnumeric).
//
//   cell eval FILE [-o OUT.csv]       evaluate and write the first sheet as CSV
//   cell info FILE                    sheet names and sizes
//   cell copy IN OUT                  load any supported file and write OUT
//   cell copy-ods IN OUT.ods          the same, for an ODS output
//   cell csv2gnm IN.csv OUT.gnumeric  import CSV into a .gnumeric file
//   cell gnm2csv IN.gnumeric OUT.csv  evaluate and write the first sheet as CSV

import { print } from "ziran";
import { readBook, convertBook } from "./path-io";
import type { Workbook } from "ziran/spreadsheet/workbook";
import { argv, exit } from "ziran/process/process";
import { isOdsPath } from "./paths";

const Usage = [
  "usage: cell eval FILE [-o OUT.csv]",
  "       cell info FILE",
  "       cell copy IN OUT",
  "       cell copy-ods IN OUT.ods",
  "       cell csv2gnm IN.csv OUT.gnumeric",
  "       cell gnm2csv IN.gnumeric OUT.csv"
];

const Done = 0;
const Failed = 1;
const Misused = 2;

function usage(): number {
  for (let index = 0; index < Usage.length; index += 1) {
    print(Usage[index]);
  }
  return Misused;
}

function load(path: string): Workbook | null {
  const book = readBook(path);
  if (!book) {
    print("cell: cannot load " + path);
  }
  return book;
}

// Loads `input`, optionally recalculates it, and writes it to `output`.
function convert(input: string, output: string, evaluate: boolean): number {
  const book = load(input);
  if (!book) {
    return Failed;
  }
  if (evaluate) {
    book.evaluate();
  }
  const saved = convertBook(book, output);
  book.free();
  if (!saved) {
    print("cell: cannot write " + output);
    return Failed;
  }
  return Done;
}

function info(path: string): number {
  const book = load(path);
  if (!book) {
    return Failed;
  }
  const count = book.sheetCount();
  print(String(count) + " sheet(s)");
  for (let index = 0; index < count; index += 1) {
    const rows = String(book.rows(index));
    const columns = String(book.columns(index));
    print(`${book.sheetName(index)}: ${rows} rows x ${columns} cols`);
  }
  book.free();
  return Done;
}

// Recalculates `input` and prints its first sheet as CSV.
function printCsv(input: string): number {
  const book = load(input);
  if (!book) {
    return Failed;
  }
  book.evaluate();
  const text = book.csvText();
  book.free();
  if (text === null) {
    print("cell: cannot write CSV for " + input);
    return Failed;
  }
  const ends = text.length > 0 && text.charAt(text.length - 1) === "\n";
  print(ends ? text.slice(0, text.length - 1) : text);
  return Done;
}

function evaluateCommand(words: string[]): number {
  const toStdout = words.length === 3 || (words.length === 5 && words[4] === "-");
  if (toStdout && (words.length === 3 || words[3] === "-o")) {
    return printCsv(words[2]);
  }
  if (words.length === 5 && words[3] === "-o") {
    return convert(words[2], words[4], true);
  }
  return usage();
}

function run(words: string[]): number {
  const command = words.length > 1 ? words[1] : "";
  if (command === "eval") {
    return evaluateCommand(words);
  }
  if (command === "info" && words.length === 3) {
    return info(words[2]);
  }
  if (words.length !== 4) {
    return usage();
  }
  if (command === "copy" || command === "csv2gnm") {
    return convert(words[2], words[3], false);
  }
  if (command === "copy-ods") {
    if (!isOdsPath(words[3])) {
      print("cell: copy-ods writes an .ods file");
      return Misused;
    }
    return convert(words[2], words[3], false);
  }
  if (command === "gnm2csv") {
    return convert(words[2], words[3], true);
  }
  return usage();
}

exit(run(argv()));
