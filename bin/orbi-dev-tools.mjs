#!/usr/bin/env node

import { basename } from "node:path";
import { validateCommitMessage } from "../src/validate-commit-message.mjs";
import { forbidProtectedBranch } from "../src/forbid-protected-branch.mjs";
import { createPullRequest } from "../src/create-pr.mjs";
import { promoteRelease } from "../src/promote-release.mjs";
import { bootstrapGitHub } from "../src/bootstrap-github.mjs";
import { initializeGitHub } from "../src/init-github.mjs";
import { inspectConfig } from "../src/config-inspection.mjs";

const commands = {
  config: inspectConfig,
  "validate-commit-message": validateCommitMessage,
  "forbid-protected-branch": forbidProtectedBranch,
  "create-pr": createPullRequest,
  "promote-release": promoteRelease,
  "bootstrap-github": bootstrapGitHub,
  "init-github": initializeGitHub,
};

function printUsage() {
  console.log(`Usage: ${basename(process.argv[1])} <command> [options]

Commands:
  config validate
  config show [--only <scope,scope,...>] [--base <branch>]
  validate-commit-message <file> | --message <message>
  forbid-protected-branch [--operation <name>]
  create-pr [--base <branch>] [gh pr create options]
  promote-release [gh pr create options]
  bootstrap-github [--only <scope,scope,...>] [--dry-run] (v1: select scopes explicitly)
  init-github [--force] [--dry-run]

Configuration: .orbi-dev-tools.json in the current project or a parent directory.`);
}

const [command, ...arguments_] = process.argv.slice(2);
if (!command || command === "--help" || command === "-h") {
  printUsage();
  process.exitCode = command ? 0 : 2;
} else if (!Object.hasOwn(commands, command)) {
  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exitCode = 2;
} else if (arguments_.length === 1 && ["--help", "-h"].includes(arguments_[0])) {
  printUsage();
} else {
  try {
    await commands[command](arguments_);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
