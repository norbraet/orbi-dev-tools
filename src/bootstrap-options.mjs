export const bootstrapScopes = [
  "labels", "milestones", "project", "discussions", "branches", "default-branch",
  "workflow-write", "workflow-approvals",
];

export function validateScopes(scopes, field = "github.bootstrap") {
  if (Array.isArray(scopes) && scopes.includes("rulesets")) {
    throw new Error(`Invalid ${field}: remove the rulesets scope. Manage branch rules in GitHub Settings → Rules. ` +
      "If rulesets was your only scope, skip bootstrap or explicitly choose another scope.");
  }
  if (
    !Array.isArray(scopes) || scopes.length === 0 ||
    scopes.some(scope => !bootstrapScopes.includes(scope)) ||
    new Set(scopes).size !== scopes.length
  ) {
    throw new Error(`Invalid ${field}: select unique scopes from ${bootstrapScopes.join(", ")}.`);
  }
}
