import assert from "node:assert/strict";
import test from "node:test";
import { createPlan } from "../../src/planning/plan.mjs";
import { printPlan } from "../../src/planning/plan-output.mjs";

test("preview reports dependencies and counts without exposing snapshots or applying writes", t => {
  const lines = [];
  t.mock.method(console, "log", line => lines.push(line));
  const plan = createPlan(add => {
    const parent = add("project", "create", "Board", { state: "private", apply: assert.fail });
    add("project", "create", "Priority", { dependsOn: [parent], apply: assert.fail });
    add("project", "manual", "Configure views");
    return { target: "org/repo", scopes: ["project"] };
  });
  printPlan(plan.report, true);
  assert.match(lines.join("\n"), /Priority .*depends on creating Board/);
  assert.ok(lines.includes("Summary: 2 create, 1 manual"));
  assert.doesNotMatch(JSON.stringify(plan.report) + lines.join(""), /private/);
});
