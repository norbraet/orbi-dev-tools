import { readFileSync } from "node:fs";
import { inspectConfig, printConfig } from "./config-inspection.mjs";
import { initializeGitHub } from "./init-github.mjs";
import { bootstrapGitHub } from "./bootstrap-github.mjs";
import { previewPullRequest } from "./create-pr.mjs";
import { runUnattended } from "./command.mjs";
import { applyPlan } from "./plan-execution.mjs";
import { printPlan } from "./plan-output.mjs";
import { problem, diagnostic, publicResult } from "./diagnostics.mjs";

const modes = {
  capabilities: ["read"],
  "config validate": ["read"],
  "config show": ["read"],
  "preview-pr": ["preview"],
  "init-github": ["preview", "apply"],
  "bootstrap-github": ["preview", "apply"],
};
const globalOptions = new Set(["--json", "--non-interactive", "--apply", "--output-version"]);
const optionName = arg => arg.split("=", 1)[0];

export function usesContract(args) {
  return args[0] === "config" || Object.hasOwn(modes, args[0]) ||
    args.some(arg => globalOptions.has(optionName(arg)));
}

function capabilities() {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return { cliVersion: version, outputVersions: [1], commands: Object.entries(modes).map(([name, modes]) =>
    ({ name, modes, json: true, nonInteractive: true })) };
}

function parseInvocation(args, response) {
  const flags = new Set();
  const rest = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--") throw problem("USAGE_INVALID", "Unexpected end of options.");
    const name = optionName(arg);
    if (!globalOptions.has(name)) {
      rest.push(arg);
      continue;
    }
    if (flags.has(name)) throw problem("USAGE_INVALID", "Duplicate option " + name + ".");
    flags.add(name);
    if (name === "--output-version") {
      const version = arg === name ? args[++index] : arg.slice(name.length + 1);
      if (version !== "1") throw problem("OUTPUT_VERSION_UNSUPPORTED", "Unsupported output version.");
    } else if (arg !== name) throw problem("USAGE_INVALID", name + " takes no value.");
  }
  const command = rest.shift();
  const name = command === "config" ? "config " + rest[0] : command;
  if (!Object.hasOwn(modes, name) || command.includes(" ")) {
    throw problem("COMMAND_UNSUPPORTED", "This command does not support structured execution.");
  }
  response.command = name;
  const unattended = flags.has("--json") || flags.has("--non-interactive") || flags.has("--output-version");
  const apply = flags.has("--apply");
  const preview = rest.includes("--dry-run");
  response.mode = modes[name].length === 1 ? modes[name][0] : preview ? "preview" : "apply";
  if (apply && response.mode !== "apply") throw problem("USAGE_INVALID", "Cannot combine --apply with a preview or read.");
  if (unattended && response.mode === "apply" && !apply) {
    throw problem("APPROVAL_REQUIRED", "Choose --dry-run or --apply explicitly.");
  }
  return { command, rest };
}

function executePlan(response, plan, preview) {
  const { target, root, scopes, operations } = plan.report;
  response.target = { repository: target, root };
  const result = { scopes, operations, completed: [], failed: null, pending: [] };
  response.result = result;
  for (const op of operations) {
    if (op.action === "manual") response.warnings.push({
      code: "MANUAL_STEP", message: op.resource + (op.reason ? " — " + op.reason : ""),
    });
  }
  if (operations.some(op => op.action === "conflict")) {
    throw problem("PLAN_CONFLICT", "The plan contains conflicts. No changes were made.");
  }
  if (response.mode === "preview" || preview) return;
  try {
    result.completed = applyPlan(plan).map(op => op.id);
  } catch (error) {
    if (error.failed) {
      result.completed = error.completed.map(op => op.id);
      result.failed = error.failed.id;
      result.pending = error.pending.map(op => op.id);
      throw error.cause;
    }
    throw error;
  }
}

// The returned document never contains private state, callbacks or raw child output.
export async function executeInvocation(args, options = {}) {
  const response = { schemaVersion: 1, command: null, mode: null, status: "success",
    target: null, result: null, warnings: [], errors: [] };
  let exitCode = 0;
  try {
    const { command, rest } = parseInvocation(args, response);
    const context = { execute: runUnattended, ...options };
    if (command === "capabilities") {
      if (rest.length) throw problem("USAGE_INVALID", "Unexpected capabilities argument.");
      response.result = capabilities();
    } else if (command === "config") {
      Object.assign(response, inspectConfig(rest, context));
    } else if (command === "preview-pr") {
      Object.assign(response, previewPullRequest(rest, context));
    } else if (command === "init-github" || command === "bootstrap-github") {
      const prepare = command === "init-github" ? initializeGitHub : bootstrapGitHub;
      await prepare(rest, context, (plan, preview) => executePlan(response, plan, preview));
    } else {
      throw problem("COMMAND_UNSUPPORTED", "No handler for this command.");
    }
  } catch (error) {
    const usage = error.code?.startsWith("ERR_PARSE_ARGS_");
    const { issue, exit } = diagnostic(usage ? problem("USAGE_INVALID", error.message) : error);
    response.errors.push(issue);
    if (error.discovered?.length && !response.result) {
      response.result = { operations: error.discovered, discoveryIncomplete: true, completed: [] };
    }
    const partial = response.result?.completed?.length || response.result?.discoveryIncomplete;
    response.status = partial ? "partial" : exit === 3 ? "blocked" : "failure";
    exitCode = partial ? 4 : exit;
    // Keep established text-only exit behavior for existing scripts.
    if (!args.some(arg => globalOptions.has(optionName(arg))) && response.command && !partial &&
        response.command !== "preview-pr" && response.command !== "capabilities") exitCode = 1;
  }
  return { response: publicResult(response), exitCode };
}

export function printResult({ command, mode, target, result, warnings, errors }) {
  if (result?.operations) {
    printPlan({ target: target?.repository ?? "unknown", root: target?.root, scopes: result.scopes ?? [],
      operations: result.operations, discoveryIncomplete: result.discoveryIncomplete },
      mode === "preview");
    const resources = new Map(result.operations.map(op => [op.id, op.resource]));
    for (const id of result.completed) console.log("COMPLETED", resources.get(id));
    if (result.failed) console.error("FAILED", resources.get(result.failed));
    for (const id of result.pending ?? []) console.error("PENDING", resources.get(id));
  } else if (result && command === "capabilities") {
    console.log("Orbi", result.cliVersion, "— JSON v1");
    for (const item of result.commands) console.log(item.name, item.modes.join(", "));
  } else if (result && command === "preview-pr") {
    console.log(`${result.head} -> ${result.base} (${result.range})${result.draft ? " [draft]" : ""}`);
    console.log(result.title + "\n\n" + result.body);
  } else if (result) printConfig(result);
  for (const warning of warnings) if (warning.code !== "MANUAL_STEP") console.error(warning.message);
  for (const error of errors) console.error(error.message, error.remedy);
}
