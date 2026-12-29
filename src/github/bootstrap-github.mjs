import { resolve } from "node:path";
import { parseOptions } from "../cli/arguments.mjs";
import { preparePolicies } from "./bootstrap-policies.mjs";
import { prepareProject } from "./bootstrap-project.mjs";
import { loadConfig } from "../config/config.mjs";
import { labelArguments, readLabels } from "./github-labels.mjs";
import { readMilestones } from "./github-milestones.mjs";
import { readProject } from "./github-project.mjs";
import { verifyTarget } from "./github-target.mjs";
import { createPlan } from "../planning/plan.mjs";
import { runPlan } from "../planning/plan-execution.mjs";
import { problem } from "../diagnostics.mjs";

function prepareLabels(client, labels, add) {
  if (!labels.length) return add("labels", "skip", "Empty label list");
  const existing = new Map();
  for (const label of client.list("labels?per_page=100")) {
    if (!label?.name || typeof label.name !== "string" || typeof label.color !== "string") {
      throw new Error("Cannot verify current GitHub labels.");
    }
    const key = label.name.toLowerCase();
    if (existing.has(key)) throw new Error("Ambiguous label: " + label.name);
    existing.set(key, label);
  }
  for (const label of labels) {
    const current = existing.get(label.name.toLowerCase());
    const changes = [];
    if (current) {
      if (current.name !== label.name) changes.push("name");
      if (current.color.toLowerCase() !== label.color.toLowerCase()) changes.push("color");
      if ((current.description ?? "") !== label.description) changes.push("description");
    }
    if (current && !changes.length) {
      add("labels", "skip", label.name, { state: current });
    } else {
      add("labels", current ? "update" : "create", label.name, {
        reason: changes.length ? "Changed: " + changes.join(", ") : undefined,
        state: current,
        apply: () => current
          ? client.write("PATCH", "/labels/" + encodeURIComponent(current.name), label)
          : client.gh(labelArguments(label, client.target, { force: false })),
      });
    }
  }
}

function prepareMilestones(client, milestones, add) {
  if (!milestones.length) return add("milestones", "skip", "Empty milestone list");
  const existing = client.list("milestones?state=all&per_page=100");
  for (const { title, description, previous_title } of milestones) {
    const matches = existing.filter(item => item.title === title || item.title === previous_title);
    if (matches.length > 1) {
      add("milestones", "conflict", title, { reason: "Ambiguous milestone" });
      continue;
    }
    const match = matches[0];
    if (match?.title === title && match.description === description) {
      add("milestones", "skip", title, { state: match.number });
      continue;
    }
    const path = match ? `/milestones/${match.number}` : "/milestones";
    add("milestones", match ? "update" : "create", title, {
      reason: match && (match.title === title ? "Description changed" : "Rename from " + match.title),
      state: match && [match.number, match.title, match.description],
      apply: () => client.write(match ? "PATCH" : "POST", path, { title, description }),
    });
  }
}

export function planBootstrap({ cwd = process.cwd(), execute, selected } = {}) {
  if (process.env.ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS !== undefined) {
    throw new Error("Unset ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS. Manage required checks in GitHub Settings → Rules.");
  }
  return createPlan(add => {
    const { config, root } = loadConfig(cwd, { requireRepository: true, selected });
    const { github } = config;
    const scopes = new Set(github.bootstrap);
    if (!scopes.size) throw problem("INPUT_REQUIRED", "No bootstrap scopes selected. Specify --only or set github.bootstrap.", "github.bootstrap");
    const labels = scopes.has("labels") && readLabels(resolve(root, github.labelsFile));
    const milestones = scopes.has("milestones") && readMilestones(resolve(root, github.milestonesFile));
    const project = scopes.has("project") && readProject(resolve(root, github.projectFile), { includeManual: true });
    const client = verifyTarget(root, github, scopes, execute);
    preparePolicies(client, config, scopes, add);
    if (labels) prepareLabels(client, labels, add);
    if (milestones) prepareMilestones(client, milestones, add);
    if (project) prepareProject(client, project, add);
    return {
      target: client.target, scopes: [...scopes],
      state: { root, view: client.view, labels, milestones, project },
    };
  });
}

export const bootstrapOptions = { "dry-run": { type: "boolean" }, only: { type: "string" } };

export async function bootstrapGitHub(args, options = {}) {
  const { values } = parseOptions(args, bootstrapOptions);
  return runPlan(planBootstrap({ ...options, selected: values.only?.split(",") }), values["dry-run"]);
}
