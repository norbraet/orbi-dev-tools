import { workflows } from "./capabilities.mjs";
import { loadConfig } from "./config.mjs";

export function inspectConfig(values, { cwd = process.cwd() }, show = false) {
  const { config, origins, base } = loadConfig(cwd, {
    selected: values.only?.split(","), base: values.base,
  });
  const { owner, repositoryName, host } = config.github;
  const target = owner && repositoryName ? { repository: host + "/" + owner + "/" + repositoryName } : null;
  const result = { valid: true, configVersion: config.schemaVersion ?? null,
    profile: config.profile ?? null, strategy: config.branches.strategy ?? "promotion" };
  if (!show) return { target, result };
  const settings = {};
  for (const [path, origin] of Object.entries(origins)) {
    const value = path.split(".").reduce((object, key) => object[key], config);
    settings[path] = { value: value ?? null, origin };
  }
  settings["preview-pr.base"] = { value: base, origin: values.base ? "flag --base" : "branches.integration" };
  // Keep the existing v1 key available to configuration inspection callers.
  settings["create-pr.base"] = settings["preview-pr.base"];
  const selected = config.capabilities?.workflows ?? Object.keys(workflows);
  const effects = ["Local generation requires github.owner and github.repositoryName."];
  if (config.capabilities?.githubFiles ?? true) effects.push("Generate local GitHub definitions and templates.");
  for (const name of selected) {
    const { file, effect } = workflows[name];
    effects.push(`.github/${file} — ${effect}`);
  }
  if (config.github.stale.enabled) effects.push("Inactivity workflow — sync the marker label before activation.");
  if (config.github.bootstrap.length) effects.push("Remote changes require a separate authenticated bootstrap-github invocation.");
  return { target, result: { ...result, settings, effects } };
}

export function printConfig(result) {
  console.log(`Configuration valid (schema ${result.configVersion ?? "legacy"}, profile ${result.profile ?? "none"}, ${result.strategy})`);
  for (const [path, { value, origin }] of Object.entries(result.settings ?? {})) {
    const text = value === null ? "(unset)" : value === "[redacted]" ? value : JSON.stringify(value);
    console.log(`${path} = ${text} (${origin})`);
  }
  for (const effect of result.effects ?? []) console.log(effect);
}
