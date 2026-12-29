import { basename } from "node:path";
import { executeInvocation, printResult, hasAutomationFlag } from "./cli-result.mjs";
import { commandUsage, getCommand } from "./commands.mjs";

function printUsage() {
  console.log(`Usage: ${basename(process.argv[1])} <command> [options]

Commands:
${commandUsage}

Automation: --json (implies --non-interactive), --non-interactive, --output-version=1.
Use capabilities for supported commands. Automated init-github and bootstrap-github
require --dry-run or --apply. preview-pr only reads local files and Git refs.

Configuration: .orbi-dev-tools.json in the current project or a parent directory.`);
}

const args = process.argv.slice(2);
const [command, ...arguments_] = args;
const handler = getCommand(command);
const json = args.some(arg => arg === "--json" || arg.startsWith("--json="));
const commandHelp = arguments_.length === 1 && ["--help", "-h"].includes(arguments_[0]);
if (hasAutomationFlag(args) || ((command === "config" || handler?.modes) && !commandHelp)) {
  const { response, exitCode } = executeInvocation(args);
  if (json) console.log(JSON.stringify(response));
  else printResult(response);
  process.exitCode = exitCode;
} else if (!command || command === "--help" || command === "-h" || commandHelp) {
  printUsage();
  process.exitCode = command ? 0 : 2;
} else if (!handler?.runText) {
  console.error(`Unknown command: ${command}`);
  printUsage();
  process.exitCode = 2;
} else {
  try {
    await handler.runText(arguments_);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
