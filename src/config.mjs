import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { resolveStale, validateConfig, validateFields } from "./config-validation.mjs";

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

export function resolveConfig(override, options) {
  validateFields("", override, defaultConfig);
  const config = {};
  for (const [section, defaults] of Object.entries(defaultConfig)) {
    const settings = Object.hasOwn(override, section) ? override[section] : {};
    validateFields(section, settings, defaults);
    config[section] = { ...defaults, ...settings };
  }
  config.github.stale = resolveStale(config.github.stale, defaultConfig.github.stale);
  validateConfig(config, options);
  return config;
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
        throw new Error(`Cannot read ${file}: ${error.message}`, { cause: error });
      }
      try {
        return { root: directory, config: resolveConfig(override, options) };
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
      return { root: start, config: defaultConfig };
    }
    directory = parent;
  }
}
