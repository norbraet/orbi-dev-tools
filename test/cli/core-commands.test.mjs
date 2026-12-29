import test from "node:test";
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { executeInvocation } from "../../src/cli/cli-result.mjs";
import { promoteRelease } from "../../src/git/promote-release.mjs";
import { forbidProtectedBranch } from "../../src/git/forbid-protected-branch.mjs";

function project(t, options = {}) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "orbi commands-")));
  const previousDirectory = process.cwd();
  const config = {
    branches: { integration: "integration", release: "release", protected: ["release", "integration"] },
    ...options.config,
  };
  writeFileSync(join(directory, ".orbi-dev-tools.json"), JSON.stringify(config));
  mkdirSync(join(directory, ".github"));
  const template = join(directory, ".github/PULL_REQUEST_TEMPLATE.md");
  writeFileSync(template, "## Commits\n<!-- COMMIT_LIST -->\n<!-- LINKED_ISSUE -->\n");
  process.chdir(directory);
  const calls = [];
  const originalSpawn = childProcess.spawnSync;
  t.after(() => {
    childProcess.spawnSync = originalSpawn;
    syncBuiltinESMExports();
    process.chdir(previousDirectory);
    rmSync(directory, { recursive: true, force: true });
  });
  childProcess.spawnSync = (command, args, executionOptions) => {
    calls.push({ command, args, cwd: executionOptions.cwd });
    assert.equal(executionOptions.cwd, directory);
    let stdout = "";
    let status = 0;
    if (command === "git") {
      switch (args[0]) {
        case "branch": stdout = options.branch ?? "feat/12-add-feature"; break;
        case "log": stdout = args.includes("--pretty=%s")
          ? options.subject ?? "feat(12): add feature"
          : "- feat(12): add feature\n- test(12): cover feature\n"; break;
        case "fetch": status = options.fetchStatus ?? 0; break;
        case "rev-list": stdout = options.ahead ?? "2"; break;
        default: assert.fail(`Unexpected git command: ${args.join(" ")}`);
      }
    } else if (command !== "gh") {
      assert.fail(`Unexpected subprocess: ${command}`);
    }
    return { status, stdout, stderr: "" };
  };
  syncBuiltinESMExports();
  return { directory, template, calls };
}

function preview(args = []) {
  return executeInvocation(["preview-pr", ...args]);
}

test("previews the configured base, non-closing issue reference, and commit list without writes", t => {
  const { directory, template, calls } = project(t);
  const entries = readdirSync(directory, { recursive: true }).sort();
  const original = readFileSync(template, "utf8");
  const { response, exitCode } = preview(["--draft"]);
  assert.equal(exitCode, 0);
  assert.deepEqual(response.result, {
    head: "feat/12-add-feature",
    base: "integration",
    title: "feat(12): add feature",
    body: "## Commits\n- feat(12): add feature\n- test(12): cover feature\nRefs #12\n",
    range: "integration..HEAD",
    references: ["Refs #12"],
    draft: true,
  });
  assert.ok(calls.every(({ command }) => command === "git"));
  assert.deepEqual(readdirSync(directory, { recursive: true }).sort(), entries);
  assert.equal(readFileSync(template, "utf8"), original);
});

test("preview derives a title from the branch and honors an explicit base for one invocation", t => {
  const { calls } = project(t, { subject: "unstructured commit" });
  const { response, exitCode } = preview(["-B", "release"]);
  assert.equal(exitCode, 0);
  assert.equal(response.result.base, "release");
  assert.equal(response.result.title, "feat: add-feature");
  assert.ok(calls.some(({ args }) => args.includes("release..HEAD")));
  assert.equal(preview().response.result.base, "integration");
});

test("a custom template without the issue placeholder keeps its own references", t => {
  const { template } = project(t);
  writeFileSync(template, "## Related work\nRefs #63\n");
  const { response, exitCode } = preview();
  assert.equal(exitCode, 0);
  assert.equal(response.result.body, "## Related work\nRefs #63\n");
  assert.deepEqual(response.result.references, []);
});

for (const [name, options, exit, pattern] of [
  ["detached HEAD", { branch: "" }, 3, /detached HEAD/],
  ["branch without an issue", { branch: "feat/add-feature" }, 1, /must use type/],
  ["invalid title", { branch: "unknown/12-description", subject: "unstructured" }, 1, /Conventional Commit title/],
]) {
  test(`rejects a PR preview for ${name}`, t => {
    const fixture = project(t, options);
    const { response, exitCode } = preview();
    assert.equal(exitCode, exit);
    assert.match(response.errors[0].message, pattern);
    assert.ok(fixture.calls.every(({ command }) => command !== "gh"));
  });
}

