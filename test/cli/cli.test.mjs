import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../bin/orbi-dev-tools.mjs", import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "orbi cli-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, "app");
  mkdirSync(cwd);
  const config = join(root, ".orbi-dev-tools.json");
  return {
    config,
    run(...args) {
      // Keep dependencies off PATH so the CLI cannot reach a real repository.
      const result = spawnSync(process.execPath, [cli, ...args], {
        cwd, encoding: "utf8", env: { PATH: cwd },
      });
      assert.ifError(result.error);
      assert.equal(existsSync(join(root, ".github")), false);
      assert.equal(existsSync(join(cwd, ".github")), false);
      return result;
    },
  };
}

test("legacy ruleset options give migration guidance before writing or contacting GitHub", t => {
  const { config, run } = fixture(t);
  const github = { owner: "example", repositoryName: "sample" };
  for (const [legacy, message] of [
    [{ requiredStatusChecks: [] }, /github.requiredStatusChecks: remove this setting/],
    [{ bootstrap: ["rulesets"] }, /remove the rulesets scope.*skip bootstrap/],
  ]) {
    writeFileSync(config, JSON.stringify({ github: { ...github, ...legacy } }));
    for (const args of [["init-github", "--force"], ["bootstrap-github", "--only", "labels"]]) {
      const result = run(...args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, message);
      assert.match(result.stderr, /GitHub Settings/);
    }
  }
  writeFileSync(config, JSON.stringify({ github }));
  const result = run("bootstrap-github", "--only=labels,rulesets");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--only: remove the rulesets scope/);
});

test("offline previews, typos and extra arguments never generate files", (t) => {
  const { config, run } = fixture(t);
  writeFileSync(config, JSON.stringify({ github: { owner: "example", repositoryName: "sample" } }));
  for (const args of [["--dry-run"], ["--force", "--dry-run"]]) {
    const result = run("init-github", ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /CREATE .*project.yml/);
    assert.match(result.stdout, /No changes were made/);
  }
  for (const args of [["--froce"], ["extra"], ["--force=false"]]) {
    const result = run("init-github", ...args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /option|argument/i);
  }
  const bootstrap = run("bootstrap-github", "--dryrun");
  assert.equal(bootstrap.status, 1);
  assert.match(bootstrap.stderr, /--dryrun/);
  assert.equal(run("init-github", "--help").status, 0);
});

test("generation requires a configured repository before writing files", (t) => {
  const { config, run } = fixture(t);
  assert.match(run("init-github").stderr, /github.owner.*github.repositoryName/);
  for (const [github, field] of [
    [{}, "github.owner"],
    [{ owner: "your-github-user-or-organization" }, "github.owner"],
    [{ owner: "example" }, "github.repositoryName"],
    [{ owner: "example", repositoryName: "your-repository-name" }, "github.repositoryName"],
    [{ owner: "example", repositoryName: "sample", projectName: "Your Project Delivery" }, "github.projectName"],
    [{ owner: "example", repositoryName: "sample", projectName: "Team\nPlatform" }, "github.projectName"],
  ]) {
    writeFileSync(config, JSON.stringify({ github }));
    const result = run("init-github", "--force");
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(config) && result.stderr.includes(field), result.stderr);
  }
});

test("unsupported commands, including inherited property names, exit with usage", (t) => {
  const { run } = fixture(t);
  for (const command of ["init-githb", "constructor", "toString"]) {
    const result = run(command);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unknown command/);
  }
});

test("commit validation accepts one message source and rejects malformed options", (t) => {
  const { run } = fixture(t);
  for (const args of [
    [], ["a", "b"], ["file", "--message", "fix: ok"], ["--message"], ["--message", ""],
    ["--mesage", "fix: ok"], ["--message", "fix: ok", "--message", "fix: again"],
  ]) {
    const result = run("validate-commit-message", ...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--message|--mesage/);
  }
  assert.equal(run("validate-commit-message", "--message", "fix: local only").status, 0);
});
