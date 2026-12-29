import { readFileSync } from "node:fs";
import { parseOptions } from "../cli/arguments.mjs";
import { loadConfig } from "../config/config.mjs";
import { conventionalCommitHeaderIsValid } from "./conventional-commits.mjs";

export async function validateCommitMessage(arguments_) {
  const { values, positionals } = parseOptions(arguments_, { message: { type: "string" } }, true);
  if (positionals.length !== (values.message === undefined ? 1 : 0)) {
    throw new Error("Provide either one commit-message file or --message <message>.");
  }
  const { config } = loadConfig();
  const message = values.message ?? readFileSync(positionals[0], "utf8").split(/\r?\n/, 1)[0];
  if (!message)
    throw new Error("Expected a commit-message file path or --message.");
  if (
    conventionalCommitHeaderIsValid(
      message.replace(/\r$/, ""),
      config.commits.allowedTypes,
    )
  )
    return;
  throw new Error(
    `Invalid commit message. Use type(optional-scope)!?: description. Allowed types: ${config.commits.allowedTypes.join(", ")}.`,
  );
}
