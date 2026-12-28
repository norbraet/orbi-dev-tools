import { isDeepStrictEqual } from "node:util";

// Only report is public data. Keep snapshots and write callbacks out of output.
export function createPlan(discover) {
  function collect() {
    const operations = [];
    const writes = [];
    const snapshots = [];
    function add(scope, action, resource, { reason, dependsOn = [], state, apply } = {}) {
      const id = scope + ":" + (operations.length + 1);
      const operation = { id, scope, action, resource, reason, dependsOn };
      if (!["create", "update", "preserve", "skip", "conflict", "manual"].includes(action) ||
          (["create", "update"].includes(action) ? typeof apply !== "function" : apply !== undefined)) {
        throw new Error("Invalid write operation for " + resource);
      }
      for (const dependency of dependsOn) {
        if (!writes.some(write => write.operation.id === dependency)) {
          throw new Error("Missing prerequisite for " + resource);
        }
      }
      operations.push(operation);
      snapshots.push(state);
      if (apply) writes.push({ operation, apply });
      return id;
    }
    const { target, scopes, state } = discover(add);
    return { report: { target, scopes, operations }, snapshot: structuredClone([state, snapshots]), writes };
  }

  const { report, snapshot } = collect();
  return {
    get report() {
      return structuredClone(report);
    },
    verify() {
      const current = collect();
      if (!isDeepStrictEqual(report, current.report) || !isDeepStrictEqual(snapshot, current.snapshot)) {
        throw new Error("Target or resource state changed. Run a new preview before applying.");
      }
      return current.writes;
    },
  };
}
