import { win32 } from "node:path";
import { validateScopes } from "./bootstrap-options.mjs";

function invalid(field, expected) {
  throw new Error(`Invalid ${field}: ${expected}.`);
}

function text(field, value) {
  if (
    typeof value !== "string" || !value || value.trim() !== value ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  ) {
    invalid(field, "use a nonempty single line without surrounding whitespace");
  }
}

function list(field, values, validate = text) {
  if (!Array.isArray(values)) invalid(field, "use an array of strings");
  const seen = new Set();
  for (const [index, value] of values.entries()) {
    const item = `${field}[${index}]`;
    validate(item, value);
    if (seen.has(value)) invalid(item, "remove the duplicate entry");
    seen.add(value);
  }
}

// Check branch shorthand locally, including for commands that do not need Git.
// Double quotes would also break the generated workflow strings.
export function validateBranch(field, value) {
  text(field, value);
  if (
    value === "@" || value === "HEAD" || value.startsWith("-") ||
    value.endsWith(".") || value.includes("..") || value.includes("@{") ||
    /[ "~^:?*\\]/.test(value) || value.includes("[") ||
    value.split("/").some(part => !part || part.startsWith(".") || part.endsWith(".lock"))
  ) {
    invalid(field, "use a branch name such as main or release/stable");
  }
}

function filePath(field, value) {
  text(field, value);
  const parts = value.split(/[\\/]/);
  if (win32.parse(value).root || parts.includes("..") || ["", "."].includes(parts.at(-1))) {
    invalid(field, "use a project-relative file path without '..'");
  }
}

export function validateFields(field, value, defaults) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    invalid(field || "configuration", "use a JSON object");
  }
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(defaults, key)) {
      const location = field ? `${field}.${key}` : key;
      if (location === "github.requiredStatusChecks") {
        invalid(location, "remove this setting and any rulesets scope from github.bootstrap. " +
          "Manage required checks in GitHub Settings → Rules");
      }
      invalid(location, `unknown setting, choose from ${Object.keys(defaults).join(", ")}`);
    }
  }
}

export function resolveStale(settings, defaults) {
  validateFields("github.stale", settings, defaults);
  const stale = { ...defaults, ...settings };
  if (typeof stale.enabled !== "boolean") invalid("github.stale.enabled", "use true or false");
  for (const key of ["issues", "pullRequests"]) {
    const path = "github.stale." + key;
    validateFields(path, stale[key], defaults[key]);
    const policy = { ...defaults[key], ...stale[key] };
    for (const field of ["daysBeforeStale", "daysBeforeClose"]) {
      const days = policy[field];
      if (!Number.isSafeInteger(days) || (days !== -1 && days < 1)) {
        invalid(path + "." + field, "use a positive whole number of days or -1 to disable");
      }
    }
    if (policy.daysBeforeStale === -1 && policy.daysBeforeClose !== -1) {
      invalid(path + ".daysBeforeClose", "disable closure when inactivity tracking is off");
    }
    if (typeof policy.notify !== "boolean") invalid(path + ".notify", "use true or false");
    stale[key] = policy;
  }
  const names = new Set();
  list("github.stale.exemptLabels", stale.exemptLabels, (path, label) => {
    text(path, label);
    if (label.includes(",") || label.includes("${{")) {
      invalid(path, "use a literal label without commas or workflow expressions");
    }
    const name = label.toLowerCase();
    if (names.has(name)) invalid(path, "remove the duplicate label");
    if (name === "attention: stale") invalid(path, "do not exempt the inactivity marker");
    names.add(name);
  });
  return stale;
}

function validateBranches({ integration, release, protected: protectedBranches }) {
  validateBranch("branches.integration", integration);
  validateBranch("branches.release", release);
  if (integration === release || integration.startsWith(`${release}/`) || release.startsWith(`${integration}/`)) {
    invalid("branches.integration", "choose distinct, non-overlapping names for branches.integration and branches.release");
  }
  list("branches.protected", protectedBranches, validateBranch);
}

export function validateConfig({ branches, commits, pullRequests, github }, { requireRepository = false } = {}) {
  validateBranches(branches);
  list("commits.allowedTypes", commits.allowedTypes, (field, value) => {
    text(field, value);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._+-]*$/.test(value)) {
      invalid(field, "use a commit type such as feat or build-tools");
    }
  });
  if (!commits.allowedTypes.length) invalid("commits.allowedTypes", "include at least one commit type");

  filePath("pullRequests.template", pullRequests.template);
  if (typeof pullRequests.requireIssueBranchPrefix !== "boolean") {
    invalid("pullRequests.requireIssueBranchPrefix", "use true or false");
  }
  for (const key of ["labelsFile", "milestonesFile", "projectFile"]) {
    filePath(`github.${key}`, github[key]);
  }
  validateScopes(github.bootstrap);
  text("github.host", github.host);
  if (github.host.length > 253 || github.host.split(".").some(
    part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part),
  )) {
    invalid("github.host", "set a hostname such as github.com without a protocol or path");
  }

  const { owner, repositoryName, projectName } = github;
  if (requireRepository || owner !== undefined) {
    if (typeof owner !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(owner) ||
        owner.toLowerCase() === "your-github-user-or-organization") {
      invalid("github.owner", "set your GitHub user or organization login without @");
    }
  }
  if (requireRepository || repositoryName !== undefined) {
    if (typeof repositoryName !== "string" || !/^[a-z0-9_.-]+$/i.test(repositoryName) ||
        [".", "..", "your-repository-name", "repository-name"].includes(repositoryName.toLowerCase())) {
      invalid("github.repositoryName", "set the repository name without the owner or URL");
    }
  }
  if (projectName !== undefined) {
    text("github.projectName", projectName);
    if (projectName === "Your Project Delivery") {
      invalid("github.projectName", "replace the example project title or omit the setting");
    }
  }
}
