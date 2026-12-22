import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultConfig, loadConfig } from "../src/config.mjs";

function directory(t) {
  const root = mkdtempSync(join(tmpdir(), "orbi-config-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("uses defaults when no project configuration is present", (t) => {
  const root = directory(t);
  const result = loadConfig(root);
  assert.equal(result.root, root);
  assert.deepEqual(result.config, defaultConfig);
});

test("discovers parent configuration and merges partial overrides without changing defaults", (t) => {
  const root = directory(t);
  const child = join(root, "packages", "app");
  mkdirSync(child, { recursive: true });
  writeFileSync(join(root, ".orbi-dev-tools.json"), JSON.stringify({
    branches: { integration: "next" },
    commits: { allowedTypes: ["custom"] },
    github: { owner: "example", requiredStatusChecks: ["Application tests"] },
  }));
  const { config, root: foundRoot } = loadConfig(child);
  assert.equal(foundRoot, root);
  assert.equal(config.branches.integration, "next");
  assert.equal(config.branches.release, "main");
  assert.deepEqual(config.commits.allowedTypes, ["custom"]);
  assert.deepEqual(config.github.requiredStatusChecks, ["Application tests"]);
  assert.equal(config.github.labelsFile, ".github/labels.yml");
  assert.equal(defaultConfig.branches.integration, "develop");
});

test("nearest configuration takes precedence over a parent configuration", (t) => {
  const root = directory(t);
  const child = join(root, "app");
  mkdirSync(child);
  writeFileSync(join(root, ".orbi-dev-tools.json"), '{"github":{"owner":"parent"}}');
  writeFileSync(join(child, ".orbi-dev-tools.json"), '{"github":{"owner":"child"}}');
  const result = loadConfig(child);
  assert.equal(result.root, child);
  assert.equal(result.config.github.owner, "child");
});

test("malformed JSON identifies the offending configuration file", (t) => {
  const root = directory(t);
  const file = join(root, ".orbi-dev-tools.json");
  writeFileSync(file, "{");
  assert.throws(() => loadConfig(root), (error) => error.message.startsWith(`Cannot read ${file}:`));
});

test("reports the nearest config path and the invalid field from nested directories", (t) => {
  const root = directory(t);
  const child = join(root, "packages", "app");
  mkdirSync(child, { recursive: true });
  const file = join(root, ".orbi-dev-tools.json");
  for (const [override, field] of [
    [null, "configuration"],
    [[], "configuration"],
    [{ branch: {} }, "branch"],
    [{ branches: null }, "branches"],
    [{ commits: [] }, "commits"],
    [{ pullRequests: true }, "pullRequests"],
    [{ github: "owner/name" }, "github"],
    [{ github: { repository: "repo" } }, "github.repository"],
    [{ branches: { release: 42 } }, "branches.release"],
    [{ branches: { integration: "main" } }, "branches.integration"],
    [{ branches: { integration: "main/next" } }, "branches.integration"],
    [{ branches: { protected: "main" } }, "branches.protected"],
    [{ branches: { protected: ["main", "main"] } }, "branches.protected[1]"],
    [{ commits: { allowedTypes: [] } }, "commits.allowedTypes"],
    [{ commits: { allowedTypes: ["feat", 4] } }, "commits.allowedTypes[1]"],
    [{ commits: { allowedTypes: ["bad type"] } }, "commits.allowedTypes[0]"],
    [{ commits: { allowedTypes: ["fix", "fix"] } }, "commits.allowedTypes[1]"],
    [{ pullRequests: { template: "../body.md" } }, "pullRequests.template"],
    [{ pullRequests: { requireIssueBranchPrefix: "false" } }, "pullRequests.requireIssueBranchPrefix"],
    [{ github: { owner: "@person" } }, "github.owner"],
    [{ github: { repositoryName: "org/repo" } }, "github.repositoryName"],
    [{ github: { projectName: " " } }, "github.projectName"],
    [{ github: { projectName: "One\nTwo" } }, "github.projectName"],
    [{ github: { labelsFile: "/outside.yml" } }, "github.labelsFile"],
    [{ github: { milestonesFile: "C:\\outside.yml" } }, "github.milestonesFile"],
    [{ github: { projectFile: "dir\\..\\outside.yml" } }, "github.projectFile"],
    [{ github: { projectFile: null } }, "github.projectFile"],
    [{ github: { requiredStatusChecks: ["CI", "CI"] } }, "github.requiredStatusChecks[1]"],
    [{ github: { requiredStatusChecks: [""] } }, "github.requiredStatusChecks[0]"],
  ]) {
    writeFileSync(file, JSON.stringify(override));
    assert.throws(() => loadConfig(child), (error) =>
      error.message.startsWith(`${file}: Invalid ${field}: `), JSON.stringify(override));
  }
});

test("rejects malformed or ambiguous branch names without invoking git", (t) => {
  const root = directory(t);
  for (const release of [
    "", " ", "two words", "..", "a..b", "-flag", "HEAD", "@", "main@{1}",
    ".hidden", "a/.bad", "a.lock/b", "a//b", "a/", "a.", "a*", "a?", "a[", "a\\b",
  ]) {
    writeFileSync(join(root, ".orbi-dev-tools.json"), JSON.stringify({ branches: { release } }));
    assert.throws(() => loadConfig(root), /branches.release/, release);
  }
});

test("preserves explicit false, empty policy lists and paths with spaces", (t) => {
  const root = directory(t);
  writeFileSync(join(root, ".orbi-dev-tools.json"), JSON.stringify({
    branches: { protected: [], release: "release/stable" },
    pullRequests: { requireIssueBranchPrefix: false, template: "docs/PR template.md" },
    github: { requiredStatusChecks: [] },
  }));
  const { config } = loadConfig(root);
  assert.deepEqual(config.branches.protected, []);
  assert.equal(config.pullRequests.requireIssueBranchPrefix, false);
  assert.equal(config.pullRequests.template, "docs/PR template.md");
  assert.deepEqual(config.github.requiredStatusChecks, []);
});
