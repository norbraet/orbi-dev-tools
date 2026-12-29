import assert from "node:assert/strict";
import test from "node:test";
import { createPlan } from "../../src/planning/plan.mjs";

test("rejects a dependency that cannot execute before its dependent operation", () => {
  assert.throws(() => createPlan(add => {
    add("test", "create", "field", { dependsOn: ["unknown"], apply() {} });
  }), /Missing prerequisite/);
});

test("non-writing operations cannot carry a mutation", () => {
  assert.throws(() => createPlan(add => {
    add("test", "skip", "file", { apply() {} });
  }), /Invalid write/);
});
