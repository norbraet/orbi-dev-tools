#!/usr/bin/env node

import { basename } from "node:path";
import { validateCommitMessage } from "../src/validate-commit-message.mjs";
import { forbidProtectedBranch } from "../src/forbid-protected-branch.mjs";
import { createPullRequest } from "../src/create-pr.mjs";
import { promoteRelease } from "../src/promote-release.mjs";
import { executeInvocation, printResult, hasAutomationFlag, supportsCommand } from "../src/cli-result.mjs";

const commands = {
  "validate-commit-message": validateCommitMessage,
  "forbid-protected-branch": forbidProtectedBranch,
  "create-pr": createPullRequest,
  "promote-release": promoteRelease,
};

function printUsage() {
  console.log(`Usage: ${basename(process.argv[1])} <command> [options]

Commands:
  capabilities
  preview-pr [--base <branch>] [--draft]
  config validate
  config show [--only <scope,scope,...>] [--base <branch>]
  validate-commit-message <file> | --message <message>
  forbid-protected-branch [--operation <name>]
  create-pr [--base <branch>] [gh pr create options]
  promote-release [gh pr create options]
  bootstrap-github [--only <scope,scope,...>] [--dry-run] (v1: select scopes explicitly)
  init-github [--force] [--dry-run]

Automation: --json (implies --non-interactive), --non-interactive, --output-version=1.
Use capabilities for supported commands. Automated init-github and bootstrap-github
require --dry-run or --apply. preview-pr only reads local files and Git refs.

Configuration: .orbi-dev-tools.json in the current project or a parent directory.`);
}

const args = process.argv.slice(2);
const [command, ...arguments_] = args;
const json = args.some(arg => arg === "--json" || arg.startsWith("--json="));
const commandHelp = arguments_.length === 1 && ["--help", "-h"].includes(arguments_[0]);
if (hasAutomationFlag(args) || (supportsCommand(command) && !commandHelp)) {
  const { response, exitCode } = executeInvocation(args);
  if (json) console.log(JSON.stringify(response));
  else printResult(response);
  process.exitCode = exitCode;
} else if (!command || command === "--help" || command === "-h" || commandHelp) {
  printUsage();
  process.exitCode = command ? 0 : 2;
} else if (!Object.hasOwn(commands, command)) {
  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exitCode = 2;
} else {
  try {
    await commands[command](arguments_);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
