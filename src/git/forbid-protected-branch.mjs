import { parseOptions } from "../cli/arguments.mjs";
import { loadConfig } from "../config/config.mjs";
import { run } from "../command.mjs";

export async function forbidProtectedBranch(arguments_) {
  const { values } = parseOptions(arguments_, { operation: { type: "string" } });
  const operation = values.operation ?? "change";
  const { config, root } = loadConfig();
  const branch = run("git", ["branch", "--show-current"], {
    cwd: root,
    capture: true,
  });
  if (config.branches.protected.includes(branch)) {
    throw new Error(
      `Direct ${operation} on the ${branch} branch is forbidden. Create a feature branch first.`,
    );
  }
}
