import test from "node:test";
import assert from "node:assert/strict";
import childProcess, { spawnSync, execFileSync } from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import { executeInvocation } from "../../src/cli/cli-result.mjs";
import { runUnattended } from "../../src/command.mjs";
import { problem } from "../../src/diagnostics.mjs";

const cli = fileURLToPath(new URL("../../bin/orbi-dev-tools.mjs", import.meta.url));
const output = fileURLToPath(new URL("../../templates/output/", import.meta.url));
const validate = new Ajv({ strict: true }).compile(JSON.parse(readFileSync(join(output, "schema-v1.json"))));
function check(document) {
  assert.ok(validate(document), JSON.stringify(validate.errors));
  return document;
}

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "orbi output "));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const config = data => writeFileSync(join(cwd, ".orbi-dev-tools.json"), JSON.stringify(data));
  config({ schemaVersion: 1, profile: "solo", github: { owner: "example", repositoryName: "demo" } });
  function run(args, git = false) {
    const child = spawnSync(process.execPath, [cli, ...args], {
      cwd, encoding: "utf8", timeout: 10000,
      env: { PATH: git ? process.env.PATH : cwd, GH_TOKEN: "ghp_private", GIT_ALLOW_PROTOCOL: "file" },
    });
    assert.ifError(child.error);
    return child;
  }
  function json(exit, args, git = false) {
    const child = run([...args, "--json"], git);
    assert.equal(child.status, exit, child.stdout + child.stderr);
    assert.equal(child.stderr, "");
    assert.doesNotMatch(child.stdout, /ghp_private|\\u001b/i);
    assert.equal(child.stdout.trim().split("\n").length, 1);
    return check(JSON.parse(child.stdout));
  }
  return { cwd, config, run, json };
}

test("all shipped examples match the draft-07 output contract", () => {
  const directory = join(output, "examples");
  const statuses = new Set();
  for (const file of readdirSync(directory)) {
    const example = check(JSON.parse(readFileSync(join(directory, file))));
    statuses.add(example.status);
    assert.equal(validate({ ...example, schemaVersion: 2 }), false);
  }
  assert.deepEqual(statuses, new Set(["success", "failure", "partial", "blocked"]));
});

test("help and discovery preserve command coverage without loading project settings", t => {
  const { config, json, run } = fixture(t);
  config({ schemaVersion: 9 });
  const result = json(0, ["capabilities", "--output-version=1"]).result;
  assert.deepEqual(result.outputVersions, [1]);
  const commands = [
    ["capabilities", ["read"]],
    ["config validate", ["read"]],
    ["config show", ["read"]],
    ["preview-pr", ["preview"]],
    ["init-github", ["preview", "apply"]],
    ["bootstrap-github", ["preview", "apply"]],
  ];
  assert.deepEqual(result.commands, commands.map(([name, modes]) =>
    ({ name, modes, json: true, nonInteractive: true })));
  const help = run(["--help"]);
  assert.equal(help.status, 0, help.stderr);
  const lines = help.stdout.split(/\r?\n/).filter(line => line.startsWith("  "));
  const textOnly = ["validate-commit-message", "forbid-protected-branch", "promote-release"];
  const names = [...commands.map(([name]) => name), ...textOnly];
  assert.equal(lines.length, names.length);
  for (const name of names) {
    assert.ok(lines.some(line => line.trimStart() === name || line.trimStart().startsWith(name + " ")), name);
  }
  assert.equal(json(1, ["config", "validate"]).errors[0].code, "CONFIG_VERSION_UNSUPPORTED");
  for (const cmd of [...textOnly, "create-pr", "constructor", "unknown"]) {
    assert.equal(json(2, [cmd]).errors[0].code, "COMMAND_UNSUPPORTED");
  }
  const retired = run(["create-pr", "--draft"]);
  assert.equal(retired.status, 2);
  assert.match(retired.stderr, /Unknown command: create-pr/);
  assert.equal(json(2, ["config", "show", "--output-version=9"]).errors[0].code, "OUTPUT_VERSION_UNSUPPORTED");
  assert.equal(json(2, ["config", "show", "--typo"]).errors[0].code, "USAGE_INVALID");
  assert.equal(json(2, ["capabilities", "--json"]).errors[0].code, "USAGE_INVALID");
  config({ schemaVersion: 1 });
  assert.equal(json(2, ["config", "show", "--only", "invalid"]).errors[0].field, "--only");
  assert.equal(json(2, ["config", "show", "--base", ".."]).errors[0].field, "--base");
});

test("global flags work in either position and invalid combinations stop before discovery", t => {
  const { cwd, run, json } = fixture(t);
  const leading = run(["--json", "--output-version", "1", "init-github", "--dry-run"]);
  assert.equal(leading.status, 0, leading.stderr);
  assert.deepEqual(check(JSON.parse(leading.stdout)), json(0, ["init-github", "--dry-run"]));
  for (const args of [
    ["init-github", "--only", "labels", "--apply"],
    ["bootstrap-github", "--apply", "--force"],
    ["config", "show", "--apply"],
    ["init-github", "--apply", "--apply"],
    ["init-github", "--apply", "--", "--dry-run"],
    ["preview-pr", "--web"],
  ]) {
    assert.equal(json(2, args).errors[0].code, "USAGE_INVALID");
  }
  assert.deepEqual(readdirSync(cwd), [".orbi-dev-tools.json"]);
});

