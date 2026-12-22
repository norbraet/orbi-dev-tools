import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { parseOptions } from "./arguments.mjs";
import { validateScopes } from "./bootstrap-options.mjs";
import { preparePolicies } from "./bootstrap-policies.mjs";
import { prepareProject } from "./bootstrap-project.mjs";
import { loadConfig } from "./config.mjs";
import { labelArguments, readLabels } from "./github-labels.mjs";
import { verifyTarget } from "./github-target.mjs";

const fieldNames = {
  delivery_status: "Delivery status",
  priority: "Priority",
  effort: "Effort",
  area: "Area",
};

function readDefinition(path, validate) {
  try {
    return validate(parse(readFileSync(path, "utf8")));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error.message}`, { cause: error });
  }
}

function required(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Expected nonempty ${field}.`);
  return value;
}

function readProject(document) {
  const title = required(document?.title, "title");
  const description = required(document.description, "description");
  const readme = required(document.readme, "readme").trimEnd();
  if (!document.fields || typeof document.fields !== "object" || Array.isArray(document.fields)) {
    throw new Error("Expected a fields mapping.");
  }
  const fields = Object.entries(document.fields).map(([key, options]) => {
    if (!Object.hasOwn(fieldNames, key)) throw new Error(`Unknown project field: ${key}.`);
    if (!Array.isArray(options) || !options.length || new Set(options).size !== options.length) {
      throw new Error(`Expected unique options for fields.${key}.`);
    }
    return [fieldNames[key], options.map(value => required(value, `fields.${key} option`))];
  });
  return { title, description, readme, fields };
}

function readMilestones(document) {
  if (!Array.isArray(document?.milestones)) throw new Error("Expected a milestones array.");
  const titles = new Set();
  for (const [index, item] of document.milestones.entries()) {
    required(item?.title, `milestones[${index}].title`);
    required(item.description, `milestones[${index}].description`);
    if (item.previous_title !== undefined) required(item.previous_title, `milestones[${index}].previous_title`);
    for (const title of [item.title, item.previous_title].filter(Boolean)) {
      if (titles.has(title)) throw new Error(`Duplicate milestone title: ${title}.`);
      titles.add(title);
    }
  }
  return document.milestones;
}

function prepareMilestones(client, milestones, add) {
  if (!milestones.length) return;
  const existing = client.list("milestones?state=all&per_page=100");
  for (const { title, description, previous_title } of milestones) {
    const matches = existing.filter(item => item.title === title || item.title === previous_title);
    if (matches.length > 1) throw new Error(`Ambiguous milestone: ${title}.`);
    const match = matches[0];
    if (match?.title === title && match.description === description) continue;
    const method = match ? "PATCH" : "POST";
    const path = match ? `/milestones/${match.number}` : "/milestones";
    add(`${method} ${path} ${title}`, () => client.write(method, path, { title, description }));
  }
}

export async function bootstrapGitHub(args, { cwd = process.cwd(), execute } = {}) {
  const { values } = parseOptions(args, { "dry-run": { type: "boolean" }, only: { type: "string" } });
  const selected = values.only?.split(",");
  if (selected) validateScopes(selected, "--only");
  const { config, root } = loadConfig(cwd, { requireRepository: true });
  const { github } = config;
  const scopes = new Set(selected ?? github.bootstrap);

  // Finish all selected local validation and remote discovery before any writes.
  const labels = scopes.has("labels") && readLabels(resolve(root, github.labelsFile));
  const milestones = scopes.has("milestones") && readDefinition(resolve(root, github.milestonesFile), readMilestones);
  const project = scopes.has("project") && readDefinition(resolve(root, github.projectFile), readProject);
  const client = verifyTarget(root, github, scopes, execute);
  const actions = [];
  const add = (summary, apply) => actions.push({ summary, apply });
  preparePolicies(client, config, scopes, add);
  for (const label of labels || []) {
    add(`Sync label ${label.name}`, () => client.gh(labelArguments(label, client.target)));
  }
  if (milestones) prepareMilestones(client, milestones, add);
  if (project) prepareProject(client, project, add);

  const preview = values["dry-run"];
  console.log(`Selected scopes: ${[...scopes].join(", ")}`);
  if (!actions.length) console.log("No changes required.");
  for (const { summary, apply } of actions) {
    console.log(`${preview ? "[dry-run] " : ""}${summary}`);
    if (!preview) apply();
  }
}
