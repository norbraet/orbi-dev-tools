import { spawnSync } from "node:child_process";

export function run(
  command,
  arguments_,
  { cwd = process.cwd(), dryRun = false, capture = false, env, input } = {},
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
    env: { ...process.env, ...env },
  });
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
