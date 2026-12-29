// Only explicitly registered automation is eligible for versioned projects.
// Inactivity has its own existing policy switch.
export const workflows = {
  ci: { file: "workflows/ci.yml", effect: "Runs mise setup and check tasks on PRs and branch pushes." },
  labeler: { file: "workflows/labeler.yml", effect: "Writes PR labels using labeler.yml." },
  "pr-title": { file: "workflows/pr-title.yml", effect: "Checks PR titles using mise setup and pnpm." },
  "release-please": {
    file: "workflows/release-please.yml",
    effect: "Can create PRs and releases on push. Requires release configuration and RELEASE_PLEASE_TOKEN.",
  },
  dependabot: { file: "dependabot.yml", effect: "May open monthly GitHub Actions update PRs." },
};

export function validateCapabilities({ branches, capabilities, github }) {
  const selected = capabilities.workflows;
  if (selected.includes("labeler") && !capabilities.githubFiles) {
    throw new Error("Invalid capabilities.workflows: labeler needs capabilities.githubFiles for labeler.yml.");
  }
  if (branches.strategy === "single" && github.bootstrap.includes("branches")) {
    throw new Error("Invalid github.bootstrap: remove branches for single or select promotion.");
  }
}

export function includesTemplate(path, capabilities) {
  if (path.startsWith("workflows/") || path === "dependabot.yml") {
    return capabilities.workflows.some(name => workflows[name].file === path);
  }
  return capabilities.githubFiles;
}
