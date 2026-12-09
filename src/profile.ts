// Which document Workbook opens at startup. A profile (WORKBOOK_PROFILE) is
// a named workspace with its own data folder; the geld profile opens the
// owner's finance document instead. A document path on the command line
// always wins.

import { access, argv, env } from "ziran/process/process";
import { fileName, isDocumentPath } from "./paths";

export const GeldProfile = "geld";
const GeldDocumentName = "Geld_Portfolio.ods";
const DefaultDocumentName = "workbook.gnumeric";

export interface Startup {
  path: string;
  // The geld document must already exist; it is never created empty.
  mustExist: boolean;
  // The geld profile's presentation and rate refresh apply to this document.
  finance: boolean;
}

function variable(name: string): string {
  const value = env(name);
  return value ? value : "";
}

function homeFolder(): string {
  const home = variable("HOME");
  return home.length > 0 ? home : ".";
}

// A profile name is also a folder name: lowercase letters, digits, - and _.
function validProfile(name: string): boolean {
  if (name.length === 0 || name.length > 63) {
    return false;
  }
  for (let at = 0; at < name.length; at += 1) {
    const code = name.charCodeAt(at);
    const allowed =
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      code === 45 ||
      code === 95;
    if (!allowed) {
      return false;
    }
  }
  return true;
}

function dataFolder(profile: string): string {
  const base = variable("XDG_DATA_HOME");
  return (base.length > 0 ? base : homeFolder() + "/.local/share") + "/" + profile;
}

function documentArgument(): string {
  const words = argv();
  for (let index = 1; index < words.length; index += 1) {
    if (isDocumentPath(words[index])) {
      return words[index];
    }
  }
  return "";
}

// The folder a profile keeps its document in when no document is named:
// WORKBOOK_DIR for the default profile, GELD_DIR for geld.
function folderOverride(profile: string): string {
  if (profile === "workbook") {
    return variable("WORKBOOK_DIR");
  }
  return profile === GeldProfile ? variable("GELD_DIR") : "";
}

export function startupDocument(): Startup {
  const requested = variable("WORKBOOK_PROFILE");
  const profile = validProfile(requested) ? requested : "workbook";
  const geld = profile === GeldProfile;
  const named = documentArgument();
  if (named.length > 0) {
    return {
      path: named,
      mustExist: false,
      finance: geld && fileName(named) === GeldDocumentName
    };
  }
  const override = folderOverride(profile);
  if (override.length > 0) {
    return {
      path: override + "/" + DefaultDocumentName,
      mustExist: false,
      finance: geld
    };
  }
  if (geld) {
    return {
      path: homeFolder() + "/Documents/Geld/" + GeldDocumentName,
      mustExist: true,
      finance: true
    };
  }
  if (profile === "workbook" && access(DefaultDocumentName)) {
    return { path: DefaultDocumentName, mustExist: false, finance: false };
  }
  return {
    path: dataFolder(profile) + "/" + DefaultDocumentName,
    mustExist: false,
    finance: false
  };
}
