import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseOptions, parsePullRequestOptions } from "./arguments.mjs";
import { problem } from "./diagnostics.mjs";
import { loadConfig } from "./config.mjs";
import {
  branchContainsIssue,
  conventionalCommitHeaderIsValid,
} from "./conventional-commits.mjs";
import { run, runUnattended } from "./command.mjs";

function renderPullRequest(cwd, requestedBase, execute) {
  const { config, root, base } = loadConfig(cwd, { base: requestedBase });
  const branch = execute("git", ["branch", "--show-current"], {
    cwd: root,
    capture: true,
  });
  if (!branch)
    throw problem("GIT_DETACHED_HEAD", "Cannot create a pull request from a detached HEAD.");
  const subject = execute("git", ["log", "-1", "--pretty=%s"], {
    cwd: root,
    capture: true,
  });
  const title = conventionalCommitHeaderIsValid(
    subject,
    config.commits.allowedTypes,
  )
    ? subject
    : `${branch.split("/")[0]}: ${branch.replace(/^[^/]+\/\d+-/, "")}`;
  if (!conventionalCommitHeaderIsValid(title, config.commits.allowedTypes)) {
    throw new Error(
      `The latest commit does not have a Conventional Commit title: ${subject}`,
    );
  }
  if (
    config.pullRequests.requireIssueBranchPrefix &&
    !branchContainsIssue(branch, config.commits.allowedTypes)
  ) {
    throw new Error(
      `Branch ${branch} must use type/<issue-number>-<description> format.`,
    );
  }
  const templateFile = join(root, config.pullRequests.template);
  if (!existsSync(templateFile))
    throw problem("PR_TEMPLATE_MISSING", `Pull request template not found: ${templateFile}`);
  const issueNumber = branch.match(/^[^/]+\/(\d+)-/)?.[1];
  const commits =
    execute("git", ["log", "--reverse", "--format=- %s", `${base}..HEAD`], {
      cwd: root,
      capture: true,
    }) || "- No commits found.";
  const body = readFileSync(templateFile, "utf8")
    .replace(
      "<!-- LINKED_ISSUE -->",
      issueNumber ? `Closes #${issueNumber}` : "",
    )
    .replace("<!-- COMMIT_LIST -->", () => commits);
  return { root, head: branch, base, title, body, range: `${base}..HEAD`,
    references: issueNumber && body.includes("Closes #" + issueNumber) ? ["Closes #" + issueNumber] : [] };
}

export function previewPullRequest(args, { cwd = process.cwd(), execute = runUnattended } = {}) {
  const { values } = parseOptions(args, { base: { type: "string", short: "B" }, draft: { type: "boolean" } });
  const { root, ...result } = renderPullRequest(cwd, values.base, execute);
  const warnings = [{ code: "LOCAL_REFS_ONLY", message: "Local refs may be stale. Review the base and closing keywords before submitting." }];
  return { target: { root }, result: { ...result, draft: !!values.draft }, warnings };
}

export async function createPullRequest(arguments_) {
  const { base: requestedBase, forwarded } = parsePullRequestOptions(arguments_);
  const { root, base, title, body } = renderPullRequest(process.cwd(), requestedBase, run);
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "orbi-dev-tools-pr-"));
  const bodyFile = join(temporaryDirectory, "body.md");
  try {
    writeFileSync(bodyFile, body);
    run(
      "gh",
      [
        "pr",
        "create",
        "--base",
        base,
        "--title",
        title,
        "--body-file",
        bodyFile,
        ...forwarded,
      ],
      { cwd: root },
    );
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}
