import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";

export function parseDefinition(source) {
  const document = parseDocument(source);
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) throw problem;
  return document;
}

export function readDefinition(file, resource, validate) {
  try {
    const document = parseDefinition(readFileSync(file, "utf8"));
    return validate(document.toJS());
  } catch (error) {
    throw new Error(`Cannot read ${resource} from ${file}: ${error.message}`, { cause: error });
  }
}

export function checkMapping(value, path, allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path || "document"} must be a mapping.`);
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(`Unsupported field: ${path ? path + "." : ""}${key}.`);
    }
  }
}

export function requiredText(value, path) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${path} must be a nonempty string.`);
  }
  return value;
}
