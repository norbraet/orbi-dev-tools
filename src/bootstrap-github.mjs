import { resolve } from "node:path";
import { parseOptions } from "./arguments.mjs";
import { validateScopes } from "./bootstrap-options.mjs";
import { preparePolicies } from "./bootstrap-policies.mjs";
import { prepareProject } from "./bootstrap-project.mjs";
import { loadConfig } from "./config.mjs";
import { labelArguments, readLabels } from "./github-labels.mjs";
import { readMilestones } from "./github-milestones.mjs";
import { readProject } from "./github-project.mjs";
import { verifyTarget } from "./github-target.mjs";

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
  const milestones = scopes.has("milestones") && readMilestones(resolve(root, github.milestonesFile));
  const project = scopes.has("project") && readProject(resolve(root, github.projectFile));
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
