import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { resolveConfig } from "../../src/config/config.mjs";
import { readLabels } from "../../src/github/github-labels.mjs";
import { planInitialization } from "../../src/github/init-github.mjs";
import { applyPlan } from "../../src/planning/plan-execution.mjs";

const marker = "attention: stale";
const workflow = ".github/workflows/stale.yml";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "orbi-inactivity-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  t.mock.method(console, "log", () => {});
  const path = name => join(cwd, name);
  const read = name => readFileSync(path(name), "utf8");
  function configure(stale, overrides = {}) {
    writeFileSync(path(".orbi-dev-tools.json"), JSON.stringify({
      github: { owner: "example", repositoryName: "test", stale, ...overrides },
    }));
  }
  const plan = (force = false) => planInitialization({ cwd, force });
  const inputs = () => parse(read(workflow)).jobs.stale.steps[0].with;
  return { path, read, configure, plan, inputs };
}

test("omitted and disabled settings omit the workflow and marker, even with force", t => {
  const f = fixture(t);
  for (const settings of [undefined, { enabled: false }, { issues: { daysBeforeClose: 7 } }]) {
    f.configure(settings);
    const plan = f.plan(true);
    assert.ok(!plan.report.operations.some(op => op.resource === workflow));
    applyPlan(plan);
    assert.equal(existsSync(f.path(workflow)), false);
    assert.ok(!readLabels(f.path(".github/labels.yml")).some(label => label.name === marker));
  }
});

test("opt-in renders consistent issue forms, labels and conservative workflow inputs", t => {
  const f = fixture(t);
  f.configure({ enabled: true });
  const plan = f.plan();
  const creation = plan.report.operations.find(op => op.resource === workflow);
  assert.equal(creation.action, "create");
  assert.match(creation.reason, /Issues: .*90 days.*no automatic closure.*PRs: .*30 days.*no automatic closure/);
  assert.equal(existsSync(f.path(".github")), false);
  applyPlan(plan);
  const labels = readLabels(f.path(".github/labels.yml")).map(label => label.name);
  assert.ok(labels.includes(marker));
  for (const form of ["bug_report", "feature_request", "technical_task"]) {
    const intake = parse(f.read(".github/ISSUE_TEMPLATE/" + form + ".yml")).labels;
    assert.ok(intake.includes("status: needs-triage"));
    assert.ok(!intake.includes(marker));
    assert.ok(intake.every(label => labels.includes(label)));
  }
  const inputs = f.inputs();
  assert.equal(inputs["days-before-close"], -1);
  assert.equal(inputs["remove-stale-when-updated"], true);
  for (const [type, days] of [["issue", 90], ["pr", 30]]) {
    assert.equal(inputs[`days-before-${type}-stale`], days);
    assert.equal(inputs[`days-before-${type}-close`], -1);
    assert.equal(inputs[`stale-${type}-label`], marker);
    assert.ok(inputs[`stale-${type}-message`].includes(days + " days"));
    assert.equal(inputs[`close-${type}-message`], undefined);
    const exempt = inputs[`exempt-${type}-labels`].split(",");
    assert.deepEqual(exempt, ["priority: critical", "status: blocked", "status: in-progress"]);
    assert.ok(exempt.every(label => labels.includes(label)));
  }
  assert.ok(f.plan().report.operations.every(op => op.action === "skip"));
  assert.deepEqual(applyPlan(f.plan(true)), []);
});

// Check the inputs that govern each lifecycle case, without running a scheduled
// action against real issues or reproducing its internal scheduler.
test("issue and PR lifecycle fixtures keep intake, inactivity and reactivation separate", t => {
  const f = fixture(t);
  f.configure({ enabled: true });
  applyPlan(f.plan());
  const inputs = f.inputs();
  for (const type of ["issue", "pr"]) {
    const intake = type === "issue" ? parse(f.read(".github/ISSUE_TEMPLATE/bug_report.yml")).labels : [];
    const stale = inputs[`stale-${type}-label`];
    const exempt = inputs[`exempt-${type}-labels`].split(",");
    const ready = ["status: ready", "priority: medium"];
    const inactive = [...ready, marker];
    assert.ok(!intake.includes(stale), "new intake is not stale");
    assert.ok(inputs[`days-before-${type}-stale`] > 0);
    assert.ok(!ready.some(label => exempt.includes(label)), "inactive ready work can be flagged");
    assert.ok(inactive.includes(stale));
    assert.equal(inputs[`days-before-${type}-close`], -1, "already stale work stays open");
    assert.equal(inputs["remove-stale-when-updated"], true);
    assert.deepEqual(inactive.filter(label => label !== stale), ready, "reactivation preserves other labels");
    for (const label of ["priority: critical", "status: blocked", "status: in-progress"]) {
      assert.ok(exempt.includes(label), `${type} exempts ${label}`);
    }
  }
});

