import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { validateBranch, validateConfig } from "./config-validation.mjs";
import { defaultProfile, validateStructure, validateScopes } from "./config-schema.mjs";
import { validateCapabilities } from "./capabilities.mjs";
import { problem } from "./diagnostics.mjs";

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
  profile: defaultProfile,
  branches: { ...defaultConfig.branches, strategy: "single" },
  github: { ...defaultConfig.github, bootstrap: [] },
  capabilities: { githubFiles: false, workflows: [] },
};

// Walk the known shape, so an invalid section cannot replace a whole subtree.
// Arrays are values, including an explicit empty array.
function merge(defaults, preset, project, origins, prefix = "") {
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
  validateStructure(project);
  const version = project?.schemaVersion;
  const profile = project.profile ?? versionOne.profile;
  const origins = {};
  const config = merge(version ? versionOne : defaultConfig, version ? profiles[profile] : {}, project, origins);
  if (version === 1) {
    const branches = config.branches;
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
    try {
      validateScopes(options.selected, "--only");
    } catch (error) {
      throw problem("USAGE_INVALID", error.message, "--only");
    }
    config.github.bootstrap = [...options.selected];
    origins["github.bootstrap"] = "flag --only";
    if (version) validateCapabilities(config);
  }
  if (options.base !== undefined) {
    try {
      validateBranch("--base", options.base);
    } catch (error) {
      throw problem("USAGE_INVALID", error.message, "--base");
    }
  }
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
        throw problem("CONFIG_INVALID", `Cannot read ${file}: ${reason}`);
      }
      try {
        return { root: directory, ...resolveSettings(override, options) };
      } catch (error) {
        if (error.publicCode) throw error;
        const field = /^Invalid ([\w.[\]-]+):/.exec(error.message)?.[1];
        const code = field === "schemaVersion" && override?.schemaVersion !== undefined
          ? "CONFIG_VERSION_UNSUPPORTED" : "CONFIG_INVALID";
        throw problem(code, `${file}: ${error.message}`, field);
      }
    }
    const parent = dirname(directory);
    if (parent === directory) {
      if (options.requireRepository) {
        throw problem("INPUT_REQUIRED",
          `Create ${resolve(start, ".orbi-dev-tools.json")} with github.owner and github.repositoryName before running this command.`,
        );
      }
      return { root: start, ...resolveSettings({}, options) };
    }
    directory = parent;
  }
}
