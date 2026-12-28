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
  if (matches.length > 1) throw new Error(`Ambiguous ruleset: ${payload.name}.`);
  const existing = matches[0];
  if (existing && (
    existing.source_type !== "Repository" || existing.target !== "branch" ||
    existing.source?.toLowerCase() !== client.repo.toLowerCase() || !Number.isInteger(existing.id)
  )) {
    throw new Error(`Cannot update inherited or unrelated ruleset: ${payload.name}.`);
  }
  const method = existing ? "PUT" : "POST";
  const path = existing ? `/rulesets/${existing.id}` : "/rulesets";
  if (existing) preserveRules(client.api(`repos/${client.repo}${path}`), payload);
  add(`${method} ${path} ${JSON.stringify(payload, null, 2)}`, () => client.write(method, path, payload));
}

function prepareBranches(client, { integration, release }, scopes, add) {
  // A failed request (including a masked permission error) is never evidence
  // that a branch is missing. Only create after a successful full listing.
  const branches = client.list("branches?per_page=100");
  if (!branches.some(branch => branch.name === integration)) {
    if (!scopes.has("branches")) {
      throw new Error(`Missing branch ${integration}. Select branches to create it first.`);
    }
    const sha = branches.find(branch => branch.name === release)?.commit?.sha;
    if (!sha) throw new Error(`Missing release branch or commit: ${release}.`);
    add(`Create ${integration} from ${release} (${sha})`, () =>
      client.write("POST", "/git/refs", { ref: `refs/heads/${integration}`, sha }));
  }
  if (scopes.has("default-branch") && client.view.defaultBranchRef?.name !== integration) {
    add(`Set default branch to ${integration}`, () =>
      client.write("PATCH", "", { default_branch: integration }));
  }
}

function prepareWorkflowPermissions(client, scopes, add) {
  const path = "/actions/permissions/workflow";
  const current = client.api(`repos/${client.repo}${path}`);
  if (!["read", "write"].includes(current?.default_workflow_permissions) ||
      typeof current.can_approve_pull_request_reviews !== "boolean") {
    throw new Error("Cannot verify current GitHub Actions permissions.");
  }
  const changes = {};
  if (scopes.has("workflow-write") && current.default_workflow_permissions !== "write") {
    changes.default_workflow_permissions = "write";
  }
  if (scopes.has("workflow-approvals") && !current.can_approve_pull_request_reviews) {
    changes.can_approve_pull_request_reviews = true;
  }
  if (Object.keys(changes).length) {
    add(`Change Actions permissions: ${JSON.stringify(changes)}`, () => client.write("PUT", path, changes));
  }
}

export function preparePolicies(client, config, scopes, add) {
  if (scopes.has("discussions") && !client.view.hasDiscussionsEnabled) {
    add("Enable Discussions", () => client.write("PATCH", "", { has_discussions: true }));
  }
  if (scopes.has("branches") || scopes.has("default-branch")) {
    prepareBranches(client, config.branches, scopes, add);
  }
  if (scopes.has("rulesets")) prepareRuleset(client, config, add);
  if (scopes.has("workflow-write") || scopes.has("workflow-approvals")) {
    prepareWorkflowPermissions(client, scopes, add);
  }
}
