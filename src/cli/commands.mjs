import { readFileSync } from "node:fs";
import { inspectConfig } from "../config/config-inspection.mjs";
import { planInitialization } from "../github/init-github.mjs";
import { planBootstrap } from "../github/bootstrap-github.mjs";
import { createPullRequest, previewPullRequest } from "../git/create-pr.mjs";
import { forbidProtectedBranch } from "../git/forbid-protected-branch.mjs";
import { promoteRelease } from "../git/promote-release.mjs";
import { validateCommitMessage } from "../git/validate-commit-message.mjs";

const commands = {
  capabilities: { modes: ["read"], run: capabilities },
  "config validate": { modes: ["read"], run: inspectConfig },
  "config show": {
    usage: "[--only <scope,scope,...>] [--base <branch>]",
    modes: ["read"],
    options: { only: { type: "string" }, base: { type: "string" } },
    run: (values, context) => inspectConfig(values, context, true),
  },
  "preview-pr": {
    usage: "[--base <branch>] [--draft]",
    modes: ["preview"],
    options: { base: { type: "string", short: "B" }, draft: { type: "boolean" } },
    run: previewPullRequest,
  },
  "init-github": {
    usage: "[--force] [--dry-run]",
    modes: ["preview", "apply"],
    options: { force: { type: "boolean" }, "dry-run": { type: "boolean" } },
    plan: (values, context) => planInitialization({ ...context, force: values.force }),
  },
  "bootstrap-github": {
    usage: "[--only <scope,scope,...>] [--dry-run] (v1: select scopes explicitly)",
    modes: ["preview", "apply"],
    options: { "dry-run": { type: "boolean" }, only: { type: "string" } },
    plan: (values, context) => planBootstrap({ ...context, selected: values.only?.split(",") }),
  },
  "validate-commit-message": {
    usage: "<file> | --message <message>",
    runText: validateCommitMessage,
  },
  "forbid-protected-branch": {
    usage: "[--operation <name>]",
    runText: forbidProtectedBranch,
  },
  "create-pr": {
    usage: "[--base <branch>] [gh pr create options]",
    runText: createPullRequest,
  },
  "promote-release": {
    usage: "[gh pr create options]",
    runText: promoteRelease,
  },
};

const entries = Object.entries(commands);
export const structuredCommands = entries.filter(([, command]) => command.modes);
export const commandUsage = entries.map(([name, { usage }]) =>
  "  " + name + (usage ? " " + usage : "")).join("\n");

export function getCommand(name) {
  return Object.hasOwn(commands, name) ? commands[name] : undefined;
}

function capabilities() {
  const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const supported = structuredCommands.map(([name, { modes }]) =>
    ({ name, modes, json: true, nonInteractive: true }));
  return { result: { cliVersion: version, outputVersions: [1], commands: supported } };
}