test("reports a missing PR template without invoking GitHub CLI", t => {
  const fixture = project(t);
  rmSync(fixture.template);
  const { response, exitCode } = preview();
  assert.equal(exitCode, 3);
  assert.equal(response.errors[0].code, "PR_TEMPLATE_MISSING");
  assert.ok(fixture.calls.every(({ command }) => command !== "gh"));
});

test("allows issue-free PR branches when configured", t => {
  project(t, {
    branch: "feat/add-feature",
    config: { pullRequests: { requireIssueBranchPrefix: false } },
  });
  const { response, exitCode } = preview();
  assert.equal(exitCode, 0);
  assert.deepEqual(response.result.references, []);
  assert.doesNotMatch(response.result.body, /(?:Refs|Closes) #/);
});

test("promotes the configured remote branches with forwarded options", async (t) => {
  const fixture = project(t);
  await promoteRelease(["--draft"]);
  assert.deepEqual(fixture.calls.map(({ command, args }) => [command, ...args]), [
    ["git", "fetch", "origin", "release", "integration", "--quiet"],
    ["git", "rev-list", "--count", "origin/release..origin/integration"],
    ["gh", "pr", "create", "--base", "release", "--head", "integration",
      "--title", "chore: promote integration to release", "--body",
      "Promotes integration to release. Merging this pull request triggers release-please.", "--draft"],
  ]);
});

for (const [name, options, pattern] of [
  ["no commits to promote", { ahead: "0" }, /nothing to promote/],
  ["failed fetch", { fetchStatus: 1 }, /git exited with status 1/],
]) {
  test(`stops release promotion after ${name}`, async (t) => {
    const fixture = project(t, options);
    await assert.rejects(promoteRelease([]), pattern);
    assert.ok(fixture.calls.every(({ command }) => command !== "gh"));
  });
}

test("blocks configured protected branches with the requested operation", async (t) => {
  project(t, { branch: "release" });
  await assert.rejects(forbidProtectedBranch(["--operation", "push"]), /Direct push on the release branch is forbidden/);
});

test("allows feature branches", async (t) => {
  project(t);
  await forbidProtectedBranch(["--operation", "commit"]);
});

test("invalid options fail before Git, Bash or GitHub commands", async (t) => {
  const { calls } = project(t);
  for (const [command, args, expected] of [
    [forbidProtectedBranch, ["--operation"], /--operation/],
    [forbidProtectedBranch, ["--operation", "--push"], /--operation/],
    [forbidProtectedBranch, ["--op", "push"], /--op/],
    [promoteRelease, ["--draf"], /--draf/],
    [promoteRelease, ["--base", "other"], /--base/],
  ]) {
    await assert.rejects(command(args), expected);
  }
  for (const args of [
    ["--base"],
    ["--base", "--draft"],
    ["--base", "  "],
    ["--base=invalid..ref"],
    ["--base", "main", "-B", "next"],
    ["--reviewer"],
  ]) {
    const { response, exitCode } = preview(args);
    assert.equal(exitCode, 2);
    assert.equal(response.errors[0].code, "USAGE_INVALID");
  }
  assert.deepEqual(calls, []);
});

test("removed ruleset settings stop external commands before any subprocess", async (t) => {
  const { calls } = project(t, { config: { github: { requiredStatusChecks: ["CI"] } } });
  for (const command of [forbidProtectedBranch, promoteRelease]) {
    await assert.rejects(command([]), /github.requiredStatusChecks/);
  }
  assert.match(preview().response.errors[0].message, /github.requiredStatusChecks/);
  assert.deepEqual(calls, []);
});

test("release promotion preserves repeatable gh flags, aliases and values", async (t) => {
  const { calls } = project(t);
  await promoteRelease(["-r", "dev", "--label", "area: cli", "--label=bug", "-d"]);
  const gh = calls.find(call => call.command === "gh");
  assert.deepEqual(gh.args.slice(2, 6), ["--base", "release", "--head", "integration"]);
  assert.deepEqual(gh.args.slice(10), ["-r", "dev", "--label", "area: cli", "--label=bug", "-d"]);
});
