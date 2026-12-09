// Reading fields from the JSON answers of the rate sources.

import { parseJson } from "ziran";
import { isObject } from "ziran/json/json";

export type JsonObject = Record<string, unknown>;

export function parseObject(text: string): JsonObject | null {
  const parsed = parseJson(text);
  return parsed.ok && isObject(parsed.value) ? (parsed.value as JsonObject) : null;
}

export function objectField(value: JsonObject, name: string): JsonObject | null {
  const field = value[name];
  return isObject(field) ? (field as JsonObject) : null;
}

export function numberField(value: JsonObject, name: string): number {
  const field = value[name];
  return typeof field === "number" ? field : 0;
}

export function textField(value: JsonObject, name: string): string {
  const field = value[name];
  return typeof field === "string" ? field : "";
}

// The objects of an array field; other entries are skipped.
export function objectList(value: JsonObject, name: string): JsonObject[] {
  const list: JsonObject[] = [];
  const field = value[name];
  if (Array.isArray(field)) {
    for (let index = 0; index < field.length; index += 1) {
      if (isObject(field[index])) {
        list.push(field[index] as JsonObject);
      }
    }
  }
  return list;
}
