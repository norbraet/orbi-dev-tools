import { run } from "../command.mjs";
import { problem } from "../diagnostics.mjs";

function parseResponse(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw problem("RESPONSE_INVALID", "GitHub CLI returned invalid JSON.");
  }
}

// Never include raw remote URLs in errors. HTTPS remotes can contain credentials.
function identity(remote, source) {
  try {
    const url = new URL(remote.replace(/^git@([^:]+):/, "ssh://git@$1/"));
    const path = url.pathname.replace(/\/$/, "").replace(/\.git$/i, "");
    if (!["https:", "ssh:", "git:"].includes(url.protocol) || url.port ||
        url.search || url.hash || !/^\/[^/]+\/[^/]+$/.test(path)) throw new Error();
    return (url.hostname + path).toLowerCase();
  } catch {
    throw new Error(`Cannot verify ${source}. Use a GitHub host, owner and repository URL.`);
  }
}

export function verifyTarget(root, github, scopes, execute = run) {
  const host = github.host.toLowerCase();
  const repo = `${github.owner}/${github.repositoryName}`;
  const target = `${host}/${repo}`;
  const expected = target.toLowerCase();
  const check = (actual, source) => {
    if (actual !== expected) {
      throw new Error(`Target mismatch: expected ${target}. Check ${source} and .orbi-dev-tools.json.`);
    }
  };

  if (process.env.GH_HOST && process.env.GH_HOST.toLowerCase() !== host) {
    throw new Error(`GH_HOST conflicts with the configured target ${target}.`);
  }
  if (process.env.GH_REPO) {
    const override = process.env.GH_REPO.toLowerCase();
    check(override.split("/").length === 2 ? host + "/" + override : override, "GH_REPO");
  }

  const options = { cwd: root, capture: true };
  const origin = execute("git", ["remote", "get-url", "origin"], options);
  check(identity(origin, "origin"), "origin");
  // Resolve the checkout independently. A fork may have an upstream gh default.
  const fields = ["url", "nameWithOwner", "id"];
  if (scopes.has("default-branch")) fields.push("defaultBranchRef");
  if (scopes.has("discussions")) fields.push("hasDiscussionsEnabled");
  const view = parseResponse(execute("gh", [
    "repo", "view", "--json", fields.join(","),
  ], { ...options, env: { GH_REPO: "", GH_PROMPT_DISABLED: "1" } }));
  check(identity(view?.url, "gh repo view"), "gh repo view");
  check(`${host}/${view.nameWithOwner}`.toLowerCase(), "gh repo view");
  if (!view.id) throw new Error("Missing GitHub repository ID.");
  if (scopes.has("default-branch") && !view.defaultBranchRef?.name) {
    throw new Error("Cannot verify current default branch.");
  }
  if (scopes.has("discussions") && typeof view.hasDiscussionsEnabled !== "boolean") {
    throw new Error("Cannot verify Discussions settings.");
  }

  const env = { GH_HOST: host, GH_REPO: target, GH_PROMPT_DISABLED: "1" };
  function gh(args, input) {
    return execute("gh", args, { ...options, env, input });
  }
  function api(endpoint, args = [], body) {
    const result = gh(["api", "--hostname", host, endpoint, ...args,
      ...(body ? ["--input", "-"] : [])], body ? JSON.stringify(body) : undefined);
    return result ? parseResponse(result) : null;
  }
  function list(path) {
    const pages = api(`repos/${repo}/${path}`, ["--paginate", "--slurp"]);
    if (!Array.isArray(pages) || !pages.length || !pages.every(Array.isArray)) {
      throw new Error(`Cannot verify GitHub results for ${path}.`);
    }
    return pages.flat();
  }
  function write(method, path, body) {
    return api(`repos/${repo}${path}`, ["--method", method], body);
  }
  function graphql(query, variables) {
    const response = api("graphql", [], { query, variables });
    if (!response?.data || response.errors?.length) {
      if (response?.errors?.some(error => error.type === "FORBIDDEN")) {
        throw problem("GITHUB_PERMISSION_DENIED", "GitHub denied access to the requested resource.");
      }
      throw problem("RESPONSE_INVALID", "Missing or incomplete GitHub GraphQL response data.");
    }
    return response.data;
  }
  return { target, repo, view, gh, api, list, write, graphql };
}
