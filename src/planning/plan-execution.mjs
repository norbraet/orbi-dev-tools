import { printPlan } from "./plan-output.mjs";
import { problem } from "../diagnostics.mjs";

export function applyPlan(plan, { preview = false } = {}) {
  const { operations } = plan.report;
  const conflicts = operations.filter(op => op.action === "conflict");
  if (conflicts.length) {
    const reasons = conflicts.map(op => op.reason ?? op.resource);
    throw problem("PLAN_CONFLICT", "Resolve conflicts and run a new preview. No changes were made.\n" +
      [...new Set(reasons)].join("\n"));
  }
  if (preview || !operations.some(op => ["create", "update"].includes(op.action))) return [];
  const writes = plan.verify();
  const completed = [];
  for (const [index, { operation, apply }] of writes.entries()) {
    try {
      apply();
    } catch (cause) {
      const pending = writes.slice(index + 1).map(write => write.operation);
      const message = [
        `FAILED [${operation.scope}] ${operation.resource}: ${cause.message}`,
        ...pending.map(op => `PENDING [${op.scope}] ${op.resource}`),
        `${completed.length} completed, 1 failed, ${pending.length} pending.`,
        "Inspect the target and run a new preview before retrying. Earlier changes were not rolled back.",
      ].join("\n");
      throw Object.assign(new Error(message, { cause }), { completed, failed: operation, pending });
    }
    completed.push(operation);
  }
  return completed;
}

export function runPlan(plan, preview) {
  printPlan(plan.report, preview);
  if (!preview) {
    const completed = applyPlan(plan);
    for (const op of completed) console.log(`COMPLETED [${op.scope}] ${op.resource}`);
    return completed;
  }
}
