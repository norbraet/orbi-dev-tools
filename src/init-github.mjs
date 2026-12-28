import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseOptions } from "./arguments.mjs";
import { loadConfig } from "./config.mjs";
import { renderProject } from "./github-project.mjs";
import { createPlan } from "./plan.mjs";
import { runPlan } from "./plan-execution.mjs";

const templates = fileURLToPath(new URL("../templates/github/", import.meta.url));

function render(name, { github, branches }) {
  const template = readFileSync(join(templates, name), "utf8");
  if (name === "project.yml") return renderProject(template, github.projectName);
  const replacements = {
    HOST: github.host,
    OWNER: github.owner,
    INTEGRATION_BRANCH: branches.integration,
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

function planFile(add, root, name, content, force) {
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
  } else {
    add("local", before ? "update" : "create", resource, {
      state,
      reason: before ? "Replace existing content" : undefined,
      apply() {
        const current = inspect(root, name);
        if (before ? !current || !before.equals(current) : current !== null) {
          throw new Error("File changed after planning");
        }
        const path = join(root, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content, { flag: before ? "w" : "wx" });
      },
    });
  }
}

export function planInitialization({ cwd = process.cwd(), force = false } = {}) {
  return createPlan(add => {
    const { config, root } = loadConfig(cwd, { requireRepository: true });
    const { host, owner, repositoryName } = config.github;
    for (const entry of readdirSync(templates, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const name = relative(templates, join(entry.parentPath, entry.name));
      planFile(add, root, join(".github", name), render(name, config), force);
    }
    return { target: `${host}/${owner}/${repositoryName} (${root})`, scopes: ["local"] };
  });
}

export async function initializeGitHub(args) {
  const { values } = parseOptions(args, { force: { type: "boolean" }, "dry-run": { type: "boolean" } });
  return runPlan(planInitialization({ force: values.force }), values["dry-run"]);
}
