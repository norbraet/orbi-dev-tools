import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import { workflows } from "../../src/config/capabilities.mjs";
import { loadConfig, resolveConfig } from "../../src/config/config.mjs";
import { planInitialization } from "../../src/github/init-github.mjs";
import { applyPlan } from "../../src/planning/plan-execution.mjs";

const cli = fileURLToPath(new URL("../../bin/orbi-dev-tools.mjs", import.meta.url));
const examples = fileURLToPath(new URL("../../templates/config/", import.meta.url));
const identity = { owner: "example", repositoryName: "demo" };

function fixture(t, project) {
  const cwd = mkdtempSync(join(tmpdir(), "orbi-v1-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const file = join(cwd, ".orbi-dev-tools.json");
  function write(data) {
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...data }));
  }
  write(project);
  return {
    cwd, file, write,
    run: (...args) => spawnSync(process.execPath, [cli, ...args], {
      cwd, encoding: "utf8", env: { PATH: "", GH_TOKEN: "ghp_private_value" },
    }),
  };
}

test("packaged schema and resolver accept both examples and agree on supported selections", () => {
  const schema = JSON.parse(readFileSync(join(examples, "schema-v1.json")));
  const validate = new Ajv().compile(schema);
  for (const name of ["minimal.json", "solo.json", "../orbi-dev-tools.json"]) {
    const example = JSON.parse(readFileSync(join(examples, name)));
    if (name.startsWith("../")) example.github = { ...example.github, ...identity, projectName: "Demo" };
    assert.ok(validate(example), JSON.stringify(validate.errors));
    assert.equal(resolveConfig(example).schemaVersion, 1);
  }
  const { capabilities } = schema.properties;
  assert.deepEqual(capabilities.properties.workflows.items.enum, Object.keys(workflows));
  for (const bad of [{}, { schemaVersion: 2 }, { schemaVersion: 1, profile: "team" },
    { schemaVersion: 1, github: { stale: { issues: { typo: true } } } }]) {
    assert.equal(validate(bad), false);
  }
});

test("the packaged schema and CLI reject the same structural errors without exposing values", t => {
  const validate = new Ajv({ strict: true }).compile(JSON.parse(readFileSync(join(examples, "schema-v1.json"))));
  const f = fixture(t, {});
  for (const [input, path] of [
    [{ profile: "unsupported" }, "profile"],
    [{ capabilities: { workflows: ["ci", "ci"] } }, "capabilities.workflows[1]"],
    [{ github: { stale: { issues: { notify: "false" } } } }, "github.stale.issues.notify"],
    [{ github: { stale: { issues: { daysBeforeClose: 2 ** 53 } } } }, "github.stale.issues.daysBeforeClose"],
    [{ github: { projectName: "project\tname" } }, "github.projectName"],
    [{ github: { token: "ghp_private_value" } }, "github.token"],
    [{ github: { bootstrap: ["labels", "ghp_private_value"] } }, "github.bootstrap[1]"],
  ]) {
    const project = { schemaVersion: 1, ...input };
    assert.equal(validate(project), false, path);
    f.write(input);
    const result = f.run("config", "show", "--only", "labels");
    assert.equal(result.status, 1, path);
    assert.ok(result.stderr.includes("Invalid " + path + ":"), result.stderr);
    assert.doesNotMatch(result.stderr + result.stdout, /ghp_private_value/);
    assert.deepEqual(JSON.parse(readFileSync(f.file)), project);
  }
});

test("project checks reject structurally valid but conflicting settings", () => {
  const validate = new Ajv().compile(JSON.parse(readFileSync(join(examples, "schema-v1.json"))));
  for (const [input, error] of [
    [{ branches: { strategy: "single", integration: "next" } }, /branches.integration/],
    [{ capabilities: { workflows: ["labeler"] } }, /capabilities.githubFiles/],
    [{ github: { labelsFile: "../outside.yml" } }, /github.labelsFile/],
    [{ github: { stale: { issues: { daysBeforeStale: -1, daysBeforeClose: 2 } } } }, /daysBeforeClose/],
  ]) {
    const project = { schemaVersion: 1, ...input };
    assert.equal(validate(project), true);
    assert.throws(() => resolveConfig(project), error);
  }
});

