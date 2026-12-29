import assert from "node:assert/strict";
import test from "node:test";
import { createPlan } from "../../src/planning/plan.mjs";
import { applyPlan } from "../../src/planning/plan-execution.mjs";

test("a stale snapshot invalidates the plan even if the operation names still match", () => {
  let state = 1;
  let writes = 0;
  const plan = createPlan(add => {
    add("test", "update", "file", { state, apply() { writes++; } });
    return { target: "test", scopes: ["test"] };
  });
  state++;
  assert.throws(() => applyPlan(plan), /changed/);
  assert.equal(writes, 0);
});

test("failure reports completed, failed and pending operations and stops immediately", () => {
  const calls = [];
  const plan = createPlan(add => {
    for (const resource of ["one", "two", "three"]) {
      add("test", "create", resource, { apply() {
        calls.push(resource);
        if (resource === "two") throw new Error("Permission denied");
      } });
    }
    return { target: "test", scopes: ["test"] };
  });
  assert.throws(() => applyPlan(plan), error => {
    assert.match(error.message, /Permission denied[\s\S]*PENDING .*three[\s\S]*preview before retrying/);
    assert.equal(error.completed[0].resource, "one");
    assert.equal(error.failed.resource, "two");
    assert.equal(error.pending[0].resource, "three");
    return true;
  });
  assert.deepEqual(calls, ["one", "two"]);
});
