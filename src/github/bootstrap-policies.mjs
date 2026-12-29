function prepareBranches(client, { integration, release, strategy }, scopes, add) {
  const branches = client.list("branches?per_page=100");
  const dependsOn = [];
  if (!branches.some(branch => branch.name === integration)) {
    if (strategy === "single") throw new Error(`Missing release branch ${release}. Verify branches.release on the target.`);
    if (!scopes.has("branches")) {
      throw new Error(`Missing branch ${integration}. Select branches to create it first.`);
    }
    const sha = branches.find(branch => branch.name === release)?.commit?.sha;
    if (!sha) throw new Error(`Missing release branch or commit: ${release}.`);
    dependsOn.push(add("branches", "create", integration, {
      reason: `From ${release} (${sha})`,
      apply: () => client.write("POST", "/git/refs", { ref: `refs/heads/${integration}`, sha }),
    }));
  } else if (scopes.has("branches")) {
    add("branches", "skip", integration);
  }
  if (scopes.has("default-branch")) {
    if (client.view.defaultBranchRef.name === integration) {
      add("default-branch", "skip", integration);
    } else {
      add("default-branch", "update", integration, {
        reason: "Replace " + client.view.defaultBranchRef.name,
        dependsOn,
        apply: () => client.write("PATCH", "", { default_branch: integration }),
      });
    }
  }
}

function prepareWorkflowPermissions(client, scopes, add) {
  const path = "/actions/permissions/workflow";
  const current = client.api(`repos/${client.repo}${path}`);
  if (!["read", "write"].includes(current?.default_workflow_permissions) ||
      typeof current.can_approve_pull_request_reviews !== "boolean") {
    throw new Error("Cannot verify current GitHub Actions permissions.");
  }
  for (const [scope, key, value] of [
    ["workflow-write", "default_workflow_permissions", "write"],
    ["workflow-approvals", "can_approve_pull_request_reviews", true],
  ]) {
    if (!scopes.has(scope)) continue;
    if (current[key] === value) {
      add(scope, "skip", key);
    } else {
      add(scope, "update", key, {
        reason: `${current[key]} to ${value}`,
        apply: () => client.write("PUT", path, { [key]: value }),
      });
    }
  }
}

export function preparePolicies(client, config, scopes, add) {
  if (scopes.has("discussions")) {
    if (client.view.hasDiscussionsEnabled) add("discussions", "skip", "Discussions enabled");
    else add("discussions", "update", "Enable Discussions", {
      apply: () => client.write("PATCH", "", { has_discussions: true }),
    });
  }
  if (scopes.has("branches") || scopes.has("default-branch")) {
    prepareBranches(client, config.branches, scopes, add);
  }
  if (scopes.has("workflow-write") || scopes.has("workflow-approvals")) {
    prepareWorkflowPermissions(client, scopes, add);
  }
}