test("preserves legacy workflows and advises on missing labels before explicit replacement", t => {
  const f = fixture(t);
  const legacy = 'stale-issue-label: "status: needs-triage"';
  mkdirSync(f.path(".github/workflows"), { recursive: true });
  writeFileSync(f.path(workflow), legacy);
  f.configure({ enabled: false });
  assert.ok(f.plan(true).report.operations.some(op => op.action === "preserve" && op.resource === workflow));
  applyPlan(f.plan(true));
  assert.equal(f.read(workflow), legacy);
  f.configure({ enabled: true });
  const plan = f.plan();
  assert.ok(plan.report.operations.some(op => op.action === "manual" &&
    op.resource.includes(marker) && op.resource.includes("sync labels")));
  assert.ok(plan.report.operations.some(op => op.action === "preserve" && op.resource === workflow));
  applyPlan(plan);
  assert.equal(f.read(workflow), legacy);
  assert.ok(!f.read(".github/labels.yml").includes(marker));
  const forced = f.plan(true);
  assert.equal(f.read(workflow), legacy);
  assert.ok(forced.report.operations.some(op => op.action === "update" && op.resource === workflow));
  applyPlan(forced);
  assert.equal(f.inputs()["stale-issue-label"], marker);
  assert.ok(f.read(".github/labels.yml").includes(marker));
  const existing = f.read(workflow);
  f.configure({ enabled: false });
  applyPlan(f.plan(true));
  assert.equal(f.read(workflow), existing);
});

test("preserved custom labels with the marker require no duplicate and cannot be overwritten by a stale plan", t => {
  const f = fixture(t);
  f.configure({ enabled: true });
  mkdirSync(f.path(".github"));
  const labels = f.path(".github/labels.yml");
  const original = 'labels: [{name: "attention: stale", color: abcdef, description: Custom}]';
  writeFileSync(labels, original);
  const plan = f.plan();
  assert.ok(!plan.report.operations.some(op => op.action === "manual"));
  f.configure({ enabled: true, pullRequests: { daysBeforeClose: 3 } });
  assert.throws(() => applyPlan(plan), /changed/);
  assert.equal(existsSync(f.path(workflow)), false);
  applyPlan(f.plan());
  assert.equal(f.read(".github/labels.yml"), original);
});

test("custom label paths receive a manual sync instruction without overwriting local definitions", t => {
  const f = fixture(t);
  f.configure({ enabled: true }, { labelsFile: "custom.yml" });
  writeFileSync(f.path("custom.yml"), "labels: []");
  const plan = f.plan();
  assert.ok(plan.report.operations.some(op => op.action === "manual" && op.resource.includes("custom.yml")));
  applyPlan(plan);
  assert.equal(f.read("custom.yml"), "labels: []");
});

test("invalid settings stop generation before writing files", t => {
  const f = fixture(t);
  for (const [settings, field] of [
    [null, ""], [true, ""], [{ enabled: "yes" }, ".enabled"],
    [{ enable: true }, ".enable"], [{ issues: [] }, ".issues"],
    [{ pullRequests: null }, ".pullRequests"],
    [{ issues: { close: 1 } }, ".issues.close"],
    [{ issues: { notify: 1 } }, ".issues.notify"],
    [{ issues: { daysBeforeStale: 0 } }, ".issues.daysBeforeStale"],
    [{ pullRequests: { daysBeforeClose: -2 } }, ".pullRequests.daysBeforeClose"],
    [{ issues: { daysBeforeClose: 1.5 } }, ".issues.daysBeforeClose"],
    [{ pullRequests: { daysBeforeStale: "90" } }, ".pullRequests.daysBeforeStale"],
    [{ issues: { daysBeforeStale: -1, daysBeforeClose: 5 } }, ".issues.daysBeforeClose"],
    [{ exemptLabels: "blocked" }, ".exemptLabels"],
    [{ exemptLabels: ["blocked", "BLOCKED"] }, ".exemptLabels[1]"],
    ...["", " a", "a,b", "a\nb", "${{ github.token }}", marker, 1].map(label =>
      [{ exemptLabels: [label] }, ".exemptLabels[0]"]),
  ]) {
    f.configure(settings);
    assert.throws(() => f.plan(true), error => error.message.includes("Invalid github.stale" + field + ":"));
    assert.equal(existsSync(f.path(".github")), false);
  }
});

test("partial overrides keep issue and PR closure and comments independent", t => {
  const f = fixture(t);
  f.configure({
    enabled: true, issues: { daysBeforeClose: 7 }, pullRequests: { notify: false },
    exemptLabels: ["team: Platform #1"],
  });
  applyPlan(f.plan());
  const inputs = f.inputs();
  assert.equal(inputs["days-before-issue-stale"], 90);
  assert.equal(inputs["days-before-issue-close"], 7);
  assert.equal(inputs["days-before-pr-close"], -1);
  assert.match(inputs["stale-issue-message"], /90 days.*7 days/);
  assert.match(inputs["close-issue-message"], /7 days/);
  assert.equal(inputs["stale-pr-message"], undefined);
  assert.equal(inputs["exempt-pr-labels"], "team: Platform #1");
  f.configure({
    enabled: true, exemptLabels: [], issues: { daysBeforeStale: -1 },
    pullRequests: { daysBeforeStale: 5, daysBeforeClose: 1 },
  });
  const replacement = f.plan(true);
  assert.match(replacement.report.operations.find(op => op.resource === workflow).reason,
    /Issues: disabled.*PRs: mark after 5 days, notify, auto-close after another 1 day/);
  applyPlan(replacement);
  const updated = f.inputs();
  assert.equal(updated["days-before-issue-stale"], -1);
  assert.equal(updated["days-before-issue-close"], -1);
  assert.equal(updated["stale-issue-message"], undefined);
  assert.equal(updated["exempt-issue-labels"], "");
  assert.match(updated["stale-pr-message"], /5 days.*1 day without/);
  assert.match(updated["close-pr-message"], /1 day without/);
  assert.equal(resolveConfig({}).github.stale.issues.daysBeforeClose, -1);
});
