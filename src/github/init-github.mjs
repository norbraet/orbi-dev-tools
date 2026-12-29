import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseOptions } from "../cli/arguments.mjs";
import { includesTemplate } from "../config/capabilities.mjs";
import { problem } from "../diagnostics.mjs";
import { loadConfig } from "../config/config.mjs";
import { renderProject } from "./github-project.mjs";
import { describeStalePolicy, renderStaleLabels, renderStaleWorkflow, staleLabel } from "./github-stale.mjs";
import { parseDefinition } from "./github-yaml.mjs";
import { createPlan } from "../planning/plan.mjs";
import { runPlan } from "../planning/plan-execution.mjs";

const templates = fileURLToPath(new URL("../../templates/github/", import.meta.url));
const staleWorkflow = join("workflows", "stale.yml");

function render(name, { github, branches }) {
  const template = readFileSync(join(templates, name), "utf8");
  if (name === staleWorkflow) return renderStaleWorkflow(template, github.stale);
  if (name === "labels.yml" && github.stale.enabled) return renderStaleLabels(template);
  if (name === "project.yml") return renderProject(template, github.projectName);
  const replacements = {
    HOST: github.host,
    OWNER: github.owner,
    PUSH_BRANCHES: [...new Set([branches.release, branches.integration])]
      .map(branch => JSON.stringify(branch)).join(", "),
    RELEASE_BRANCH: branches.release,
    REPOSITORY: github.repositoryName,
  };
  return Object.entries(replacements).reduce(
    (result, [key, value]) => result.replaceAll(`{{${key}}}`, () => value), template,
  );
}

// Check each component before reading through it, including dangling links.
function inspect(root, name) {
  let path = root;
  const parts = name.split(sep);
  for (const [index, part] of parts.entries()) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return null;
    if (stat.isSymbolicLink()) throw new Error("Symbolic link at " + path);
    if (index < parts.length - 1) {
      if (!stat.isDirectory()) throw new Error("Expected directory at " + path);
    } else if (!stat.isFile() || stat.nlink > 1) {
      throw new Error("Expected a regular, unlinked file at " + path);
    }
  }
  return readFileSync(path);
}

function planFile(add, root, name, content, force, detail) {
  const resource = name.split(sep).join("/");
  let before;
  try {
    before = inspect(root, name);
  } catch (error) {
    add("local", "conflict", resource, { reason: error.message });
    return;
  }
  const state = { before, content };
  if (before?.equals(Buffer.from(content))) {
    add("local", "skip", resource, { state, reason: "Already up to date" });
  } else if (before && !force) {
    add("local", "preserve", resource, { state, reason: "Existing file differs from template" });
    return before;
  } else {
    add("local", before ? "update" : "create", resource, {
      state,
      reason: before ? ["Replace existing content", detail].filter(Boolean).join(". ") : detail,
      apply() {
        const current = inspect(root, name);
        if (before ? !current || !before.equals(current) : current !== null) {
          throw problem("PLAN_CHANGED", "File changed after planning");
        }
        const path = join(root, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content, { flag: before ? "w" : "wx" });
      },
    });
  }
}

function adviseLabelSync(add, labelsFile, preserved) {
  const resource = `Ensure "${staleLabel.name}" is in ${labelsFile} and sync labels before enabling the workflow`;
  if (labelsFile !== ".github/labels.yml") {
    add("local", "manual", resource, { reason: "Custom label file" });
  } else if (preserved) {
    try {
      const { labels } = parseDefinition(preserved.toString("utf8")).toJS();
      if (labels.some(label => label.name.toLowerCase() === staleLabel.name)) return;
    } catch {
      add("local", "manual", resource, { reason: "Could not verify the preserved label file" });
      return;
    }
    add("local", "manual", resource, { reason: "Marker missing from preserved label file" });
  }
}

export function planInitialization({ cwd = process.cwd(), force = false } = {}) {
  return createPlan(add => {
    const { config, root } = loadConfig(cwd, { requireRepository: true });
    const { host, owner, repositoryName, stale, labelsFile } = config.github;
    if (stale.enabled && config.capabilities && !config.capabilities.githubFiles) {
      add("local", "manual", `Verify and sync "${staleLabel.name}" before enabling inactivity management`, {
        reason: "Label generation is disabled",
      });
    }
    for (const entry of readdirSync(templates, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const name = relative(templates, join(entry.parentPath, entry.name));
      const path = name.split(sep).join("/");
      const disabled = name === staleWorkflow ? !stale.enabled :
        config.capabilities && !includesTemplate(path, config.capabilities);
      if (disabled) {
        if (!path.startsWith("workflows/") && path !== "dependabot.yml") continue;
        // A pre-existing scheduled workflow can still run after generation is disabled.
        const resource = ".github/" + path;
        try {
          if (inspect(root, join(".github", name))) {
            add("local", "preserve", resource, {
              reason: "Generation is disabled. Review this workflow in GitHub Actions if it should stop running",
            });
          }
        } catch (error) {
          add("local", "manual", resource, { reason: error.message });
        }
        continue;
      }
      const detail = name === staleWorkflow ? describeStalePolicy(stale) : undefined;
      const preserved = planFile(add, root, join(".github", name), render(name, config), force, detail);
      if (name === "labels.yml" && stale.enabled) adviseLabelSync(add, labelsFile, preserved);
      if (name === staleWorkflow && preserved) {
        add("local", "manual", ".github/workflows/stale.yml", {
          reason: "Review existing inactivity settings, labels and closure windows before enabling",
        });
      }
    }
    return { target: `${host}/${owner}/${repositoryName}`, root, scopes: ["local"] };
  });
}

export const initializationOptions = { force: { type: "boolean" }, "dry-run": { type: "boolean" } };

export async function initializeGitHub(args) {
  const { values } = parseOptions(args, initializationOptions);
  return runPlan(planInitialization({ force: values.force }), values["dry-run"]);
}
