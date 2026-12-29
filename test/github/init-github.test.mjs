import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { executeInvocation } from "../../src/cli/cli-result.mjs";
import { planInitialization } from "../../src/github/init-github.mjs";
import { applyPlan } from "../../src/planning/plan-execution.mjs";
import { readProject } from "../../src/github/github-project.mjs";

function withProject(callback, projectName = "Example Delivery") {
  const directory = mkdtempSync(join(tmpdir(), "orbi-dev-tools-"));
  writeFileSync(
    join(directory, ".orbi-dev-tools.json"),
    JSON.stringify({
      branches: {
        integration: "integration",
        release: "release/stable",
      },
      github: {
        owner: "example-owner",
        repositoryName: "example-repository",
        projectName,
      },
    }),
  );
  try {
    callback(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function initialize(cwd, args = [], expectedExit = 0) {
  const { response, exitCode } = executeInvocation(["init-github", ...args], { cwd });
  assert.equal(exitCode, expectedExit, JSON.stringify(response.errors));
  return response;
}

function snapshot(root) {
  return readdirSync(root, { recursive: true }).sort().map(name => {
    const path = join(root, name);
    const stat = statSync(path);
    return [name, stat.mtimeMs, stat.isFile() && readFileSync(path)];
  });
}

test("preview and forced preview preserve all bytes and timestamps", () => {
  withProject(root => {
    const empty = snapshot(root);
    initialize(root, ["--dry-run"]);
    assert.deepEqual(snapshot(root), empty);
    initialize(root);
    const generated = snapshot(root);
    initialize(root, ["--force"]);
    assert.deepEqual(snapshot(root), generated);
    const file = join(root, ".github/project.yml");
    writeFileSync(file, "custom");
    const customized = snapshot(root);
    for (const force of [false, true]) {
      const { operations } = initialize(root, force ? ["--dry-run", "--force"] : ["--dry-run"]).result;
      assert.equal(operations.filter(op => op.action !== "skip").length, 1);
      assert.equal(operations.find(op => op.resource.endsWith("project.yml")).action,
        force ? "update" : "preserve");
      assert.deepEqual(snapshot(root), customized);
    }
    const reviewed = planInitialization({ cwd: root, force: true });
    writeFileSync(file, "new customization");
    assert.throws(() => applyPlan(reviewed), /changed/);
    assert.equal(readFileSync(file, "utf8"), "new customization");
  });
});

test("rejects stale targets, blocked paths and linked directories before writing", () => {
  withProject(root => {
    const plan = planInitialization({ cwd: root });
    const config = join(root, ".orbi-dev-tools.json");
    writeFileSync(config, readFileSync(config, "utf8").replace("example-owner", "other-owner"));
    assert.throws(() => applyPlan(plan), /changed/);
    const target = join(root, ".github");
    writeFileSync(target, "blocked");
    assert.equal(initialize(root, ["--force"], 1).errors[0].code, "PLAN_CONFLICT");
    assert.equal(readFileSync(target, "utf8"), "blocked");
    rmSync(target);
    symlinkSync(root, target, process.platform === "win32" ? "junction" : "dir");
    assert.equal(initialize(root, ["--force"], 1).errors[0].code, "PLAN_CONFLICT");
    assert.deepEqual(readdirSync(root).sort(), [".github", ".orbi-dev-tools.json"]);
  });
});

test("creates the GitHub baseline using local configuration", () => {
  withProject(directory => {
    initialize(directory);
    assert.equal(existsSync(join(directory, ".github/workflows/ci.yml")), true);
    assert.match(
      readFileSync(join(directory, ".github/CODEOWNERS"), "utf8"),
      /@example-owner/,
    );
    assert.match(
      readFileSync(join(directory, ".github/project.yml"), "utf8"),
      /^title: Example Delivery$/m,
    );
    assert.match(
      readFileSync(join(directory, ".github/ISSUE_TEMPLATE/config.yml"), "utf8"),
      /https:\/\/github\.com\/example-owner\/example-repository\/discussions/,
    );

    const ci = readFileSync(join(directory, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /branches: \["release\/stable", "integration"\]/);
    assert.ok(ci.includes("ci-${{ github.workflow }}-${{ github.ref }}"));

    const release = readFileSync(
      join(directory, ".github/workflows/release-please.yml"),
      "utf8",
    );
    assert.match(release, /branches: \["release\/stable"\]/);
    assert.match(release, /target-branch: "release\/stable"/);
    assert.ok(release.includes("${{ secrets.RELEASE_PLEASE_TOKEN }}"));
    assert.ok(
      readFileSync(join(directory, ".github/workflows/pr-title.yml"), "utf8")
        .includes("${{ github.event.pull_request.title }}"),
    );

    for (const file of readdirSync(join(directory, ".github"), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!file.isFile()) continue;
      const content = readFileSync(join(file.parentPath, file.name), "utf8");
      assert.doesNotMatch(content, /\{\s*\{\s*[A-Z_]+\s*\}\s*\}/, file.name);
    }
  });
});

test("initialization keeps YAML punctuation and template tokens literal", () => {
  const title = "Team: Platform #1 {{REPOSITORY}}";
  withProject(directory => {
    initialize(directory);
    assert.equal(readProject(join(directory, ".github/project.yml")).title, title);
  }, title);
});

test("preserves existing files unless --force is supplied", () => {
  withProject(directory => {
    initialize(directory);
    const file = join(directory, ".github/workflows/ci.yml");
    const original = readFileSync(file, "utf8");
    const customized = "# Project-owned workflow\n";
    writeFileSync(file, customized);

    initialize(directory);
    assert.equal(readFileSync(file, "utf8"), customized);

    initialize(directory, ["--force"]);
    assert.equal(readFileSync(file, "utf8"), original);
  });
});