test("alternating legacy and current files preserves input, defaults and migration guidance", () => {
  const v1 = { schemaVersion: 1, github: { bootstrap: [], stale: { enabled: false } } };
  const snapshot = structuredClone(v1);
  const legacy = { github: { bootstrap: ["labels"] } };
  for (let i = 0; i < 2; i++) {
    assert.equal(resolveConfig(v1).profile, "minimal");
    assert.equal(resolveConfig(legacy).profile, undefined);
    assert.throws(() => resolveConfig({ github: { bootstrap: [] } }), /github.bootstrap: select/);
    assert.throws(() => resolveConfig({ capabilities: {} }), /add schemaVersion 1/);
    assert.throws(() => resolveConfig({ ...v1, github: { requiredStatusChecks: [] } }), /GitHub Settings/);
    assert.deepEqual(v1, snapshot);
    assert.deepEqual(legacy, { github: { bootstrap: ["labels"] } });
  }
});

test("legacy behavior stays distinct from a minimal single-branch project", () => {
  const legacy = resolveConfig({});
  assert.equal(legacy.branches.integration, "develop");
  assert.deepEqual(legacy.github.bootstrap, ["labels"]);
  const minimal = resolveConfig({ schemaVersion: 1, branches: { release: "trunk" } });
  assert.equal(minimal.profile, "minimal");
  assert.equal(minimal.branches.integration, "trunk");
  assert.deepEqual(minimal.branches.protected, ["trunk"]);
  assert.deepEqual(minimal.github.bootstrap, []);
  assert.deepEqual(minimal.capabilities, { githubFiles: false, workflows: [] });
  assert.throws(() => resolveConfig({ github: { bootstrap: [] } }), /github.bootstrap/);
});

test("project and one-run origins preserve false, empty arrays and nested defaults", t => {
  const f = fixture(t, {
    profile: "solo", capabilities: { githubFiles: false },
    branches: { protected: [] },
    github: { bootstrap: ["milestones"], stale: { issues: { notify: false }, exemptLabels: [] } },
  });
  const { config, origins, base } = loadConfig(f.cwd, { selected: ["labels"], base: "next" });
  assert.equal(base, "next");
  assert.equal(config.capabilities.githubFiles, false);
  assert.equal(config.github.stale.issues.notify, false);
  assert.deepEqual(config.github.stale.exemptLabels, []);
  assert.deepEqual(config.branches.protected, []);
  assert.equal(origins["branches.strategy"], "profile");
  assert.equal(origins["capabilities.githubFiles"], "project");
  assert.equal(origins["github.stale.issues.daysBeforeClose"], "default");
  assert.equal(origins["github.bootstrap"], "flag --only");
  assert.deepEqual(config.github.bootstrap, ["labels"]);
  assert.deepEqual(loadConfig(f.cwd).config.github.bootstrap, ["milestones"]);
});

test("invalid settings and unsupported versions name the field and fail before execution", () => {
  for (const [input, field] of [
    [{ schemaVersion: "1" }, "schemaVersion"],
    [{ schemaVersion: null }, "schemaVersion"],
    [{ profile: "team" }, "profile"],
    [{ capabilities: { future: true } }, "capabilities.future"],
    [{ capabilities: { workflows: ["unknown"] } }, "capabilities.workflows[0]"],
    [{ capabilities: { workflows: ["labeler"] } }, "capabilities.githubFiles"],
    [{ branches: { integration: "develop" } }, "branches.integration"],
    [{ branches: { release: "invalid branch" } }, "branches.release"],
    [{ branches: { strategy: "promotion", integration: "main" } }, "branches.integration"],
    [{ github: { bootstrap: ["branches"] } }, "github.bootstrap"],
    [{ github: { stale: { issues: { notify: null } } } }, "github.stale.issues.notify"],
  ]) {
    assert.throws(() => resolveConfig({ schemaVersion: 1, ...input }), error => error.message.includes(field));
  }
  assert.throws(() => resolveConfig({ profile: "solo" }), /add schemaVersion 1/);
});

