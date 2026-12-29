import { parseArgs } from "node:util";
import { validateBranch } from "../config/config-validation.mjs";
import { problem } from "../diagnostics.mjs";

export function parseOptions(args, options, allowPositionals = false) {
  const parsed = parseArgs({ args, options, allowPositionals, tokens: true });
  const seen = new Set();
  for (const token of parsed.tokens) {
    if (token.kind !== "option") continue;
    if (token.value !== undefined && !token.value.trim()) {
      throw problem("USAGE_INVALID", `${token.rawName} requires a nonempty value.`);
    }
    if (seen.has(token.name) && !options[token.name].multiple) {
      throw problem("USAGE_INVALID", `Specify --${token.name} only once.`);
    }
    seen.add(token.name);
  }
  return parsed;
}

// Keep the supported gh pr create flags explicit so a typo fails before Git runs.
const prOptions = {
  assignee: { type: "string", short: "a", multiple: true },
  attach: { type: "string", multiple: true },
  base: { type: "string", short: "B" },
  body: { type: "string", short: "b" },
  "body-file": { type: "string", short: "F" },
  draft: { type: "boolean", short: "d" },
  "dry-run": { type: "boolean" },
  editor: { type: "boolean", short: "e" },
  fill: { type: "boolean", short: "f" },
  "fill-first": { type: "boolean" },
  "fill-verbose": { type: "boolean" },
  head: { type: "string", short: "H" },
  label: { type: "string", short: "l", multiple: true },
  milestone: { type: "string", short: "m" },
  "no-maintainer-edit": { type: "boolean" },
  project: { type: "string", short: "p", multiple: true },
  recover: { type: "string" },
  repo: { type: "string", short: "R" },
  reviewer: { type: "string", short: "r", multiple: true },
  template: { type: "string", short: "T" },
  title: { type: "string", short: "t" },
  web: { type: "boolean", short: "w" },
};

export function parsePullRequestOptions(args, { promotion = false } = {}) {
  const { values, tokens } = parseOptions(args, prOptions);
  if (promotion && (values.base || values.head)) {
    throw new Error("promote-release uses the configured branches. Remove --base and --head.");
  }
  if (values.base) validateBranch("--base", values.base);

  const forwarded = [];
  for (const token of tokens) {
    if (token.kind !== "option" || token.name === "base") continue;
    if (token.inlineValue) {
      forwarded.push(`--${token.name}=${token.value}`);
    } else {
      forwarded.push(token.rawName);
      if (token.value !== undefined) forwarded.push(token.value);
    }
  }
  return { base: values.base, forwarded };
}
