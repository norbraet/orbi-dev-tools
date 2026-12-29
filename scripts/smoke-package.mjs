import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const root = fileURLToPath(new URL("../", import.meta.url));
const npmCli = process.env.npm_execpath;

if (!npmCli || !npmCli.endsWith("npm-cli.js")) {
  throw new Error("Run this smoke check with npm run test:package.");
}

function execute(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}`,
    },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}
const temporaryDirectory = mkdtempSync(join(tmpdir(), "orbi-package-"));

try {
  const cli = (args) =>
    npm(["exec", "--offline", "--", "orbi-dev-tools", ...args], consumer);

  // A publish dry-run still needs a real pack/install inside this disposable
  // consumer. Override inherited npm_config_dry_run only for these local steps.
  const npm = (args, cwd) =>
    execute(process.execPath, [npmCli, "--dry-run=false", ...args], cwd);
  const [packed] = JSON.parse(
    npm(
      [
        "pack",
        "--json",
        "--ignore-scripts",
        "--pack-destination",
        temporaryDirectory,
      ],
      root,
    ),
  );
  const tarball = resolve(temporaryDirectory, packed.filename);
  const consumer = join(temporaryDirectory, "consumer");
  const installed = join(
    consumer,
    "node_modules",
    "@norbraet",
    "orbi-dev-tools",
  );
  const binary =
    process.platform === "win32" ? "orbi-dev-tools.cmd" : "orbi-dev-tools";
  const consumerRequire = createRequire(join(consumer, "package.json"));
  let manifest;
  let output;

  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "orbi-smoke-consumer", private: true }),
  );
  npm(
    [
      "install",
      "--save-dev",
      "--save-exact",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--package-lock=false",
      tarball,
    ],
    consumer,
  );

  manifest = JSON.parse(
    readFileSync(join(installed, "package.json"), "utf8"),
  );
  assert.equal(manifest.publishConfig.access, "public");
  assert.equal(manifest.publishConfig.registry, "https://registry.npmjs.org/");
  assert.equal(manifest.license, "MIT");

  for (const excluded of [
    "test",
    ".github",
    "docs",
    "eslint.config.mjs",
    "scripts/check-syntax.mjs",
    "scripts/required-status-checks.mjs",
    "scripts/smoke-package.mjs",
    "scripts/verify-release.mjs",
  ]) {
    assert.equal(
      existsSync(join(installed, excluded)),
      false,
      `Unexpected packaged development file: ${excluded}`,
    );
  }

  assert.throws(
    () => consumerRequire.resolve("eslint"),
    { code: "MODULE_NOT_FOUND" },
    "ESLint must not be installed in the clean consumer",
  );

  for (const asset of [
    "CHANGELOG.md",
    "bin/orbi-dev-tools.mjs",
    "scripts/bootstrap-github.sh",
    "scripts/sync-github-labels.mjs",
    "templates/orbi-dev-tools.json",
    "templates/github/workflows/ci.yml",
    "templates/github/workflows/stale.yml",
    "src/github/github-stale.mjs",
    "templates/github/labels.yml",
    "templates/github/milestones.yml",
    "templates/github/project.yml",
    "src/github/github-yaml.mjs",
    "src/github/github-milestones.mjs",
    "src/github/github-project.mjs",
    "src/planning/plan.mjs",
    "src/planning/plan-execution.mjs",
    "src/planning/plan-output.mjs",
  ]) {
    assert.ok(
      existsSync(join(installed, asset)),
      `Missing packaged asset: ${asset}`,
    );
  }

  assert.ok(existsSync(join(consumer, "node_modules", ".bin", binary)));
  const template = JSON.parse(readFileSync(join(installed, "templates/orbi-dev-tools.json"), "utf8"));
  assert.equal(Object.hasOwn(template.github, "requiredStatusChecks"), false);
  assert.deepEqual(template.github.bootstrap, []);
  assert.equal(template.github.stale.enabled, false);

  const help = cli(["--help"]);
  assert.match(help, /Usage:.*orbi-dev-tools/);
  assert.match(help, /\bpreview-pr\b/);
  assert.doesNotMatch(help, /^\s+create-pr\b/m);
  const outputSchema = consumerRequire("@norbraet/orbi-dev-tools/templates/output/schema-v1.json");
  const discovery = JSON.parse(cli(["capabilities", "--json"]));
  assert.equal(discovery.schemaVersion, outputSchema.properties.schemaVersion.const);
  assert.equal(discovery.result.cliVersion, manifest.version);
  for (const name of ["success", "failure", "partial", "blocked", "denied", "preserved"]) {
    const sample = consumerRequire(`@norbraet/orbi-dev-tools/templates/output/examples/${name}.json`);
    assert.equal(sample.schemaVersion, discovery.schemaVersion);
  }
  cli(["validate-commit-message", "--message", "feat(1): verify packaged CLI"]);
  const schema = consumerRequire("@norbraet/orbi-dev-tools/templates/config/schema-v1.json");
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.ok(manifest.dependencies.ajv, "The installed CLI must declare its schema validator");
  const configPath = join(consumer, ".orbi-dev-tools.json");
  writeFileSync(configPath, JSON.stringify({ schemaVersion: 1, github: { stale: { enabled: "false" } } }));
  const invalid = spawnSync(process.execPath, [join(installed, manifest.bin["orbi-dev-tools"]), "config", "validate"], {
    cwd: consumer, encoding: "utf8", env: { PATH: consumer },
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Invalid github\.stale\.enabled: .*boolean/);
  for (const profile of ["minimal", "solo"]) {
    const example = readFileSync(join(installed, "templates/config", profile + ".json"), "utf8");
    writeFileSync(configPath, example);
    assert.match(cli(["config", "validate"]), new RegExp("profile " + profile));
    assert.equal(JSON.parse(cli(["config", "validate", "--json"])).result.profile, profile);
    assert.match(cli(["config", "show"]), /branches.strategy = .*\((profile|project)\)/);
    assert.equal(existsSync(join(consumer, ".github")), false);
  }
  writeFileSync(
    join(consumer, ".orbi-dev-tools.json"),
    JSON.stringify({
      branches: { integration: "next", release: "stable" },
      github: {
        owner: "example-owner",
        repositoryName: "example-repository",
        projectName: "Team: Platform #1",
      },
    }),
  );
  assert.match(cli(["init-github", "--dry-run"]), /CREATE .*project\.yml/);
  assert.equal(existsSync(join(consumer, ".github")), false);
  cli(["init-github"]);
  assert.match(cli(["init-github", "--force", "--dry-run"]), /No changes required/);
  const { readProject } = await import(pathToFileURL(join(installed, "src/github/github-project.mjs")));
  const { readMilestones } = await import(pathToFileURL(join(installed, "src/github/github-milestones.mjs")));
  assert.equal(readProject(join(consumer, ".github/project.yml")).title, "Team: Platform #1");
  assert.equal(readMilestones(join(consumer, ".github/milestones.yml")).length, 3);
  assert.match(
    readFileSync(join(consumer, ".github/workflows/ci.yml"), "utf8"),
    /branches: \["stable", "next"\]/,
  );

  const git = (...args) => execute("git", args, consumer);
  git("init", "--quiet", "-b", "next");
  git("config", "user.name", "Package Smoke");
  git("config", "user.email", "smoke@example.test");
  git("config", "core.hooksPath", ".disabled-hooks");
  git("commit", "--quiet", "--no-gpg-sign", "--allow-empty", "-m", "chore: base");
  git("switch", "--quiet", "-c", "feat/7-partial-work");
  git("commit", "--quiet", "--no-gpg-sign", "--allow-empty", "-m", "feat(7): partial work");
  const { result: preview } = JSON.parse(cli(["preview-pr", "--json"]));
  assert.equal(preview.base, "next");
  assert.match(preview.body, /^Refs #7$/m);
  assert.doesNotMatch(preview.body, /Closes #7/);

  output = execute(
    process.execPath,
    [
      join(installed, "scripts/sync-github-labels.mjs"),
      join(consumer, ".github/labels.yml"),
      "example-owner/example-repository",
      "--dry-run",
    ],
    consumer,
  );
  assert.equal(output.split("[dry-run] gh label create ").length - 1, 13);
  const workflow = join(consumer, ".github/workflows/stale.yml");
  assert.equal(existsSync(workflow), false);
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  config.github.stale = { enabled: true, pullRequests: { daysBeforeStale: 45 } };
  writeFileSync(configPath, JSON.stringify(config));
  assert.match(cli(["init-github", "--dry-run"]), /MANUAL .*attention: stale.*sync labels/);
  assert.match(cli(["init-github", "--force", "--dry-run"]), /CREATE .*stale\.yml/);
  assert.equal(existsSync(workflow), false);
  cli(["init-github", "--force"]);
  const generated = readFileSync(workflow, "utf8");
  assert.match(generated, /days-before-pr-stale: 45/);
  assert.match(generated, /days-before-issue-close: -1/);
  assert.match(generated, /days-before-pr-close: -1/);
  assert.match(readFileSync(join(consumer, ".github/labels.yml"), "utf8"), /attention: stale/);
  assert.match(cli(["init-github", "--dry-run"]), /No changes required/);
  console.log(`Package smoke check passed: ${packed.name}@${packed.version}`);
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
