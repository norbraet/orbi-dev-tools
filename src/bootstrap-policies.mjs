function rulesetPayload({ integration, release }, checks) {
  const rules = [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: true,
      },
    },
  ];
  if (checks.length) {
    rules.push({
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: true,
        required_status_checks: checks.map(context => ({ context })),
      },
    });
  }
  return {
    name: `Protect ${release} and ${integration}`,
    target: "branch",
    enforcement: "active",
    conditions: {
      ref_name: { include: [release, integration].map(name => `refs/heads/${name}`), exclude: [] },
    },
    rules,
  };
}

function preserveRules(current, payload) {
  const refs = current?.conditions?.ref_name;
  const expected = payload.conditions.ref_name.include;
  if (current?.name !== payload.name || current.target !== "branch" ||
      refs?.include?.length !== expected.length || refs.exclude?.length !== 0 ||
      !expected.every(ref => refs.include.includes(ref)) || !Array.isArray(current.rules)) {
    throw new Error(`Refusing to replace ruleset with different or unverifiable targets: ${payload.name}.`);
  }
  // The ruleset PUT replaces the rule list. Retain unrelated protections and
  // existing review thresholds. Only the required checks are project-configured.
  const existing = current.rules.filter(rule => rule.type !== "required_status_checks");
  payload.rules = [
    ...existing.map(({ type, parameters }) => ({ type, parameters })),
    ...payload.rules.filter(rule => !existing.some(other => other.type === rule.type)),
  ];
}

function prepareRuleset(client, config, add) {
  const payload = rulesetPayload(config.branches, config.github.requiredStatusChecks);
  const matches = client.list("rulesets?per_page=100").filter(rule => rule.name === payload.name);
  if (matches.length > 1) return add("rulesets", "conflict", payload.name, { reason: "Ambiguous ruleset" });
  const existing = matches[0];
  if (existing && (
    existing.source_type !== "Repository" || existing.target !== "branch" ||
    existing.source?.toLowerCase() !== client.repo.toLowerCase() || !Number.isInteger(existing.id)
  )) {
    return add("rulesets", "conflict", payload.name, { reason: "Cannot update inherited or unrelated ruleset" });
  }
  const path = existing ? `/rulesets/${existing.id}` : "/rulesets";
  const current = existing && client.api(`repos/${client.repo}${path}`);
  if (existing) {
    preserveRules(current, payload);
    // Keep source restrictions for checks that are still required.
    const previous = current.rules.find(rule => rule.type === "required_status_checks")?.parameters;
    const required = payload.rules.find(rule => rule.type === "required_status_checks");
    const checks = previous?.required_status_checks ?? [];
    if (required && previous) {
      const desired = required.parameters.required_status_checks;
      required.parameters = {
        ...previous,
        ...required.parameters,
        required_status_checks: desired.flatMap(check => {
          const retained = checks.filter(old => old.context === check.context);
          return retained.length ? retained : [check];
        }),
      };
    }
    const checksMatch = required
      ? previous?.strict_required_status_checks_policy &&
        checks.every(check => config.github.requiredStatusChecks.includes(check.context)) &&
        config.github.requiredStatusChecks.every(name => checks.some(check => check.context === name))
      : !previous;
    if (current.enforcement === payload.enforcement && checksMatch &&
        current.rules.length === payload.rules.length) {
      add("rulesets", "skip", payload.name, { state: existing.id });
      return;
    }
  }
  add("rulesets", existing ? "update" : "create", payload.name, {
    state: [path, current, payload],
    reason: JSON.stringify(payload, null, 2),
    apply: () => client.write(existing ? "PUT" : "POST", path, payload),
  });
}

function prepareBranches(client, { integration, release }, scopes, add) {
  const branches = client.list("branches?per_page=100");
  const dependsOn = [];
  if (!branches.some(branch => branch.name === integration)) {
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
  if (scopes.has("rulesets")) prepareRuleset(client, config, add);
  if (scopes.has("workflow-write") || scopes.has("workflow-approvals")) {
    prepareWorkflowPermissions(client, scopes, add);
  }
}
