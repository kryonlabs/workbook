import { equalIgnoringCase } from "ziran/text/ascii";

export function fileName(path: string): string {
  let at = path.length;
  while (at > 0 && path.charAt(at - 1) !== "/") {
    at -= 1;
  }
  return path.slice(at);
}

// The folder part of a path, with its trailing slash; empty for a bare name.
export function folderOf(path: string): string {
  return path.slice(0, path.length - fileName(path).length);
}

function hasExtension(path: string, extension: string): boolean {
  return (
    path.length >= extension.length &&
    equalIgnoringCase(path.slice(path.length - extension.length), extension)
  );
}

export function isOdsPath(path: string): boolean {
  return hasExtension(path, ".ods");
}

export function isCsvPath(path: string): boolean {
  return hasExtension(path, ".csv");
}

// Documents Workbook can open and save in place.
export function isDocumentPath(path: string): boolean {
  return isOdsPath(path) || hasExtension(path, ".gnumeric") || isCsvPath(path);
}
