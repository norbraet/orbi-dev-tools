import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { validateBranch, validateConfig, validateFields } from "./config-validation.mjs";
import { validateScopes } from "./bootstrap-options.mjs";
import { validateCapabilities } from "./capabilities.mjs";

export const defaultConfig = Object.freeze({
  branches: {
    integration: "develop",
    release: "main",
    protected: ["main", "master", "develop"],
  },
  commits: {
    allowedTypes: [
      "feat",
      "fix",
      "deps",
      "docs",
      "refactor",
      "perf",
      "test",
      "chore",
      "build",
      "ci",
      "style",
      "revert",
    ],
  },
  pullRequests: {
    template: ".github/PULL_REQUEST_TEMPLATE.md",
    requireIssueBranchPrefix: true,
  },
  github: {
    host: "github.com",
    bootstrap: ["labels"],
    stale: {
      enabled: false,
      issues: { daysBeforeStale: 90, daysBeforeClose: -1, notify: true },
      pullRequests: { daysBeforeStale: 30, daysBeforeClose: -1, notify: true },
      exemptLabels: ["priority: critical", "status: blocked", "status: in-progress"],
    },
    labelsFile: ".github/labels.yml",
    milestonesFile: ".github/milestones.yml",
    projectFile: ".github/project.yml",
    owner: undefined,
    projectName: undefined,
    repositoryName: undefined,
  },
});

const profiles = {
  minimal: { branches: { strategy: "single" }, capabilities: { githubFiles: false } },
  solo: { branches: { strategy: "promotion" }, capabilities: { githubFiles: true } },
};

const versionOne = {
  ...defaultConfig,
  schemaVersion: 1,
  profile: "minimal",
  branches: { ...defaultConfig.branches, strategy: "single" },
  github: { ...defaultConfig.github, bootstrap: [] },
  capabilities: { githubFiles: false, workflows: [] },
};

// Walk the known shape, so an invalid section cannot replace a whole subtree.
// Arrays are values, including an explicit empty array.
function merge(defaults, preset, project, origins, prefix = "") {
  validateFields(prefix, project, defaults);
  const result = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const path = prefix ? prefix + "." + key : key;
    const explicit = Object.hasOwn(project, key);
    if (fallback && typeof fallback === "object" && !Array.isArray(fallback)) {
      result[key] = merge(fallback, preset[key] ?? {}, explicit ? project[key] : {}, origins, path);
    } else {
      const inherited = Object.hasOwn(preset, key);
      origins[path] = explicit ? "project" : inherited ? "profile" : "default";
      result[key] = structuredClone(explicit ? project[key] : inherited ? preset[key] : fallback);
    }
  }
  return result;
}

function resolveSettings(project, options) {
  const version = project?.schemaVersion;
  if (version !== undefined && version !== 1) {
    throw new Error("Invalid schemaVersion: use integer 1 after migrating the file or install a compatible CLI.");
  }
  if (!version && (project?.profile !== undefined || project?.capabilities !== undefined ||
      project?.branches?.strategy !== undefined)) {
    throw new Error("Invalid schemaVersion: add schemaVersion 1 to use profile, capabilities or branches.strategy.");
  }
  const profile = project?.profile === undefined ? "minimal" : project.profile;
  if (typeof profile !== "string" || !Object.hasOwn(profiles, profile)) {
    throw new Error("Invalid profile: select minimal or solo.");
  }
  const origins = {};
  const config = merge(version ? versionOne : defaultConfig, version ? profiles[profile] : {}, project, origins);
  if (version === 1) {
    const branches = config.branches;
    if (!["single", "promotion"].includes(branches.strategy)) {
      throw new Error("Invalid branches.strategy: choose single or promotion.");
    }
    if (branches.strategy === "single") {
      if (project.branches?.integration !== undefined) {
        throw new Error("Invalid branches.integration: omit it for single or select promotion.");
      }
      branches.integration = branches.release;
      origins["branches.integration"] = "derived from branches.release";
    }
    if (project.branches?.protected === undefined) {
      branches.protected = [...new Set([branches.release, branches.integration])];
      origins["branches.protected"] = "derived from branch targets";
    }
  }
  // Validate the persisted settings even if an invocation overrides them.
  validateConfig(config, options);
  if (version) validateCapabilities(config);
  if (options.selected !== undefined) {
    validateScopes(options.selected, "--only");
    config.github.bootstrap = [...options.selected];
    origins["github.bootstrap"] = "flag --only";
    if (version) validateCapabilities(config);
  }
  if (options.base !== undefined) validateBranch("--base", options.base);
  return { config, origins, base: options.base ?? config.branches.integration };
}

export function resolveConfig(override, options = {}) {
  return resolveSettings(override, options).config;
}

export function loadConfig(startDirectory = process.cwd(), options = {}) {
  const start = resolve(startDirectory);
  let directory = start;
  while (true) {
    const file = resolve(directory, ".orbi-dev-tools.json");
    if (existsSync(file)) {
      let override;
      try {
        override = JSON.parse(readFileSync(file, "utf8"));
      } catch (error) {
        const reason = error instanceof SyntaxError ? "invalid JSON, check the file syntax" : error.message;
        throw new Error(`Cannot read ${file}: ${reason}`, { cause: error });
      }
      try {
        return { root: directory, ...resolveSettings(override, options) };
      } catch (error) {
        throw new Error(`${file}: ${error.message}`, { cause: error });
      }
    }
    const parent = dirname(directory);
    if (parent === directory) {
      if (options.requireRepository) {
        throw new Error(
          `Create ${resolve(start, ".orbi-dev-tools.json")} with github.owner and github.repositoryName before running this command.`,
        );
      }
      return { root: start, ...resolveSettings({}, options) };
    }
    directory = parent;
  }
}
