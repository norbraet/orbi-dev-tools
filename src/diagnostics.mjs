import { stripVTControlCharacters } from "node:util";

// Public codes and remedies are stable. Never serialize Error objects or subprocess streams.
const definitions = {
  COMMAND_UNSUPPORTED: [2, "Run capabilities to find supported commands and modes."],
  OUTPUT_VERSION_UNSUPPORTED: [2, "Use --output-version=1 or install a compatible CLI."],
  USAGE_INVALID: [2, "Check the command's --help and supply the required arguments."],
  CONFIG_INVALID: [1, "Correct the indicated setting and run config validate."],
  CONFIG_VERSION_UNSUPPORTED: [1, "Migrate the configuration or install a compatible CLI."],
  TOOL_NOT_FOUND: [3, "Check the executable on PATH and the working directory."],
  AUTH_REQUIRED: [3, "Authenticate separately and verify gh auth status."],
  GITHUB_PERMISSION_DENIED: [3, "Check the account and permissions on the selected GitHub resource."],
  INPUT_REQUIRED: [3, "Supply the missing input explicitly."],
  APPROVAL_REQUIRED: [3, "Preview with --dry-run or explicitly authorize execution with --apply."],
  PLAN_CONFLICT: [3, "Resolve conflicts and run a fresh preview."],
  PLAN_CHANGED: [3, "Review the changed target and generate a new preview."],
  GIT_DETACHED_HEAD: [3, "Check out the intended local branch."],
  GIT_BRANCH_MISSING: [3, "Verify the base branch locally and refresh its ref before retrying."],
  PR_TEMPLATE_MISSING: [3, "Check pullRequests.template in the project configuration."],
  SUBPROCESS_TIMEOUT: [1, "Check the target state before retrying with a fresh preview.", true],
  SUBPROCESS_FAILED: [1, "Verify the tool, target and credentials before retrying."],
  RESPONSE_INVALID: [1, "Check GitHub CLI output and the selected repository."],
  EXECUTION_FAILED: [1, "Inspect the target and run a fresh preview before retrying."],
};

export function problem(code, message, field) {
  return Object.assign(new Error(message), { publicCode: code, field });
}

export function diagnostic(error) {
  const code = error.publicCode ?? (error.code?.startsWith("ERR_PARSE_ARGS_") ? "USAGE_INVALID" : "EXECUTION_FAILED");
  const [exit, remedy, retryable = false] = definitions[code];
  return { exit, issue: { code, message: error.message, remedy, retryable,
    ...(error.field ? { field: error.field } : {}) } };
}

export function redact(value) {
  if (typeof value !== "string") return value;
  return stripVTControlCharacters(value)
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, "[redacted]")
    .replace(/(\b[a-z][\w+.-]{0,20}:\/\/)[^/\s]+@/gi, "$1[redacted]@")
    .replace(/(?:github_pat_|gh[pousr]_|glpat-|npm_|\bsk-)[\w.-]+/gi, "[redacted]")
    .replace(/\b(?:bearer|basic)\s+\S+/gi, "[redacted]")
    .replace(/((?:token|password|secret|api[_-]?key|authorization)["']?\s*[:=]\s*)[^\r\n]+/gi, "$1[redacted]")
    .replace(/(?![\t\n\r])\p{Cc}/gu, "");
}

export function publicResult(data) {
  return JSON.parse(JSON.stringify(data, (_, value) => redact(value)));
}