test("offline inspection explains flags without invoking Git, echoing credentials or creating files", t => {
  const f = fixture(t, { github: { projectName: "ghp_private_value" } });
  const original = readFileSync(f.file);
  const show = f.run("config", "show", "--only", "labels", "--base", "next");
  assert.equal(show.status, 0, show.stderr);
  assert.match(show.stdout, /preview-pr.base = "next" \(flag --base\)/);
  assert.match(show.stdout, /github.bootstrap = \["labels"\] \(flag --only\)/);
  assert.match(show.stdout, /github.projectName = \[redacted\]/);
  assert.doesNotMatch(show.stdout + show.stderr, /private_value/);
  assert.equal(f.run("config", "validate").status, 0);
  assert.deepEqual(readFileSync(f.file), original);
  assert.deepEqual(readdirSync(f.cwd), [".orbi-dev-tools.json"]);
  writeFileSync(f.file, '{"ghp_private_value"');
  const bad = f.run("config", "show");
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.stderr, /private_value/);
});

test("single branch rejects promotion, empty bootstrap and branch creation before discovery", t => {
  const f = fixture(t, { github: identity });
  assert.match(f.run("promote-release").stderr, /Promotion requires/);
  assert.match(f.run("bootstrap-github").stderr, /No bootstrap scopes/);
  assert.match(f.run("bootstrap-github", "--only", "branches").stderr, /remove branches/);
});

test("profiles never opt into workflows or remote scopes and only selected files enter the plan", t => {
  const f = fixture(t, { github: identity });
  const files = () => planInitialization(f).report.operations.map(op => op.resource);
  assert.deepEqual(files(), []);
  f.write({ profile: "solo", github: identity });
  assert.deepEqual(loadConfig(f.cwd).config.github.bootstrap, []);
  assert.ok(files().includes(".github/labels.yml"));
  assert.ok(files().every(name => !/workflows|dependabot/.test(name)));
  f.write({ github: identity, capabilities: { workflows: ["ci"] } });
  assert.deepEqual(files(), [".github/workflows/ci.yml"]);
  applyPlan(planInitialization(f));
  const path = join(f.cwd, ".github/workflows/ci.yml");
  const content = readFileSync(path, "utf8");
  assert.match(content, /branches: \["main"\]/);
  f.write({ github: identity });
  const disabled = planInitialization({ cwd: f.cwd, force: true });
  assert.equal(disabled.report.operations[0].action, "preserve");
  applyPlan(disabled);
  assert.equal(readFileSync(path, "utf8"), content);
});

test("workflow selection is independent of bootstrap, including inactivity and release prerequisites", t => {
  const f = fixture(t, {
    profile: "solo",
    capabilities: { workflows: ["release-please", "dependabot"] },
    github: { ...identity, stale: { enabled: true } },
  });
  const report = f.run("config", "show");
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /RELEASE_PLEASE_TOKEN/);
  assert.doesNotMatch(report.stdout, /Remote changes require|workflows\/ci.yml/);
  const resources = planInitialization(f).report.operations.map(op => op.resource);
  assert.ok(resources.includes(".github/dependabot.yml"));
  assert.ok(resources.includes(".github/workflows/release-please.yml"));
  assert.ok(resources.includes(".github/workflows/stale.yml"));
  assert.ok(!resources.includes(".github/workflows/ci.yml"));
  assert.deepEqual(readdirSync(f.cwd), [".orbi-dev-tools.json"]);
});
