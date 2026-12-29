export function printPlan({ target, root, scopes, operations, discoveryIncomplete }, preview) {
  console.log(`Repository: ${target}` + (root ? " (" + root + ")" : ""));
  console.log(`Scopes: ${scopes.join(", ")}`);
  console.log(preview ? "Mode: dry run" : "Mode: apply");
  const counts = new Map();
  const names = new Map();
  for (const { id, scope, action, resource, reason, dependsOn } of operations) {
    counts.set(action, (counts.get(action) ?? 0) + 1);
    names.set(id, resource);
    const dependency = dependsOn.length
      ? " (depends on creating " + dependsOn.map(key => names.get(key)).join(", ") + ")" : "";
    console.log(`${action.toUpperCase()} [${scope}] ${resource}${dependency}${reason ? " — " + reason : ""}`);
  }
  if (counts.size) {
    console.log("Summary: " + [...counts].map(([key, count]) => count + " " + key).join(", "));
  }
  if (discoveryIncomplete) {
    console.log("Discovery incomplete. No changes were made.");
  } else if (!counts.has("create") && !counts.has("update") && !counts.has("conflict")) {
    console.log("No changes required.");
  }
  if (preview && !discoveryIncomplete) console.log("No changes were made.");
}
