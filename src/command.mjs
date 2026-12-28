import { spawnSync } from "node:child_process";
import { problem } from "./diagnostics.mjs";

export function runUnattended(command, args, options = {}) {
  return run(command, args, { ...options, unattended: true, capture: true });
}

export function run(
  command,
  arguments_,
  { cwd = process.cwd(), dryRun = false, capture = false, env, input, unattended = false, timeout = 30000 } = {},
) {
  if (dryRun) {
    console.log(
      `[dry-run] ${[command, ...arguments_].map(shellQuote).join(" ")}`,
    );
    return "";
  }
  const result = spawnSync(command, arguments_, {
    cwd,
    input,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    ...(unattended && { timeout, killSignal: "SIGKILL", windowsHide: true }),
    env: { ...process.env, ...env, ...(unattended && {
      GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", GH_PAGER: "cat",
      GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "", GIT_PAGER: "cat", GIT_NO_LAZY_FETCH: "1",
      GIT_OPTIONAL_LOCKS: "0", GCM_INTERACTIVE: "Never", NO_COLOR: "1",
    }) },
  });
  if (unattended && (result.error || result.status !== 0)) {
    if (result.error?.code === "ENOENT") throw problem("TOOL_NOT_FOUND", "Cannot start " + command + ".");
    if (result.error?.code === "ETIMEDOUT") throw problem("SUBPROCESS_TIMEOUT", command + " timed out.");
    if (command === "git" && arguments_[0] === "log" && arguments_.includes("--reverse") &&
        /unknown revision|bad revision|ambiguous argument/.test(result.stderr)) {
      throw problem("GIT_BRANCH_MISSING", "Cannot resolve the local commit range.");
    }
    if (command === "gh") {
      if (result.status === 4 || /HTTP 401\b/.test(result.stderr)) {
        throw problem("AUTH_REQUIRED", "GitHub authentication required.");
      }
      if (/HTTP 403\b/.test(result.stderr) && !/rate limit/i.test(result.stderr)) {
        throw problem("GITHUB_PERMISSION_DENIED", "GitHub denied access.");
      }
    }
    throw problem("SUBPROCESS_FAILED", command + " failed" + (result.status ? " with status " + result.status : "") + ".");
  }
  if (result.error) {
    const hint = result.error.code === "ENOENT"
      ? " Check that the tool is on PATH and the working directory exists."
      : "";
    throw new Error(`Cannot run ${command}: ${result.error.message}${hint}`, { cause: result.error });
  }
  if (result.status !== 0) {
    const detail = capture && result.stderr?.trim();
    throw new Error(`${command} exited with status ${result.status}${detail ? ": " + detail : ""}`);
  }
  return capture ? result.stdout.trim() : "";
}

function shellQuote(value) {
  return /[^A-Za-z0-9_./:=@+-]/.test(value) ? JSON.stringify(value) : value;
}
