// cell - headless Workbook engine driver.
//
//   cell eval FILE [-o OUT.csv]       evaluate and export the first sheet as CSV
//   cell csv2gnm IN.csv OUT.gnumeric  import CSV, write a .gnumeric file
//   cell copy IN OUT.gnumeric         load any supported file, write .gnumeric
//   cell copy-ods IN OUT              load any supported file, write ODS
//   cell gnm2csv IN.gnumeric OUT.csv  load .gnumeric, evaluate, export CSV
//   cell info FILE                    sheet names and dimensions

import { print } from "ziran";
import { argv, exit } from "../../../../modules/process/process";
import { openWorkbook } from "../../../../modules/gnumeric/workbook";
import type { Workbook } from "../../../../modules/gnumeric/workbook";

function usage(): void {
  print("usage: cell eval FILE [-o OUT.csv]");
  print("       cell copy-ods IN OUT");
  print("       cell csv2gnm IN.csv OUT.gnumeric");
  print("       cell gnm2csv IN.gnumeric OUT.csv");
  print("       cell info FILE");
}

function fail(message: string, path: string): void {
  print("cell: " + message + path);
}

function foldByte(code: number): number {
  if (code >= 97 && code <= 122) {
    return code - 32;
  }
  return code;
}

function isOdsOutput(path: string): boolean {
  const suffix = ".ods";
  if (path.length < suffix.length) {
    return false;
  }
  const tail = path.slice(path.length - suffix.length);
  for (let at = 0; at < suffix.length; at += 1) {
    if (foldByte(tail.charCodeAt(at)) !== foldByte(suffix.charCodeAt(at))) {
      return false;
    }
  }
  return true;
}

function load(input: string): Workbook | null {
  const book = openWorkbook(input);
  if (!book) {
    fail("cannot load ", input);
    return null;
  }
  return book;
}

function evaluate(input: string, output: string): number {
  const book = load(input);
  if (!book) {
    return 1;
  }
  book.evaluate();
  if (!book.save(output)) {
    fail("cannot write ", output);
    book.free();
    return 1;
  }
  book.free();
  return 0;
}

function convert(input: string, output: string, forceOds: boolean): number {
  const book = load(input);
  if (!book) {
    return 1;
  }
  if (!book.save(output)) {
    fail("cannot write ", output);
    book.free();
    return 1;
  }
  book.free();
  return 0;
}

function info(input: string): number {
  const book = load(input);
  if (!book) {
    return 1;
  }
  const count = book.sheetCount();
  print(String(count) + " sheet(s)");
  for (let index = 0; index < count; index += 1) {
    print(
      book.sheetName(index) +
        ": " +
        String(book.rows(index)) +
        " rows x " +
        String(book.columns(index)) +
        " cols"
    );
  }
  book.free();
  return 0;
}

function equals(text: string, expected: string): boolean {
  return text === expected;
}

function endsWithFold(path: string, suffix: string): boolean {
  if (path.length < suffix.length) {
    return false;
  }
  return path.slice(path.length - suffix.length) === suffix;
}

export function main(): number {
  const args = argv();
  if (args.length < 3) {
    usage();
    exit(2);
    return 2;
  }
  const command = args[1];
  if (equals(command, "eval")) {
    let output = "/dev/stdout";
    if (args.length >= 5 && equals(args[3], "-o") && !equals(args[4], "-")) {
      output = args[4];
    }
    exit(evaluate(args[2], output));
    return 0;
  }
  if (equals(command, "info") && args.length === 3) {
    exit(info(args[2]));
    return 0;
  }
  if (equals(command, "copy-ods") && args.length === 4) {
    exit(convert(args[2], args[3], true));
    return 0;
  }
  if (equals(command, "copy") && args.length === 4) {
    exit(convert(args[2], args[3], isOdsOutput(args[3])));
    return 0;
  }
  if (args.length < 4) {
    usage();
    exit(2);
    return 2;
  }
  if (equals(command, "csv2gnm")) {
    exit(convert(args[2], args[3], false));
    return 0;
  }
  if (equals(command, "gnm2csv")) {
    exit(evaluate(args[2], args[3]));
    return 0;
  }
  if (equals(command, "info")) {
    exit(info(args[2]));
    return 0;
  }
  usage();
  exit(2);
  return 2;
}
