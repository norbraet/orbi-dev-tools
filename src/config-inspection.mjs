import { parseOptions } from "./arguments.mjs";
import { workflows } from "./capabilities.mjs";
import { loadConfig } from "./config.mjs";

// Only resolved, validated fields reach this formatter. Do not dump raw JSON,
// environment variables, error causes or private plan snapshots.
function setting(value) {
  if (value === undefined) return "(unset)";
  const text = JSON.stringify(value);
  return /(?:github_pat_|gh[pousr]_|glpat-|npm_|\bsk-|bearer |token=|password=|:\/\/[^/]*@)/i.test(text)
    ? "[redacted]" : text;
}

export function inspectConfig([action, ...args]) {
  if (!["validate", "show"].includes(action)) {
    throw new Error("Use config validate or config show.");
  }
  const { values } = parseOptions(args, action === "show" ? {
    only: { type: "string" }, base: { type: "string" },
  } : {});
  const { config, origins, base } = loadConfig(process.cwd(), {
    selected: values.only?.split(","), base: values.base,
  });
  console.log(`Configuration valid (schema ${config.schemaVersion ?? "legacy"}, profile ${config.profile ?? "none"}, ${config.branches.strategy ?? "promotion"})`);
  if (action === "validate") return;
  for (const [path, origin] of Object.entries(origins)) {
    const value = path.split(".").reduce((object, key) => object[key], config);
    console.log(`${path} = ${setting(value)} (${origin})`);
  }
  console.log(`create-pr.base = ${setting(base)} (${values.base ? "flag --base" : "branches.integration"})`);
  const selected = config.capabilities?.workflows ?? Object.keys(workflows);
  console.log("Local generation requires github.owner and github.repositoryName.");
  if (config.capabilities?.githubFiles ?? true) console.log("Generate local GitHub definitions and templates.");
  for (const name of selected) {
    const { file, effect } = workflows[name];
    console.log(`.github/${file} — ${effect}`);
  }
  if (config.github.stale.enabled) console.log("Inactivity workflow — sync the marker label before activation.");
  if (config.github.bootstrap.length) console.log("Remote changes require a separate authenticated bootstrap-github invocation.");
}
