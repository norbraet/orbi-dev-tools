import { readFileSync } from "node:fs";
import Ajv from "ajv";

// Compile only the toolkit's bundled schema, never data from a project.
// Ajv's defaults leave input untouched (no coercion, defaults or removal).
const schema = JSON.parse(readFileSync(new URL("../../templates/config/schema-v1.json", import.meta.url), "utf8"));
const bootstrap = schema.properties.github.properties.bootstrap;
export const defaultProfile = schema.properties.profile.default;
export const bootstrapScopes = bootstrap.items.enum;
const ajv = new Ajv({ strict: true, ownProperties: true });
let current, legacy, scopes;

function legacySchema() {
  const copy = structuredClone(schema);
  delete copy.required;
  delete copy.properties.schemaVersion;
  delete copy.properties.profile;
  delete copy.properties.capabilities;
  delete copy.properties.branches.properties.strategy;
  copy.properties.github.properties.bootstrap.minItems = 1;
  return copy;
}

function fieldPath({ instancePath, keyword, params }) {
  const parts = instancePath.split("/").slice(1);
  if (keyword === "additionalProperties") parts.push(params.additionalProperty);
  if (keyword === "required") parts.push(params.missingProperty);
  if (keyword === "uniqueItems") parts.push(String(Math.max(params.i, params.j)));
  return parts.map((part, index) => {
    if (/^\d+$/.test(part)) return "[" + part + "]";
    if (!/^[\w-]+$/.test(part)) return "[invalid key]";
    return (index ? "." : "") + part;
  }).join("") || "configuration";
}

function checkRetiredScopes(values, field) {
  if (Array.isArray(values) && values.includes("rulesets")) {
    throw new Error(`Invalid ${field}: remove the rulesets scope. Manage branch rules in GitHub Settings → Rules. ` +
      "If rulesets was your only scope, skip bootstrap or explicitly choose another scope.");
  }
}

function remedy(field, { keyword, params, message }) {
  if (field === "github.requiredStatusChecks") {
    return "remove this setting and any rulesets scope from github.bootstrap. Manage required checks in GitHub Settings → Rules";
  }
  if (field === "schemaVersion") return "use integer 1 after migrating the file or install a compatible CLI";
  if (keyword === "additionalProperties") return "unknown setting, remove it or check the packaged schema";
  if (keyword === "enum") return "choose from " + params.allowedValues.join(", ");
  if (keyword === "uniqueItems") return "remove the duplicate entry";
  if (field === "github.bootstrap" && keyword === "minItems") return "select one or more scopes or omit the legacy setting";
  if (field === "commits.allowedTypes" && keyword === "minItems") return "include at least one commit type";
  if (/\.daysBefore(Stale|Close)$/.test(field)) return "use a positive whole number of days or -1 to disable";
  if (keyword === "pattern") {
    if (field.startsWith("commits.")) return "use a commit type such as feat or build-tools";
    if (field === "github.owner") return "set your GitHub user or organization login without @";
    if (field === "github.repositoryName") return "set the repository name without the owner or URL";
    return "use a nonempty single line without surrounding whitespace";
  }
  return message;
}

export function validateStructure(project) {
  const versioned = project?.schemaVersion !== undefined;
  if (!versioned && (project?.profile !== undefined || project?.capabilities !== undefined ||
      project?.branches?.strategy !== undefined)) {
    throw new Error("Invalid schemaVersion: add schemaVersion 1 to use profile, capabilities or branches.strategy.");
  }
  checkRetiredScopes(project?.github?.bootstrap, "github.bootstrap");
  const validate = versioned ? (current ??= ajv.compile(schema)) : (legacy ??= ajv.compile(legacySchema()));
  if (!validate(project)) {
    const error = validate.errors[0];
    const field = fieldPath(error);
    throw new Error(`Invalid ${field}: ${remedy(field, error)}.`);
  }
}

export function validateScopes(values, field) {
  checkRetiredScopes(values, field);
  scopes ??= ajv.compile({ ...bootstrap, minItems: 1 });
  if (!scopes(values)) {
    throw new Error(`Invalid ${field}: select unique scopes from ${bootstrapScopes.join(", ")}.`);
  }
}
