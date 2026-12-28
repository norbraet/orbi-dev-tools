import { win32 } from "node:path";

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
  const parts = value.split(/[\\/]/);
  if (win32.parse(value).root || parts.includes("..") || ["", "."].includes(parts.at(-1))) {
    invalid(field, "use a project-relative file path without '..'");
  }
}

function validateStale(stale) {
  for (const key of ["issues", "pullRequests"]) {
    const path = "github.stale." + key;
    const policy = stale[key];
    if (policy.daysBeforeStale === -1 && policy.daysBeforeClose !== -1) {
      invalid(path + ".daysBeforeClose", "disable closure when inactivity tracking is off");
    }
  }
  const names = new Set();
  stale.exemptLabels.forEach((label, index) => {
    const path = `github.stale.exemptLabels[${index}]`;
    if (label.includes(",") || label.includes("${{")) {
      invalid(path, "use a literal label without commas or workflow expressions");
    }
    const name = label.toLowerCase();
    if (names.has(name)) invalid(path, "remove the duplicate label");
    if (name === "attention: stale") invalid(path, "do not exempt the inactivity marker");
    names.add(name);
  });
}

function validateBranches({ integration, release, protected: protectedBranches, strategy }) {
  validateBranch("branches.release", release);
  validateBranch("branches.integration", integration);
  if (strategy !== "single" &&
      (integration === release || integration.startsWith(`${release}/`) || release.startsWith(`${integration}/`))) {
    invalid("branches.integration", "choose distinct, non-overlapping names for branches.integration and branches.release");
  }
  protectedBranches.forEach((branch, index) => validateBranch(`branches.protected[${index}]`, branch));
}

export function validateConfig({ branches, pullRequests, github }, { requireRepository = false } = {}) {
  validateBranches(branches);
  validateStale(github.stale);
  filePath("pullRequests.template", pullRequests.template);
  for (const key of ["labelsFile", "milestonesFile", "projectFile"]) {
    filePath(`github.${key}`, github[key]);
  }
  if (github.host.length > 253 || github.host.split(".").some(
    part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part),
  )) {
    invalid("github.host", "set a hostname such as github.com without a protocol or path");
  }

  const { owner, repositoryName, projectName } = github;
  if ((requireRepository && owner === undefined) || owner?.toLowerCase() === "your-github-user-or-organization") {
    invalid("github.owner", "set your GitHub user or organization login without @");
  }
  if ((requireRepository && repositoryName === undefined) ||
      [".", "..", "your-repository-name", "repository-name"].includes(repositoryName?.toLowerCase())) {
    invalid("github.repositoryName", "set the repository name without the owner or URL");
  }
  if (projectName === "Your Project Delivery") {
    invalid("github.projectName", "replace the example project title or omit the setting");
  }
}
