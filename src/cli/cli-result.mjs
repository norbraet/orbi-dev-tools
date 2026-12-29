import { readFileSync } from "node:fs";
import { parseOptions } from "./arguments.mjs";
import { inspectConfig, printConfig } from "../config/config-inspection.mjs";
import { initializationOptions, planInitialization } from "../github/init-github.mjs";
import { bootstrapOptions, planBootstrap } from "../github/bootstrap-github.mjs";
import { previewPullRequest } from "../git/create-pr.mjs";
import { runUnattended } from "../command.mjs";
import { applyPlan } from "../planning/plan-execution.mjs";
import { printPlan } from "../planning/plan-output.mjs";
import { problem, diagnostic, publicResult } from "../diagnostics.mjs";

const automation = {
  json: { type: "boolean" }, "non-interactive": { type: "boolean" },
  apply: { type: "boolean" }, "output-version": { type: "string" },
};
const commands = {
  capabilities: { modes: ["read"], run: capabilities },
  "config validate": { modes: ["read"], run: inspectConfig },
  "config show": {
    modes: ["read"], options: { only: { type: "string" }, base: { type: "string" } },
    run: (values, context) => inspectConfig(values, context, true),
  },
  "preview-pr": {
    modes: ["preview"], options: { base: { type: "string", short: "B" }, draft: { type: "boolean" } },
    run: previewPullRequest,
  },
  "init-github": {
    modes: ["preview", "apply"], options: initializationOptions,
    plan: (values, context) => planInitialization({ ...context, force: values.force }),
  },
  "bootstrap-github": {
    modes: ["preview", "apply"], options: bootstrapOptions,
    plan: (values, context) => planBootstrap({ ...context, selected: values.only?.split(",") }),
  },
};

function capabilities() {
  const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const supported = Object.entries(commands).map(([name, { modes }]) =>
    ({ name, modes, json: true, nonInteractive: true }));
  return { result: { cliVersion: version, outputVersions: [1], commands: supported } };
}

export function hasAutomationFlag(args) {
  return args.some(arg => arg.startsWith("--") && Object.hasOwn(automation, arg.slice(2).split("=", 1)[0]));
}

export function supportsCommand(name) {
  return name === "config" || Object.hasOwn(commands, name);
}

// Allow flags before or after a command. Validate its options before any discovery.
const allOptions = Object.assign({}, automation, ...Object.values(commands).map(cmd => cmd.options));

function parseInvocation(args, response) {
  const { values, positionals } = parseOptions(args, allOptions, true);
  const [command, action] = positionals;
  const name = command === "config" ? "config " + action : command;
  if (!Object.hasOwn(commands, name) || command.includes(" ")) {
    throw problem("COMMAND_UNSUPPORTED", "This command does not support structured execution.");
  }
  response.command = name;
  const handler = commands[name];
  if (positionals.length !== (command === "config" ? 2 : 1)) {
    throw problem("USAGE_INVALID", "Unexpected command argument.");
  }
  for (const key of Object.keys(values)) {
    if (!Object.hasOwn(automation, key) && !Object.hasOwn(handler.options ?? {}, key)) {
      throw problem("USAGE_INVALID", "Unsupported option --" + key + ".");
    }
  }
  if (values["output-version"] !== undefined && values["output-version"] !== "1") {
    throw problem("OUTPUT_VERSION_UNSUPPORTED", "Unsupported output version.");
  }
  response.mode = handler.plan && !values["dry-run"] ? "apply" : handler.modes[0];
  if (values.apply && response.mode !== "apply") throw problem("USAGE_INVALID", "Cannot combine --apply with a preview or read.");
  const unattended = values.json || values["non-interactive"] || values["output-version"];
  if (response.mode === "apply" && unattended && !values.apply) {
    throw problem("APPROVAL_REQUIRED", "Choose --dry-run or --apply explicitly.");
  }
  return { handler, values };
}

function executePlan(response, plan) {
  const { target, root, scopes, operations } = plan.report;
  response.target = { repository: target, root };
  const result = { scopes, operations, completed: [], failed: null, pending: [] };
  response.result = result;
  for (const op of operations) {
    if (op.action === "manual") response.warnings.push({
      code: "MANUAL_STEP", message: op.resource + (op.reason ? " — " + op.reason : ""),
    });
  }
  try {
    result.completed = applyPlan(plan, { preview: response.mode === "preview" }).map(op => op.id);
  } catch (error) {
    if (!error.failed) throw error;
    result.completed = error.completed.map(op => op.id);
    result.failed = error.failed.id;
    result.pending = error.pending.map(op => op.id);
    throw error.cause;
  }
}

// The returned document never contains private state, callbacks or raw child output.
export function executeInvocation(args, options = {}) {
  const response = { schemaVersion: 1, command: null, mode: null, status: "success",
    target: null, result: null, warnings: [], errors: [] };
  let exitCode = 0;
  try {
    const { handler, values } = parseInvocation(args, response);
    const context = { execute: runUnattended, ...options };
    if (handler.plan) executePlan(response, handler.plan(values, context));
    else Object.assign(response, handler.run(values, context));
  } catch (error) {
    const { issue, exit } = diagnostic(error);
    response.errors.push(issue);
    if (error.discovered?.length && !response.result) {
      response.result = { operations: error.discovered, discoveryIncomplete: true, completed: [] };
    }
    const partial = response.result?.completed?.length || response.result?.discoveryIncomplete;
    response.status = partial ? "partial" : exit === 3 ? "blocked" : "failure";
    exitCode = partial ? 4 : exit;
    // Keep established text-only exit behavior for existing scripts.
    if (!hasAutomationFlag(args) && ["config", "init-github", "bootstrap-github"].includes(args[0]) && !partial) {
      exitCode = 1;
    }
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
