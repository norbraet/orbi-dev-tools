import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { problem } from "../diagnostics.mjs";
import { loadConfig } from "../config/config.mjs";
import {
  branchContainsIssue,
  conventionalCommitHeaderIsValid,
} from "./conventional-commits.mjs";
import { runUnattended } from "../command.mjs";

export function previewPullRequest(
  { base: requestedBase, draft = false },
  { cwd = process.cwd(), execute = runUnattended } = {},
) {
  const { config, root, base } = loadConfig(cwd, { base: requestedBase });
  const git = (...args) => execute("git", args, { cwd: root, capture: true });
  const branch = git("branch", "--show-current");
  if (!branch) {
    throw problem("GIT_DETACHED_HEAD", "Cannot preview a pull request from a detached HEAD.");
  }
  const { allowedTypes } = config.commits;
  const subject = git("log", "-1", "--pretty=%s");
  const title = conventionalCommitHeaderIsValid(subject, allowedTypes)
    ? subject
    : `${branch.split("/")[0]}: ${branch.replace(/^[^/]+\/\d+-/, "")}`;
  if (!conventionalCommitHeaderIsValid(title, allowedTypes)) {
    throw new Error(
      `The latest commit does not have a Conventional Commit title: ${subject}`,
    );
  }
  if (config.pullRequests.requireIssueBranchPrefix && !branchContainsIssue(branch, allowedTypes)) {
    throw new Error(
      `Branch ${branch} must use type/<issue-number>-<description> format.`,
    );
  }
  const templateFile = join(root, config.pullRequests.template);
  if (!existsSync(templateFile)) {
    throw problem("PR_TEMPLATE_MISSING", `Pull request template not found: ${templateFile}`);
  }
  const range = `${base}..HEAD`;
  const commits = git("log", "--reverse", "--format=- %s", range) || "- No commits found.";
  const template = readFileSync(templateFile, "utf8");
  const issuePlaceholder = "<!-- LINKED_ISSUE -->";
  const issueNumber = branch.match(/^[^/]+\/(\d+)-/)?.[1];
  const references = issueNumber && template.includes(issuePlaceholder) ? [`Refs #${issueNumber}`] : [];
  const body = template
    .replace(issuePlaceholder, references[0] ?? "")
    .replace("<!-- COMMIT_LIST -->", () => commits);
  const warnings = [{ code: "LOCAL_REFS_ONLY", message: "Local refs may be stale. Review the base and closing keywords before submitting." }];
  return {
    target: { root },
    result: { head: branch, base, title, body, range, references, draft },
    warnings,
  };
}