test("configuration output preserves types and origins and sanitizes both renderers", t => {
  const { config, json, run } = fixture(t);
  config({ schemaVersion: 1, github: { projectName: "ghp_private" } });
  assert.equal(json(0, ["config", "validate"]).result.profile, "minimal");
  const { settings } = json(0, ["config", "show", "--base", "trunk"]).result;
  assert.deepEqual(settings["preview-pr.base"], { value: "trunk", origin: "flag --base" });
  assert.deepEqual(settings["create-pr.base"], settings["preview-pr.base"]);
  assert.deepEqual(settings["github.bootstrap"].value, []);
  assert.equal(settings["github.stale.enabled"].value, false);
  assert.equal(settings["github.projectName"].value, "[redacted]");
  assert.doesNotMatch(run(["config", "show"]).stdout, /ghp_private/);
  config({ schemaVersion: 1, github: { stale: { enabled: "ghp_private" } } });
  const error = json(1, ["config", "validate"]).errors[0];
  assert.equal(error.field, "github.stale.enabled");
  assert.equal(error.code, "CONFIG_INVALID");
});

test("automation requires explicit intent and local text and JSON previews agree without writes", t => {
  const { cwd, json, run } = fixture(t);
  for (const command of ["init-github", "bootstrap-github"]) {
    assert.equal(json(3, [command]).errors[0].code, "APPROVAL_REQUIRED");
    assert.equal(run([command, "--non-interactive"]).status, 3);
    assert.equal(json(2, [command, "--apply", "--dry-run"]).errors[0].code, "USAGE_INVALID");
  }
  assert.equal(json(3, ["bootstrap-github", "--dry-run"]).errors[0].code, "INPUT_REQUIRED");
  assert.equal(json(3, ["bootstrap-github", "--only", "discussions", "--dry-run"]).errors[0].code, "TOOL_NOT_FOUND");
  const preview = json(0, ["init-github", "--dry-run"]);
  const text = run(["init-github", "--non-interactive", "--dry-run"]);
  assert.equal(text.status, 0);
  for (const op of preview.result.operations) assert.ok(text.stdout.includes(op.resource));
  assert.deepEqual(readdirSync(cwd), [".orbi-dev-tools.json"]);
  const applied = json(0, ["init-github", "--apply"]);
  assert.deepEqual(applied.result.operations, preview.result.operations);
  assert.deepEqual(applied.result.completed, preview.result.operations.map(op => op.id));
  const file = join(cwd, ".github", "labels.yml");
  writeFileSync(file, "private local content");
  const again = json(0, ["init-github", "--apply"]);
  assert.ok(again.result.operations.some(op => op.action === "preserve"));
  assert.equal(readFileSync(file, "utf8"), "private local content");
  assert.doesNotMatch(JSON.stringify(again), /private local content/);
});

test("a local conflict blocks every planned write and returns the same operations in preview and apply", t => {
  const { cwd, json } = fixture(t);
  mkdirSync(join(cwd, ".github", "labels.yml"), { recursive: true });
  const preview = json(3, ["init-github", "--dry-run"]);
  const apply = json(3, ["init-github", "--apply"]);
  assert.equal(apply.errors[0].code, "PLAN_CONFLICT");
  assert.deepEqual(apply.result.operations, preview.result.operations);
  assert.deepEqual(apply.result.completed, []);
  assert.deepEqual(readdirSync(join(cwd, ".github")), ["labels.yml"]);
});

test("PR preview works without a remote or gh and never alters the working tree", t => {
  const { cwd, json, run } = fixture(t);
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
  git("init", "--quiet", "-b", "develop");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.org");
  git("config", "core.hooksPath", ".disabled-hooks");
  git("commit", "--no-gpg-sign", "--allow-empty", "-m", "chore: base");
  git("switch", "--quiet", "-c", "feat/7-work");
  git("commit", "--no-gpg-sign", "--allow-empty", "-m", "feat(7): work");
  mkdirSync(join(cwd, ".github"));
  writeFileSync(join(cwd, ".github", "PULL_REQUEST_TEMPLATE.md"), "<!-- LINKED_ISSUE -->\n<!-- COMMIT_LIST -->");
  const before = git("status", "--porcelain");
  const preview = json(0, ["preview-pr", "--draft"], true);
  assert.equal(preview.mode, "preview");
  assert.equal(preview.result.base, "develop");
  assert.equal(preview.result.range, "develop..HEAD");
  assert.equal(preview.result.head, "feat/7-work");
  assert.equal(preview.result.title, "feat(7): work");
  assert.equal(preview.result.body, "Refs #7\n- feat(7): work");
  assert.deepEqual(preview.result.references, ["Refs #7"]);
  assert.equal(preview.result.draft, true);
  assert.equal(preview.warnings[0].code, "LOCAL_REFS_ONLY");
  const text = run(["preview-pr", "--draft"], true);
  assert.equal(text.status, 0, text.stderr);
  assert.ok(text.stdout.includes(preview.result.body));
  assert.equal(json(3, ["preview-pr", "--base", "absent"], true).errors[0].code, "GIT_BRANCH_MISSING");
  assert.equal(git("status", "--porcelain"), before);
});

