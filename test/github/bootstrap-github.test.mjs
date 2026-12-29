import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { executeInvocation, printResult } from "../../src/cli/cli-result.mjs";
import { problem } from "../../src/diagnostics.mjs";
import { applyPlan } from "../../src/planning/plan-execution.mjs";
import { planBootstrap } from "../../src/github/bootstrap-github.mjs";
import { bootstrapScopes } from "../../src/config/config-schema.mjs";
import { renderProject } from "../../src/github/github-project.mjs";

const template = name => readFileSync(new URL(`../../templates/github/${name}.yml`, import.meta.url), "utf8");
const repo = "example/repository";
const project = { title: "Example Delivery", id: "project-id", viewerCanUpdate: true };
const connection = (nodes, endCursor = null) => ({ nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } });

function fixture(t, github = {}, files = []) {
  const root = mkdtempSync(join(tmpdir(), "orbi bootstrap-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const key of ["GH_REPO", "GH_HOST", "ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS"]) {
    const original = process.env[key];
    delete process.env[key];
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  writeFileSync(join(root, ".orbi-dev-tools.json"), JSON.stringify({
    github: { owner: "example", repositoryName: "repository", ...github },
  }));
  mkdirSync(join(root, ".github"));
  const file = (name, value) => writeFileSync(join(root, ".github", name + ".yml"), value);
  for (const name of files) {
    const content = name === "project" ? renderProject(template(name), project.title) : template(name);
    file(name, content.replace(/\r?\n/g, "\r\n"));
  }

  const host = github.host || "github.com";
  const state = {
    origin: `git@${host}:${repo}.git`,
    view: { url: `https://${host}/${repo}`, nameWithOwner: repo, id: "repo-id",
      defaultBranchRef: { name: "main" }, hasDiscussionsEnabled: false },
    branches: [[{ name: "main", commit: { sha: "release-sha" } }]],
    labels: [[]], milestones: [[]], projects: [connection([])],
    permissions: { default_workflow_permissions: "read", can_approve_pull_request_reviews: false },
    details: { fields: connection([]), repositories: connection([]) },
  };
  const writes = [];
  const calls = [];
  const output = [];
  const stderr = [];
  t.mock.method(console, "log", (...parts) => output.push(parts.join(" ")));
  t.mock.method(console, "error", (...parts) => stderr.push(parts.join(" ")));

  function execute(command, args, { env, input }) {
    calls.push([command, ...args]);
    if (command === "git") {
      assert.deepEqual(args, ["remote", "get-url", "origin"]);
      return state.origin;
    }
    assert.equal(command, "gh");
    if (args[0] === "repo") {
      assert.equal(env.GH_REPO, "");
      return JSON.stringify(state.view);
    }
    assert.equal(env.GH_HOST, host);
    assert.equal(env.GH_REPO, host + "/" + repo);
    if (args[0] === "label") {
      assert.equal(args[args.indexOf("--repo") + 1], host + "/" + repo);
      assert.equal(args.includes("--force"), false);
      if (state.rejectLabel === args[2]) throw problem("GITHUB_PERMISSION_DENIED", "GitHub denied access.");
      writes.push({ action: "label", args });
      return "";
    }
    assert.deepEqual(args.slice(0, 3), ["api", "--hostname", host]);
    const endpoint = args[3];
    const body = input && JSON.parse(input);
    if (endpoint === "graphql") {
      const { query, variables } = body;
      if (query.startsWith("query Projects(")) {
        assert.equal(variables.repo, "repo-id");
        const projectsV2 = state.projects[variables.after ?? 0];
        return JSON.stringify({ data: { node: { owner: { id: "owner-id", projectsV2 } } } });
      }
      if (query.startsWith("query ProjectFields(") || query.startsWith("query ProjectRepositories(")) {
        assert.equal(variables.id, project.id);
        return JSON.stringify({ data: { node: variables.after ? state.nextDetails : state.details } });
      }
      assert.match(query, /^mutation /);
      writes.push({ action: query.split(/[ (]/)[1], body: variables.input });
      return JSON.stringify({ data: { createProjectV2: { projectV2: { id: project.id } } } });
    }
    assert.ok(endpoint.startsWith("repos/" + repo));
    const path = endpoint.slice(("repos/" + repo).length);
    if (args.includes("--method")) {
      writes.push({ action: args[args.indexOf("--method") + 1], path, body });
      return "";
    }
    assert.equal(input, undefined);
    if (path === "/actions/permissions/workflow") return JSON.stringify(state.permissions);
    assert.deepEqual(args.slice(4), ["--paginate", "--slurp"]);
    const key = path.slice(1).split("?")[0];
    if (state.denied === key) throw problem("GITHUB_PERMISSION_DENIED", "GitHub denied access.");
    assert.ok(["branches", "milestones", "labels"].includes(key));
    return JSON.stringify(state[key]);
  }
  const plan = (...selected) => planBootstrap({ cwd: root, execute, selected });
  function invoke(args, expectedExit = 0) {
    const { response, exitCode } = executeInvocation(["bootstrap-github", ...args], { cwd: root, execute });
    assert.equal(exitCode, expectedExit, JSON.stringify(response.errors));
    printResult(response);
    return response;
  }
  function expectFailure(pattern, ...args) {
    assert.match(invoke(args, 1).errors[0].message, pattern);
  }
  return { state, file, writes, calls, output, stderr, plan, invoke, expectFailure, run: (...args) => invoke(args) };
}

test("defaults to labels alone and pins a verified SSH origin, API host and repository", t => {
  const f = fixture(t, { host: "git.example.org" }, ["labels"]);
  f.run();
  assert.ok(f.output[0].includes("git.example.org/example/repository"));
  assert.equal(f.writes.length, 13);
  assert.equal(f.calls.length, 19);
  assert.equal(f.calls[1].at(-1), "url,nameWithOwner,id");
  assert.ok(f.writes.every(write => write.action === "label"));
  assert.equal(f.writes[0].args[2], "status: needs-triage");
  assert.equal(f.writes[12].args[2], "area: devx-ci");
});

test("--only replaces configured scopes and ignores unrelated files and permissions", t => {
  const f = fixture(t, { bootstrap: bootstrapScopes }, ["labels"]);
  f.file("project", "invalid: [");
  f.state.origin = "https://github.com/Example/Repository.git";
  f.run("--only", "labels", "--dry-run");
  assert.equal(f.calls.length, 3);
  assert.equal(f.output.filter(line => line.includes("CREATE [labels]")).length, 13);
  assert.deepEqual(f.writes, []);
});

test("rejects a fork targeting upstream, mismatched hosts, missing identities and ambient overrides", t => {
  const f = fixture(t, {}, ["labels"]);
  const original = { ...f.state.view };
  for (const change of [{ url: "https://elsewhere.test/" + repo }, { url: null },
    { nameWithOwner: "other/repository" }, { nameWithOwner: null }]) {
    f.state.view = { ...original, ...change };
    f.expectFailure(/mismatch|Cannot verify/, "--dry-run");
    f.expectFailure(/mismatch|Cannot verify/);
  }
  f.state.view = original;
  f.state.origin = "https://secret@github.com/fork/repository.git";
  const { message } = f.invoke([], 1).errors[0];
  assert.match(message, /origin/);
  assert.doesNotMatch(message, /secret/);
  f.state.origin = original.url;
  process.env.GH_REPO = "other/repository";
  f.expectFailure(/GH_REPO/);
  delete process.env.GH_REPO;
  process.env.GH_HOST = "other.example";
  f.expectFailure(/GH_HOST/);
  assert.deepEqual(f.writes, []);
});

for (const [github, expected] of [
  [{ owner: undefined }, /github.owner/],
  [{ repositoryName: "your-repository-name" }, /github.repositoryName/],
  [{ host: "https://github.com" }, /github.host/],
  [{ bootstrap: ["labels", "unknown"] }, /github.bootstrap/],
  [{ requiredStatusChecks: ["CI"] }, /github.requiredStatusChecks: remove this setting/],
  [{ bootstrap: ["labels", "rulesets"] }, /github.bootstrap: remove the rulesets scope/],
]) {
  test("invalid bootstrap config stops before discovery " + expected, t => {
    const f = fixture(t, github);
    f.expectFailure(expected);
    assert.deepEqual(f.calls, []);
  });
}

test("legacy ruleset requests stop the entire run before discovery, including mixed scopes", t => {
  const f = fixture(t, {}, ["labels"]);
  for (const flags of [[], ["--dry-run"]]) {
    for (const scopes of ["rulesets", "labels,rulesets", "rulesets,workflow-write"]) {
      f.expectFailure(/--only: remove the rulesets scope/, "--only", scopes, ...flags);
    }
  }
  process.env.ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS = "[]";
  f.expectFailure(/Unset ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS/);
  assert.deepEqual(f.calls, []);
});

test("invalid inputs and unknown scopes stop before all reads and writes to GitHub", t => {
  const f = fixture(t, {}, ["labels", "project"]);
  for (const scope of ["labels,", "project,project", "workflow", "all"]) {
    f.expectFailure(/--only/, "--only", scope);
  }
  f.file("labels", "labels: [{}]");
  f.expectFailure(/labels\[0\].name/, "--only", "discussions,labels");
  f.file("project", template("project").replace("priority:", "unknown:"));
  f.expectFailure(/Unsupported field: fields\.unknown/, "--only", "discussions,project");
  f.expectFailure(/milestones.yml/, "--only", "discussions,milestones");
  assert.deepEqual(f.calls, []);
});

test("a late validation failure stops all selected resources before discovery", t => {
  const f = fixture(t, {}, ["labels", "milestones", "project"]);
  const scopes = "labels,milestones,project,discussions";
  f.file("project", template("project").replace("[XS, S, M, L, XL]", "[XS, XS]"));
  for (const flags of [[], ["--dry-run"]]) {
    f.expectFailure(/project\.yml: fields\.effort\[1\] duplicates/, "--only", scopes, ...flags);
  }
  f.file("milestones", "milestones: [{title: Ready, description: ok}, {title: Next}]");
  f.expectFailure(/milestones\.yml: milestones\[1\]\.description/, "--only", scopes);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.writes, []);
});

test("equivalent YAML produces identical previews, renames and Project mutations", t => {
  const f = fixture(t);
  f.state.milestones = [[{ number: 7, title: "Old" }]];
  const run = (milestones, project) => {
    f.file("milestones", milestones);
    f.file("project", project);
    const args = ["--only", "milestones,project"];
    f.run(...args, "--dry-run");
    assert.deepEqual(f.writes, []);
    const preview = f.output.splice(0);
    f.run(...args);
    f.output.length = 0;
    return { preview, writes: f.writes.splice(0) };
  };
  const block = run(`milestones:
  - title: Ready
    description: 'Phase: #1'
    previous_title: Old
`.replaceAll("\n", "\r\n"), `title: Board
description: Delivery
readme: |-
  First
  Second
fields:
  priority:
    - High
    - Low
  area: []
views: [Board]
workflows: [Archive completed issues]
`);
  const flow = run(
    'milestones: [{title: "Ready", previous_title: "Old", description: "Phase: #1"}]',
    'title: "Board"\ndescription: Delivery\nreadme: "First\\nSecond"\nfields: {priority: [High, Low], area: []}\nviews: [Board]\nworkflows: [Archive completed issues]',
  );
  assert.deepEqual(block, flow);
  assert.ok(block.preview.includes("UPDATE [milestones] Ready — Rename from Old"));
  assert.deepEqual(block.writes[0], {
    action: "PATCH", path: "/milestones/7", body: { title: "Ready", description: "Phase: #1" },
  });
  assert.deepEqual(block.writes.map(write => write.action), ["PATCH", "Create", "Update", "Link", "Field"]);
  assert.deepEqual(block.writes.at(-1).body.singleSelectOptions.map(option => option.name), ["High", "Low"]);
});

test("empty lists skip synchronization without deleting existing resources", t => {
  const f = fixture(t);
  f.file("labels", "labels: []");
  f.file("milestones", "milestones: []");
  f.state.milestones = [[{ number: 3, title: "Keep" }]];
  f.run("--only", "labels,milestones");
  assert.deepEqual(f.writes, []);
  assert.equal(f.output.at(-1), "No changes required.");
});

test("all scopes preview and apply metadata, labels, fields, milestones and branches without ruleset access", t => {
  const f = fixture(t, { bootstrap: bootstrapScopes }, ["labels", "project", "milestones"]);
  f.run("--dry-run");
  assert.deepEqual(f.writes, []);
  assert.ok(f.output.some(line => line.includes("Priority") && line.includes("depends on creating Example Delivery")));
  assert.ok(f.output.some(line => line.includes("[default-branch] develop") && line.includes("depends on creating develop")));
  f.run();
  const write = action => f.writes.find(item => item.action === action).body;
  assert.deepEqual(write("Create"), { ownerId: "owner-id", title: project.title });
  assert.deepEqual(write("Link"), { projectId: project.id, repositoryId: "repo-id" });
  assert.deepEqual(write("Update"), {
    projectId: project.id, title: project.title,
    shortDescription: "Product and engineering delivery tracking.",
    readme: "Track outcomes, keep work small enough to review, and attach observable acceptance criteria.",
  });
  const fields = f.writes.filter(item => item.action === "Field");
  assert.deepEqual(fields.map(item => item.body.name), ["Delivery status", "Priority", "Effort"]);
  assert.deepEqual(fields[0].body.singleSelectOptions.map(option => option.name),
    ["Inbox", "Ready", "In progress", "In review", "Done"]);
  assert.deepEqual(f.writes.filter(item => item.path === "/milestones").map(item => item.body),
    parse(template("milestones")).milestones);
  assert.deepEqual(f.writes.find(item => item.path === "/git/refs").body,
    { ref: "refs/heads/develop", sha: "release-sha" });
  assert.ok(f.calls.every(call => !call.join(" ").includes("/rulesets")));
  assert.equal(f.writes.filter(item => item.action === "label").length, 13);
});

test("labels compare all pages and update only changed values", t => {
  const f = fixture(t);
  f.file("labels", `labels:
  - {name: ready, color: abcdef, description: ""}
  - {name: "team #1", color: aabbcc, description: New}
  - {name: next, color: abcdef, description: Ready}`);
  f.state.labels = [
    [{ name: "ready", color: "ABCDEF", description: null }],
    [{ name: "team #1", color: "aaaaaa", description: "Old" }],
  ];
  f.run("--dry-run");
  assert.deepEqual(f.writes, []);
  const preview = f.output.splice(0).filter(line => /^(SKIP|CREATE|UPDATE) /.test(line));
  assert.deepEqual(preview, [
    "SKIP [labels] ready", "UPDATE [labels] team #1 — Changed: color, description", "CREATE [labels] next",
  ]);
  f.run();
  assert.deepEqual(f.output.filter(line => /^(SKIP|CREATE|UPDATE) /.test(line)), preview);
  assert.equal(f.writes.length, 2);
  assert.deepEqual(f.writes[0], {
    action: "PATCH", path: "/labels/team%20%231",
    body: { name: "team #1", color: "aabbcc", description: "New" },
  });
  assert.equal(f.writes[1].args[2], "next");
});

test("reviewed plans reject a changed origin, repository ID, input or remote state", t => {
  const f = fixture(t, {}, ["labels"]);
  const plan = f.plan("discussions", "labels");
  const origin = f.state.origin;
  f.state.origin = "git@github.com:fork/repository.git";
  assert.throws(() => applyPlan(plan), /mismatch/);
  f.state.origin = origin;
  f.state.view.id = "recreated";
  assert.throws(() => applyPlan(plan), /changed/);
  f.state.view.id = "repo-id";
  f.state.labels = [[{ name: "status: ready", color: "dddddd", description: "Old" }]];
  const update = f.plan("discussions", "labels");
  f.state.labels[0][0].description = "Concurrent edit";
  assert.throws(() => applyPlan(update), /changed/);
  f.state.labels = [[]];
  f.file("labels", template("labels").replace("Awaiting initial review", "Needs review"));
  assert.throws(() => applyPlan(plan), /changed/);
  assert.deepEqual(f.writes, []);
});

test("partial failure stops later changes and a fresh plan skips earlier successes", t => {
  const f = fixture(t);
  f.file("labels", `labels:
  - {name: first, color: abcdef, description: First}
  - {name: second, color: abcdef, description: Second}
  - {name: third, color: abcdef, description: Third}`);
  f.state.rejectLabel = "second";
  const partial = f.invoke([], 4);
  assert.equal(partial.status, "partial");
  assert.equal(partial.errors[0].code, "GITHUB_PERMISSION_DENIED");
  assert.deepEqual(partial.result.completed, ["labels:1"]);
  assert.equal(partial.result.failed, "labels:2");
  assert.deepEqual(partial.result.pending, ["labels:3"]);
  assert.ok(f.output.includes("COMPLETED first"));
  assert.ok(f.stderr.includes("FAILED second"));
  assert.ok(f.stderr.includes("PENDING third"));
  assert.deepEqual(f.writes.map(write => write.args[2]), ["first"]);
  f.state.rejectLabel = null;
  f.state.labels[0].push({ name: "first", color: "abcdef", description: "First" });
  f.run();
  assert.deepEqual(f.writes.map(write => write.args[2]), ["first", "second", "third"]);
});

test("milestone conflicts block earlier unrelated operations", t => {
  const f = fixture(t);
  f.file("milestones", "milestones: [{title: New, previous_title: Old, description: Rename}]");
  f.state.milestones = [[{ number: 1, title: "Old" }, { number: 2, title: "New" }]];
  f.expectFailure(/conflicts/, "--only", "discussions,milestones", "--dry-run");
  assert.ok(f.output.some(line => line.includes("CONFLICT [milestones] New")));
  f.expectFailure(/conflicts/, "--only", "discussions,milestones");
  assert.deepEqual(f.writes, []);
});

test("a fully configured repository needs no writes across all scopes", t => {
  const f = fixture(t, { bootstrap: bootstrapScopes }, ["labels", "milestones", "project"]);
  f.run();
  f.state.labels = [parse(template("labels")).labels];
  f.state.milestones = [parse(template("milestones")).milestones];
  f.state.projects = [connection([project])];
  const metadata = f.writes.find(write => write.action === "Update").body;
  f.state.details = {
    ...metadata, repositories: connection([{ id: f.state.view.id }]),
    fields: connection(f.writes.filter(write => write.action === "Field").map(write => write.body)),
  };
  f.state.view.hasDiscussionsEnabled = true;
  f.state.view.defaultBranchRef.name = "develop";
  f.state.branches[0].push({ name: "develop" });
  f.state.permissions = { default_workflow_permissions: "write", can_approve_pull_request_reviews: true };
  f.writes.length = 0;
  f.output.length = 0;
  f.run();
  assert.deepEqual(f.writes, []);
  assert.ok(f.output.some(line => line.includes("MANUAL [project]")));
  assert.equal(f.output.at(-1), "No changes required.");
});

test("permission failures and missing branches cannot trigger unintended creation", t => {
  const f = fixture(t);
  f.state.denied = "branches";
  const denied = f.invoke(["--only", "discussions,branches"], 4);
  assert.equal(denied.errors[0].code, "GITHUB_PERMISSION_DENIED");
  assert.equal(denied.result.discoveryIncomplete, true);
  f.state.denied = null;
  f.expectFailure(/Missing branch/, "--only", "default-branch");
  f.state.branches = [[]];
  f.expectFailure(/Missing release branch/, "--only", "branches");
  assert.deepEqual(f.writes, []);
});

test("independent branch and default changes are repeatable", t => {
  const f = fixture(t);
  f.run("--only", "branches");
  f.state.branches.push([{ name: "develop" }]);
  f.run("--only", "default-branch");
  f.state.view.defaultBranchRef.name = "develop";
  f.run("--only", "branches,default-branch");
  assert.deepEqual(f.writes, [
    { action: "POST", path: "/git/refs", body: { ref: "refs/heads/develop", sha: "release-sha" } },
    { action: "PATCH", path: "", body: { default_branch: "develop" } },
  ]);
});

test("permission opt-ins preserve unrelated settings", t => {
  const f = fixture(t);
  f.run("--only", "discussions");
  f.run("--only", "workflow-write");
  f.run("--only", "workflow-approvals");
  f.state.permissions = { default_workflow_permissions: "write", can_approve_pull_request_reviews: true };
  f.run("--only", "workflow-write,workflow-approvals");
  assert.deepEqual(f.writes.map(item => item.body), [
    { has_discussions: true }, { default_workflow_permissions: "write" }, { can_approve_pull_request_reviews: true },
  ]);
});

test("ambiguous projects across pages and missing permissions stop all writes", t => {
  const f = fixture(t, {}, ["project"]);
  f.state.projects = [connection([project], "1"), connection([{ ...project, id: "other" }])];
  f.expectFailure(/Ambiguous project/, "--only", "discussions,project");
  f.state.projects = [connection([{ ...project, viewerCanUpdate: false }])];
  f.expectFailure(/permission/, "--only", "discussions,project");
  assert.deepEqual(f.writes, []);
});

test("existing projects and field options are preserved when updating milestones", t => {
  const f = fixture(t, {}, ["project", "milestones"]);
  f.state.projects = [connection([project])];
  f.state.details.fields = connection(["Delivery status", "Priority", "Effort"].map(name => ({ name })));
  f.state.details.repositories = connection([{ id: f.state.view.id }]);
  f.state.milestones = [parse(template("milestones")).milestones.map(({ title }, i) => ({ title, number: i + 1 }))];
  f.run("--only", "project,milestones");
  assert.equal(f.writes.length, 4);
  assert.equal(f.writes.filter(write => write.action === "PATCH").length, 3);
  assert.equal(f.writes.at(-1).action, "Update");
});

test("later pages prevent duplicate fields and links on repeat runs", t => {
  const f = fixture(t, {}, ["project"]);
  f.state.projects = [connection([], "1"), connection([project])];
  f.state.details.fields = connection([{ name: "Delivery status" }], "more-fields");
  f.state.details.repositories = connection([{ id: "another" }], "more-repos");
  const definition = parse(renderProject(template("project"), project.title));
  f.state.nextDetails = {
    readme: definition.readme, shortDescription: definition.description,
    fields: connection([{ name: "Priority" }, { name: "Effort" }]),
    repositories: connection([{ id: f.state.view.id }]),
  };
  f.run("--only", "project");
  assert.deepEqual(f.writes, []);
  f.state.details.fields.pageInfo.endCursor = null;
  const incomplete = f.invoke(["--only", "discussions,project"], 4);
  assert.match(incomplete.errors[0].message, /Incomplete/);
  assert.equal(incomplete.result.discoveryIncomplete, true);
  assert.deepEqual(f.writes, []);
});
