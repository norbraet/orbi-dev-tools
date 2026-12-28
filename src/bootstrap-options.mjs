export const bootstrapScopes = [
  "labels", "milestones", "project", "discussions", "branches", "default-branch",
  "rulesets", "workflow-write", "workflow-approvals",
];

export function validateScopes(scopes, field = "github.bootstrap") {
  if (
    !Array.isArray(scopes) || scopes.length === 0 ||
    scopes.some(scope => !bootstrapScopes.includes(scope)) ||
    new Set(scopes).size !== scopes.length
  ) {
    throw new Error(`Invalid ${field}: select unique scopes from ${bootstrapScopes.join(", ")}.`);
  }
}