test("unattended processes get EOF and bounded execution, never relay arbitrary stderr", () => {
  const result = runUnattended(process.execPath, ["-e",
    "console.log(process.env.GIT_TERMINAL_PROMPT,process.env.GH_PROMPT_DISABLED,require('fs').readFileSync(0).length)"]);
  assert.equal(result, "0 1 0");
  assert.throws(() => runUnattended(process.execPath, ["-e", "console.error('private');process.exit(1)"]),
    error => error.publicCode === "SUBPROCESS_FAILED" && !error.message.includes("private"));
  assert.throws(() => runUnattended(process.execPath, ["-e", "setInterval(()=>{},1000)"], { timeout: 100 }),
    error => error.publicCode === "SUBPROCESS_TIMEOUT");
});

test("GitHub subprocess failures distinguish authentication, access and unknown failures", t => {
  const original = childProcess.spawnSync;
  t.after(() => {
    childProcess.spawnSync = original;
    syncBuiltinESMExports();
  });
  for (const [status, reason, code] of [
    [4, "login", "AUTH_REQUIRED"],
    [1, "HTTP 401", "AUTH_REQUIRED"],
    [1, "HTTP 403", "GITHUB_PERMISSION_DENIED"],
    [1, "HTTP 403: rate limit", "SUBPROCESS_FAILED"],
    [1, "unexpected", "SUBPROCESS_FAILED"],
  ]) {
    childProcess.spawnSync = () => ({ status, stdout: "private output", stderr: reason + " private details" });
    syncBuiltinESMExports();
    assert.throws(() => runUnattended("gh", ["repo", "view"]),
      error => error.publicCode === code && !error.message.includes("private"));
  }
});

test("GitHub discovery, denied access and partial writes retain only public operation details", t => {
  const { cwd } = fixture(t);
  for (const key of ["GH_HOST", "GH_REPO", "ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS"]) {
    const value = process.env[key];
    delete process.env[key];
    t.after(() => { if (value !== undefined) process.env[key] = value; });
  }
  mkdirSync(join(cwd, ".github"));
  writeFileSync(join(cwd, ".github/labels.yml"),
    "labels:\n" + ["one", "two", "three"].map(name => "  - {name: " + name + ", color: '123456', description: demo}").join("\n"));
  writeFileSync(join(cwd, ".github/milestones.yml"), "milestones: []");
  let scenario = "preview";
  const writes = [];
  function execute(command, args) {
    const url = "https://github.com/example/demo";
    if (command === "git") return url;
    if (args[0] === "repo") {
      if (scenario === "denied") throw problem("GITHUB_PERMISSION_DENIED", "Permission denied");
      if (scenario === "malformed") return "private response";
      return JSON.stringify({ url, nameWithOwner: "example/demo", id: "private-id", hasDiscussionsEnabled: false });
    }
    if (args[0] === "label") {
      writes.push(args[2]);
      if (args[2] === "two") throw problem("SUBPROCESS_TIMEOUT", "Timed out");
      return "";
    }
    if (scenario === "incomplete") throw problem("AUTH_REQUIRED", "Authentication required");
    return "[[]]";
  }
  function invoke(name, exit, ...args) {
    scenario = name;
    const run = executeInvocation(["bootstrap-github", "--json", "--only",
      name === "incomplete" ? "discussions,labels" : "labels", ...args], { cwd, execute });
    assert.equal(run.exitCode, exit, JSON.stringify(run.response));
    assert.doesNotMatch(JSON.stringify(run.response), /private/);
    return check(run.response);
  }
  assert.equal(invoke("preview", 0, "--dry-run").result.operations.length, 3);
  assert.equal(invoke("denied", 3, "--dry-run").status, "blocked");
  assert.equal(invoke("malformed", 1, "--dry-run").errors[0].code, "RESPONSE_INVALID");
  assert.equal(invoke("incomplete", 4, "--apply").result.discoveryIncomplete, true);
  assert.deepEqual(writes, []);
  const partial = invoke("apply", 4, "--apply");
  assert.equal(partial.errors[0].retryable, true);
  assert.deepEqual(partial.result.completed, ["labels:1"]);
  assert.equal(partial.result.failed, "labels:2");
  assert.deepEqual(partial.result.pending, ["labels:3"]);
  assert.deepEqual(writes, ["one", "two"]);
});
