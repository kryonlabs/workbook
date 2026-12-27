import { atomicWrite, readRegular } from "ziran/process/process";
import { openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { isDocumentPath } from "./paths";

const limit = 16 * 1024 * 1024;

export function readBook(path: string): Workbook | null {
  try {
    const bytes = readRegular(path, limit);
    return bytes ? openWorkbook(bytes, path) : null;
  } catch {
    return null;
  }
}

export function writeBook(path: string, bytes: Uint8Array): boolean {
  try {
    atomicWrite(path, bytes, limit);
    return true;
  } catch {
    return false;
  }
}

export function convertBook(book: Workbook, path: string): boolean {
  if (!isDocumentPath(path)) return false;
  const bytes = book.fileBytes(path);
  return bytes !== null && writeBook(path, bytes);
}
