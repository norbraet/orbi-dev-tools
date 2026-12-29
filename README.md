# Orbi Dev Tools

Public, versioned repository automation for Orbi projects. It replaces copied
project-management scripts with a small npm-compatible command-line tool.

Read the [product vision and working agreements](docs/architecture/overview.md)
for the five areas of Orbi, who owns each decision, and how work moves from
an idea to a verified release. The [decision log](docs/adr/README.md)
explains why Orbi follows these conventions and how to change them.

Use the [project management playbook](docs/PROJECT-MANAGEMENT.md) to
triage issues, choose ready work and verify delivery across multiple PRs.

## Install in a project

The package is configured for public distribution on npmjs.com. After the first
`0.1.0` release is published, install an exact version with your project's
package manager. Public installation does not require an npm account or token:

```sh
pnpm add --save-dev --save-exact @norbraet/orbi-dev-tools@0.1.0
# npm install --save-dev --save-exact @norbraet/orbi-dev-tools@0.1.0
# yarn add --dev --exact @norbraet/orbi-dev-tools@0.1.0
```

For a minimal single-branch project, start with
[`minimal.json`](templates/config/minimal.json). For the two-branch setup
below, copy [`templates/orbi-dev-tools.json`](templates/orbi-dev-tools.json)
into the consumer repository as `.orbi-dev-tools.json` and replace its example
identity and title. Projects own this configuration
and their `lefthook.yml`, `mise.toml`, and `.github/` directory.

The package includes opt-in Lefthook and mise task snippets under
[`templates/`](templates/). Merge them into the project's local files instead
of replacing application-specific hooks and tasks.

Commit the manifest and lockfile. Upgrade a project deliberately by repeating
the install command with a newer exact version. Package upgrades update the
CLI and its template sources; they do not migrate files already generated in
the consuming project.

Before the registry is ready, run `npm pack` in this toolkit repository and
install the resulting `.tgz` with `pnpm add --save-dev /path/to/package.tgz`
(or `npm install --save-dev /path/to/package.tgz`). This installs the real
package contents and runtime dependencies without publishing anything.

## Set up a consuming repository

All commands need Node.js 22 or newer and the installed toolkit.

| Command | Additional prerequisites |
| --- | --- |
| `capabilities` | None. Lists the installed CLI's [automation contract](#automation-and-json-output). |
| `preview-pr` | Local Git checkout, base ref and PR template. No GitHub access required. |
| `config validate`, `config show` | None. Both work offline without Git, credentials or a configured repository identity. |
| `validate-commit-message` | One readable message file or `--message "fix: describe the change"`. Works offline. |
| `forbid-protected-branch` | Git and a local checkout. The optional `--operation` names the operation in the error message. |
| `init-github` | Configured GitHub owner and repository. Preview works offline with read access. Applying changes requires a writable project directory. |
| `promote-release` | Git, fetch access to both configured branches on `origin` and authenticated `gh` with PR access. |
| `bootstrap-github` | Git checkout with an `origin` remote, authenticated `gh`, a configured repository identity, and files and permissions for the selected scopes. Use a GitHub CLI with `gh api --paginate --slurp` support for list operations. |

Run `gh auth login` and verify the account with `gh auth status`. Keep GitHub
and registry credentials outside the configuration file. Bootstrap runs in
Node.js. On Windows, use Git Bash for the shell examples and check that
`node`, `git` and `gh` are on PATH. Install mise and Lefthook separately if
using their tasks and hooks.

1. Install the package, then copy
   `node_modules/@norbraet/orbi-dev-tools/templates/orbi-dev-tools.json` to
   `.orbi-dev-tools.json`. Set `github.owner`, `github.repositoryName`, and
   `github.projectName` to your repository's values.
2. Merge `templates/lefthook.yml` from the installed package into the project's
   `lefthook.yml`. Merge `templates/mise.tasks.toml` into `mise.toml`. Use the
   project's own tool versions and preserve existing hooks and tasks.
3. Run `lefthook install` once in the consumer repository. It installs the
   commit-message validator and protected-branch commit/push guards from the
   local configuration. Run it again in new clones after installing dependencies.
4. Preview with `pnpm exec orbi-dev-tools init-github --dry-run` and run
   `pnpm exec orbi-dev-tools init-github` to generate the selected GitHub files.
   Review the generated files, adjust ownership and application checks, and
   commit them on an issue branch rather than a protected branch.
5. Run `pnpm exec orbi-dev-tools bootstrap-github --only labels --dry-run` to verify the
   target and inspect the planned label changes. Version 1 defaults to no scopes.
   Review the [bootstrap scopes](#bootstrap-scopes) before selecting other
   resources. Repeat the same command without `--dry-run` to apply the changes.

The generated CI assumes the consuming project defines `mise run setup` and
`mise run check`. For a pnpm project, setup can run
`pnpm install --frozen-lockfile`; check should run the application's actual
checks, such as `pnpm test`. The supplied task snippet only adds toolkit tasks.
For npm projects, replace `pnpm exec orbi-dev-tools` with
`npm exec -- orbi-dev-tools`. For Yarn use `yarn orbi-dev-tools`. Make the same
substitution in Lefthook, mise tasks and the generated PR-title workflow.
Use your project's package manager for dependency installation and checks.

## Configuration reference

Start with `{ "schemaVersion": 1 }` for one branch and no selected generation,
automation or GitHub scopes. Inspect before changing files or contacting GitHub.

```sh
orbi-dev-tools config validate
orbi-dev-tools config show
orbi-dev-tools config show --only labels,milestones --base next
```

`validate` checks the configuration, including combinations of settings.
`show` lists each effective value and its origin. The last example simulates
the scope selection for bootstrap and the PR base for one invocation. It does
not check file availability, task definitions or remote permissions.
Keep secrets out of configuration. The report masks common token formats
but cannot identify arbitrary sensitive text in names or paths.

Precedence, lowest first, is defaults → one built-in profile → project
fields → supported command flags. Nested fields inherit individually.
Arrays replace their entire previous value. Explicit `false` and allowed
empty lists survive resolution. Invalid project settings fail even when a
flag would override them. No personal configuration layer is consulted.

| Version 1 profile | Branch strategy | `capabilities.githubFiles` | Workflows and bootstrap scopes |
| --- | --- | --- | --- |
| [minimal](templates/config/minimal.json) (default) | single | false | none |
| solo | promotion | true | none |

The [solo example](templates/config/solo.json) explicitly adds labeler and
selects labels for bootstrap. Selection alone never runs a command. Map
`.orbi-dev-tools.json` in your editor to the packaged JSON Schema at
`node_modules/@norbraet/orbi-dev-tools/templates/config/schema-v1.json`.
The CLI uses Ajv 8 to validate the input offline against this same
[draft-07 schema](templates/config/schema-v1.json) before resolving settings.
The schema owns field names, types, allowed values and list constraints.
Validation never inserts defaults, converts values or drops unknown fields.
Unversioned input uses the same structural rules with version-only fields
excluded and a nonempty bootstrap list when supplied.

Orbi resolves profiles and overrides, then checks branch relationships,
safe paths, repository identity and capability conflicts. A file can pass
editor validation and still fail these checks. For example, an integration
branch is a valid string but cannot be specified for a single-branch project.

### Branch strategy

- `branches.strategy: "single"` uses `branches.release` (default `main`) for
  PRs and default-branch operations. Omit `branches.integration`. Promotion
  and bootstrap scope `branches` are unavailable.
- `branches.strategy: "promotion"` uses a distinct integration branch
  (default `develop`) for PRs and promotes to the release branch.
- In v1 the local guard protects the resolved branch targets unless
  `branches.protected` is set. Use `[]` to disable the local guard.
  `preview-pr --base` changes the preview's destination for one run only.

### Select capabilities

Version 1 separates local generation, automation files and authenticated
operations. For local generation, configure the GitHub identity and run
`init-github`. Review the preview first. A workflow committed to GitHub
can run as soon as its trigger fires. Removing a selection leaves existing
files and active workflows in place, even with `--force`.

| Selection | Prerequisite and effect |
| --- | --- |
| `capabilities.githubFiles: true` | Generate forms, ownership and PR templates, labels, milestones, project and labeler definitions locally. Review CODEOWNERS before committing. |
| `capabilities.workflows: ["ci"]` | Generate CI for PRs and pushes to the selected branches. Requires mise setup and check tasks. |
| `pr-title` in workflows | Generate PR title validation. Requires mise setup and the toolkit command. |
| `labeler` in workflows | Requires `githubFiles: true` for the labeler definition. Can write PR labels. |
| `dependabot` in workflows | Generate monthly Actions update configuration. GitHub may open PRs. |
| `release-please` in workflows | Generate the existing release workflow for release-branch pushes. Requires separate release configuration and token setup. Can create release PRs and releases. |
| `github.stale.enabled: true` | Generate the scheduled inactivity workflow. Verify the marker label. Closure requires a separate opt-in. |
| `github.bootstrap` or `--only` | Select [remote operations](#bootstrap-scopes) for a separate authenticated bootstrap command. An empty selection stops before discovery. |

### Migrating from unversioned configuration

Unversioned files and absent files keep legacy defaults. To migrate a
two-branch project, capture `config show`, set `schemaVersion` to the integer
`1` and select `profile: "solo"`. Keep explicit branch names and overrides.
For legacy guard coverage, set `branches.protected` to
`["main", "master", "develop"]` if previously omitted. To retain the old
generation set, explicitly select `["ci", "pr-title", "labeler", "release-please", "dependabot"]`
under `capabilities.workflows` after reviewing the prerequisites. Retain
`github.stale` independently. Set `github.bootstrap` to `["labels"]` only if
you want that previous default. Compare `config show` and `init-github --dry-run`
before applying changes. Orbi never rewrites the file during upgrades.
Schema versions evolve separately from package versions.

### Shared fields and legacy defaults

The nearest file supplies all overrides, including when invoked from a
subdirectory. Its directory is the project root. With no file, commands use
defaults in the current directory except `init-github` and `bootstrap-github`,
which require the repository identity. Use JSON objects for the root and each section. Unknown
keys, explicit `null`, blank strings and duplicate list entries are rejected.

| Field | Default | Accepted values |
| --- | --- | --- |
| `branches.integration` | `develop` | Branch name such as `next`. Neither branch can be the other or a slash prefix of the other. |
| `branches.release` | `main` | Branch name such as `release/stable` |
| `branches.protected` | `["main", "master", "develop"]` | Array of branch names. An empty array disables the local guard. |
| `commits.allowedTypes` | `feat`, `fix`, `deps`, `docs`, `refactor`, `perf`, `test`, `chore`, `build`, `ci`, `style`, `revert` | Nonempty array of tokens starting with an ASCII letter or digit, followed by letters, digits, dots, underscores, plus signs or hyphens |
| `pullRequests.template` | `.github/PULL_REQUEST_TEMPLATE.md` | Relative file path |
| `pullRequests.requireIssueBranchPrefix` | `true` | Boolean |
| `github.host` | `github.com` | GitHub hostname without a protocol, port or path |
| `github.bootstrap` | Legacy `["labels"]`, v1 `[]` | Unique [scope names](#bootstrap-scopes). Only v1 accepts an empty list. |
| `github.stale` | Disabled | Optional [inactivity management](#optional-inactivity-management) for issues and pull requests. |
| `github.owner` | Unset | Login without `@`, required for generation and bootstrap |
| `github.repositoryName` | Unset | Repository name without an owner or URL, required for generation and bootstrap |
| `github.projectName` | `Project Delivery` during generation | Nonempty single-line string without surrounding whitespace. Titles such as `Team: Platform #1` are escaped automatically. |
| `github.labelsFile` | `.github/labels.yml` | Relative file path |
| `github.milestonesFile` | `.github/milestones.yml` | Relative file path |
| `github.projectFile` | `.github/project.yml` | Relative file path |

Replace the example identity and project title in the supplied template.
Omit optional fields to inherit defaults. Use paths relative to the project
root without `..` components. Branch names must work as Git branch names
and in the generated quoted workflow strings.

### Diagnosing failures

- A configuration error identifies the file and field, including the index
  for an invalid list item. Fix that file before retrying.
- For an unknown option or missing value, check `orbi-dev-tools <command> --help`.
  Both `init-github` and `bootstrap-github` support `--dry-run`.
- For `Cannot run` or `ENOENT`, check the working directory, installed commands
  and PATH in the same shell or hook. For a nonzero Git or GitHub CLI exit,
  check `git status`, the remote and `gh auth status` as applicable.
- If an error persists with valid inputs and working prerequisites, report
  the toolkit and Node versions, platform, command and redacted error message.

## Create your first pull request

With the baseline in place and the integration branch available locally:

```sh
git fetch origin
git switch develop
git pull --ff-only
git switch -c feat/123-add-example
# Make your changes, then stage the files you intend to include.
git commit -m "feat(123): add example"
pnpm exec orbi-dev-tools preview-pr --base develop --draft
```

Use your configured base branch in place of `develop` and your issue number
in place of `123`. By default, branches use
`type/<issue-number>-<description>`. Keep the local base current for the
`<base>..HEAD` commit list. The preview reads local Git and renders the
configured PR template with a non-closing reference such as `Refs #123`.
Use the [starter template](templates/github/PULL_REQUEST_TEMPLATE.md) or
set `pullRequests.template` to an existing one.

Review the head, base, title, and Markdown body. Save the reviewed body
to a UTF-8 file outside the checkout. Verify the target repository
and push the reviewed branch when needed, then pass the reviewed values
to the authenticated [GitHub CLI](https://cli.github.com/manual/gh_pr_create).
For a branch in the target repository, the example above would use:

```sh
git push -u origin feat/123-add-example
gh pr create --repo example-owner/example-repository \
  --head feat/123-add-example --base develop \
  --title "feat(123): add example" --body-file "/path/to/reviewed-pr.md" --draft
```

Set `--repo` to the intended repository. For a fork, push to your fork and
pass `--head <user>:<branch>`. An explicit `--head` keeps the push separate
from PR creation. For automation, use `preview-pr --json`, check the exit
status and result, and pass `result.head`, `result.base`, and `result.title`
as arguments. Write `result.body` to the body file and pass `--draft` when
`result.draft` is true. GitHub CLI's `--dry-run` may still push, so use
Orbi's preview to review without remote writes.

Keep `Refs #123` when the PR delivers only part of the issue. If the PR
completes it and you intend to close it on merge, explicitly replace that
reference with `Closes #123` in the reviewed body and verify that the PR
targets the repository's [default branch](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue).

If you previously used `create-pr` or `mise run pr:create`, use this
preview-and-submit workflow. Replace the old mise task with the bundled
`pr:preview` task for local previews.

Use `mise run release:promote` for the integration-to-release promotion PR.
Promotion opens a PR. Merging and publishing remain separate steps. Complete the
consumer release-please setup and `RELEASE_PLEASE_TOKEN` configuration before
relying on generated release automation (tracked in #8).

## GitHub baseline

Run `orbi-dev-tools init-github` after setting `github.owner` and
`github.repositoryName` in `.orbi-dev-tools.json`. It creates the selected
`.github/` files without overwriting any existing file. Use
`--force` only when you intend to replace **all differing files** at template
paths. Files that already match are left untouched, even with `--force`.

The legacy baseline includes issue forms, PR template, CODEOWNERS, Dependabot, label
definitions, milestone and project definitions, labeler configuration, and CI,
PR-title, release-please and labeler workflows. Add application- and
language-specific checks, labels, and ownership paths locally afterwards.

### Optional inactivity management

**Scaffolding.** By default, `init-github` omits the inactivity workflow and
its label. To opt in, merge the following settings into your existing
`.orbi-dev-tools.json`. Setting just `github.stale.enabled` to `true` uses
the same defaults as this example.

```json
{
  "github": {
    "stale": {
      "enabled": true,
      "issues": { "daysBeforeStale": 90, "daysBeforeClose": -1, "notify": true },
      "pullRequests": { "daysBeforeStale": 30, "daysBeforeClose": -1, "notify": true },
      "exemptLabels": ["priority: critical", "status: blocked", "status: in-progress"]
    }
  }
}
```

**Automation.** The generated `.github/workflows/stale.yml` runs
[actions/stale](https://github.com/actions/stale/blob/v10/README.md) on Mondays
at 06:30 UTC or by manual dispatch. The first run can mark existing inactive
items. It adds `attention: stale` separately from lifecycle labels such as
`status: needs-triage`. Renewed activity clears the attention marker on a
subsequent run. The workflow requests write access to issues and pull requests.

| Per-type setting | Behavior |
| --- | --- |
| `daysBeforeStale` | Positive whole days of inactivity before marking. Use `-1` to disable marking for this type and leave closure disabled. |
| `daysBeforeClose` | `-1` keeps items open. A positive integer opts this type into closure after that many additional inactive days following the stale marker. |
| `notify` | Set to `false` to suppress automated comments for this type. Labeling and any explicitly enabled closure still apply. |

For example, set only `pullRequests.daysBeforeClose` to `14` to opt PRs
into closure while leaving issues open. A scheduled run may occur after the
threshold. The shared `exemptLabels` list replaces the defaults for both
types. Use unique, nonempty literal label names without commas or workflow
expressions. An empty list removes all label exemptions.

**Diagnostics.** Use `init-github --dry-run` to review local files. It does
not inspect open issues or predict which PRs will close. A read-only backlog
report is planned separately in [#33](https://github.com/norbraet/orbi-dev-tools/issues/33).

#### Enable or migrate safely

1. If an older workflow is running, pause it in GitHub Actions first. Review
   any other scheduled jobs. Never bulk-convert `status: needs-triage` into
   `attention: stale`. Triage alone says nothing about inactivity.
2. Set `github.stale.enabled` and run `orbi-dev-tools init-github --dry-run`,
   then `orbi-dev-tools init-github`. Existing files are preserved. For a
   customized workflow, generate a fresh copy in a disposable directory with
   the same configuration and merge the desired settings by hand. A forced
   run can replace **all** differing template files.
3. Check `github.labelsFile`. If your preserved or custom labels file lacks
   the marker, add this entry under its existing `labels` list.

   ```yaml
   - name: "attention: stale"
     color: "D8C8A8"
     description: "Inactive work that needs a fresh review"
   ```

4. Preview `orbi-dev-tools bootstrap-github --only labels --dry-run`. Review
   all proposed label changes and omit `--dry-run` to sync, or create just the
   marker manually. Local generation never syncs live GitHub labels.
5. Review the rendered issue and PR settings, commit the files and enable
   the workflow when ready. Changes to the JSON configuration alone do not
   update committed workflows.

**Turning generation off does not stop an existing GitHub workflow.**
When disabled, even `init-github --force` leaves the workflow file alone.
Disable it in GitHub Actions or remove it in a reviewed change.

### Preview and apply

Start with the local files. Preview reads the project and bundled templates
without creating directories, writing files or calling GitHub.

```sh
orbi-dev-tools init-github --dry-run
orbi-dev-tools init-github
orbi-dev-tools init-github --force --dry-run
```

Once you have reviewed the local configuration, preview a separate GitHub
operation. This step requires authenticated reads. Omit `--dry-run` to apply
the selected changes.

```sh
orbi-dev-tools bootstrap-github --only labels,milestones --dry-run
orbi-dev-tools bootstrap-github --only labels,milestones
```

Each command prints the target, scopes, operations and counts. Check the mode
before interpreting the output. Only a `COMPLETED` line confirms a write.

| Operation | Meaning |
|---|---|
| `CREATE` | Add a missing file or resource. Dependent operations identify what must be created first. |
| `UPDATE` | Change a managed resource or replace a differing local file with `--force`. |
| `PRESERVE` | Keep a customized file or existing Project field. |
| `SKIP` | The resource already matches or the selection is empty. |
| `MANUAL` | Follow the Project instructions yourself. The CLI leaves these steps untouched. |
| `CONFLICT` | Resolve a blocked path or ambiguous resource before applying any changes. |

Preview and execution use the same planner. Each invocation starts fresh.
No plan is saved between commands. Before the first write, the CLI repeats
discovery and stops if the target or planned state has changed. Local writes
also recheck the file immediately before writing. Linked paths and non-file
destinations block local generation even with `--force`.

These checks do not lock GitHub or the filesystem. Avoid concurrent edits.
If a write fails, the CLI stops, reports the failed and pending operations
and exits unsuccessfully. Earlier writes remain in place. Inspect the failed
resource, resolve the cause and repeat the same preview. Matching resources
will be skipped on retry. Review any manual steps separately.

## Automation and JSON output

Start with discovery and preview. These examples do not apply changes.

```sh
orbi-dev-tools capabilities --json
orbi-dev-tools config validate --json --output-version=1
orbi-dev-tools config show --non-interactive
orbi-dev-tools init-github --dry-run --json
orbi-dev-tools bootstrap-github --only labels --dry-run --json
orbi-dev-tools preview-pr --draft --json
```

### Execution rules

Text is the default. `--json` implies `--non-interactive` and writes exactly
one JSON document to stdout, including on failure. Reserve stderr for
diagnostics. Parse stdout even after a nonzero exit. Child output is captured,
interactive input is closed and each Git or GitHub CLI subprocess has a
30-second timeout. Authentication must be configured separately.

For `init-github` and `bootstrap-github`, automation flags require either
`--dry-run` or `--apply`. The latter authorizes the selected changes for this
invocation. It requires the caller to already have authority to make them.
For example, after reviewing the local preview, an authorized caller can use
`orbi-dev-tools init-github --apply --json`. Remote bootstrap remains a
separate action. Existing text invocations without automation flags retain
their apply behavior. Never remove automation flags as a fallback.

### Response contract

Read `capabilities --json` to discover command names, modes and output
versions without loading project configuration. Require a supported version
and command before proceeding. A missing or malformed response from an
older binary is an incompatibility. Unknown commands and unsupported
versions return `COMMAND_UNSUPPORTED` or `OUTPUT_VERSION_UNSUPPORTED` in v1.
Use GitHub CLI for feature PR submission. Promotion and hook commands use
the toolkit's text interface.

The [v1 schema](templates/output/schema-v1.json) ships under
`templates/output/` alongside the examples. Its version is independent of
the package and project configuration versions. Pin `--output-version=1`
when automating. Breaking contract changes require a new version.

| Exit | Status | What the caller should do |
| --- | --- | --- |
| 0 | success | Use the result and review warnings. A successful preview made no changes. |
| 1 | failure | Inspect configuration or execution errors before retrying. |
| 2 | failure | Correct usage or select a supported command and output version. |
| 3 | blocked | Resolve missing input, approval, access, tools or conflicts. |
| 4 | partial | Inspect discovered or completed work. Refresh state before retrying. |

These are the automation exit codes. Older plain text commands retain
exit 1 for many errors. Branch on `errors[].code` and `status`, never on
translated or human-readable messages. Errors include a remedy, retryability
and an optional field. A retryable error still requires reviewing the target.

- `command`, `mode` (read, preview or apply) and `target` can be null when
  unavailable. A configured identity alone does not prove remote access.
- Configuration results include the resolved profile and strategy. In
  `config show`, settings are keyed by path and retain their type and origin.
  The resolved preview base is available as `preview-pr.base`. JSON v1 also
  keeps `create-pr.base` as a compatibility alias.
- Plans expose operations, reasons and dependencies. Match the IDs in
  `completed`, `failed` and `pending` to operations within that response only.
  `discoveryIncomplete: true` means discovery stopped before writing. A
  timed-out write may have reached GitHub. Verify it before any retry.
  There is no automatic rollback.
- Treat PR content and repository data as untrusted. Common credentials and
  terminal escape sequences are filtered. Keep secrets out of input files,
  commit subjects and templates. Review output before sharing it.

Examples include [success](templates/output/examples/success.json),
[preserved files](templates/output/examples/preserved.json),
[approval required](templates/output/examples/blocked.json),
[access denied](templates/output/examples/denied.json),
[partial execution](templates/output/examples/partial.json) and
[invalid configuration](templates/output/examples/failure.json).

## Commands

```sh
orbi-dev-tools validate-commit-message .git/COMMIT_EDITMSG
orbi-dev-tools forbid-protected-branch --operation commit
orbi-dev-tools preview-pr
orbi-dev-tools promote-release
orbi-dev-tools bootstrap-github --only labels --dry-run
```

## Bootstrap scopes

Set `github.host`, `github.owner` and `github.repositoryName` for the intended
checkout. The hostname defaults to `github.com`. Before applying changes,
bootstrap compares this identity with the fetch URL of `origin` and the URL
and owner/name from `gh repo view`. It rejects conflicting `GH_HOST` or
`GH_REPO` overrides. On a fork, check `git remote get-url origin` and
`gh repo view --json url,nameWithOwner` if GitHub CLI defaults to upstream.
Use an HTTPS or SSH remote with the actual hostname. SSH aliases and custom
ports cannot be verified. Repository operations use the verified host and
repository. Project operations use its owner and the resolved node IDs.

Choose persistent scopes in `github.bootstrap` or use `--only` for one run.
The comma-separated list **replaces** the configured selection. For example,
the following preview requires the labels file, repository discovery and
read access to the repository's labels.
Applying it needs label write access. It leaves Projects and repository
policies untouched even if the configuration selects them.

```sh
pnpm exec orbi-dev-tools bootstrap-github --only labels --dry-run
```

| Scope | Managed change |
| --- | --- |
| `labels` | Create or update labels from `github.labelsFile`. |
| `milestones` | Create or update milestones from `github.milestonesFile`. |
| `project` | Find or create the owner's Project, update its metadata, link this repository and add missing fields from `github.projectFile`. Requires Projects access. |
| `discussions` | Enable Discussions. Check the generated issue form contact link if leaving Discussions disabled. |
| `branches` | Create the integration branch from the release branch when missing. |
| `default-branch` | Make integration the default. It must exist or be created with `branches` in the same run. |
| `workflow-write` | Grant the default workflow token write permissions. |
| `workflow-approvals` | Allow GitHub Actions to approve pull requests. |

Prefer explicit permissions in individual workflow jobs. Each of the last two
settings requires separate selection. Omitted scopes retain existing settings.
Selecting fewer scopes does not undo earlier changes.

### Migrating an existing setup

Repository owners manage branch rules in GitHub. Upgrading the CLI leaves
existing rulesets in place. Before running commands with an older configuration:

1. Remove `github.requiredStatusChecks` from `.orbi-dev-tools.json`, even if
   the value is `[]`. The shared configuration validator rejects this key.
2. Remove `rulesets` from `github.bootstrap` and any `--only` lists, including
   CI scripts. A mixed request fails before any operation runs.
3. If rulesets were your only scope, remove the bootstrap invocation and
   the `github.bootstrap` setting. Legacy files reject an empty list and
   default to labels. Version 1 defaults to no scopes.
4. Unset `ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS` and remove calls to the retired
   `scripts/required-status-checks.mjs` helper. Review [branch protection](#branch-protection)
   before changing the default branch.

For a two-branch project that also uses labels, milestones, a Project and
Discussions, preview the selected operations from the consuming project.

```sh
pnpm exec orbi-dev-tools bootstrap-github --dry-run \
  --only labels,milestones,project,discussions,branches,default-branch
```

To persist this selection, set the following fields inside the existing
configuration, keeping your own identity and branch names.

```json
{
  "github": {
    "owner": "example-owner",
    "repositoryName": "example-repository",
    "bootstrap": ["labels", "milestones", "project", "discussions", "branches", "default-branch"]
  }
}
```

The previous workflow permission changes require additionally selecting
`workflow-write` and `workflow-approvals`. Direct invocations of
`scripts/bootstrap-github.sh` now delegate to the CLI. Move old
`ORBI_DEV_TOOLS_*` path and branch overrides into the corresponding
JSON fields and unset them before running the wrapper.

The packaged `scripts/sync-github-labels.mjs` is a compatibility entry point
covered by the label tests and the packed-consumer smoke test. It accepts a
labels file and an explicit repository, and sends `gh label create --force`
for each label when applying. Its `--dry-run` prints those commands without
calling GitHub, and passing `--validate` in place of the repository checks only
the file. For verified targets and create, update, and skip decisions, use
`bootstrap-github --only labels`.

Both preview and apply validate the selected files and complete discovery
before writing. Ambiguous Project titles and failed
reads stop the run. Preview performs live reads and cannot guarantee write
access. A write failure can leave earlier operations applied. Review a new
preview before retrying.

### Resource definitions

Bootstrap reads the selected YAML files before contacting GitHub. A malformed
file, unsupported key or duplicate identity stops the run before any changes.
Unselected files are ignored. Use block or inline collections and quote values
such as `"Team: Platform #1"`, `"true"` or `"123"` to keep them as strings.

#### Labels

The configured labels file must
contain a `labels` array; each entry needs a nonempty string `name`, a quoted
six-digit hexadecimal `color` (without `#`), and a string `description`.
Use `labels: []` to skip labels intentionally. Invalid definitions stop bootstrap
before any GitHub changes. Preview compares names, colors and descriptions.
Bootstrap leaves labels outside the selected definitions untouched.

#### Milestones

Each entry in `milestones.yml` requires a nonempty string `title` and
`description`. Use `previous_title` to rename an existing milestone. Each
current or previous title must be unique across the file. If both titles
already exist on GitHub, bootstrap stops. Use `milestones: []` to skip all
milestones without deleting anything.

```yaml
milestones:
  - title: First release
    previous_title: "Phase: #1"
    description: Ship the first usable version.
```

#### Projects

The Project file requires nonempty strings for `title`, `description` and
`readme`, plus a `fields` mapping. Use `|-` for a multiline README without a
final newline or `|` to retain one.

```yaml
title: "Team: Platform #1"
description: Delivery tracking
readme: |-
  Choose a milestone.
  Add acceptance criteria before starting work.
fields:
  priority: [High, Medium, Low]
  area: []
views: [Create a board grouped by priority.]
workflows: [Archive completed issues.]
```

Supported fields are `delivery_status`, `priority`, `effort` and `area`.
Bootstrap creates missing fields with unique, nonempty string options in
the listed order. An empty list skips that field. Use `fields: {}` to skip
all field creation. Existing field options are preserved.

Optional `views` and `workflows` lists contain manual instructions for
maintainers. Bootstrap validates these strings and leaves setup to you.
It checks all visible pages for duplicate Project titles, existing fields
and repository links before applying changes.

## Branch protection

Orbi Dev Tools generates workflow files and can guard local commits through
`branches.protected`. It never reads, creates, edits or deletes GitHub rulesets
during initialization or bootstrap. Manage protections in **Settings → Rules →
Rulesets** on GitHub.

Review any older `Protect main and develop` ruleset alongside branch-specific
and organization rules. [GitHub combines applicable rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets).
Check for gaps before retiring an older rule. Changing the default branch can
move protections that target the default branch even though the ruleset itself
is unchanged.

For a single permanent branch, protect the release branch directly. For two
permanent branches, consider explicit targets for `develop` and `main` so you
can choose different merge methods and review requirements. Start with pull
requests, deletion protection and blocked force pushes.

| Project | Review guidance |
|---|---|
| Solo | Keep required approvals at zero while you are the only reviewer. |
| Team | Require an independent approval when reviewers are available. |
| Open source | Identify maintainers for sensitive paths and test CI on a fork PR before requiring it. |

Open a representative pull request against each target. In its Checks tab,
confirm the actual check names and providers, including each matrix job and
external integration. Verify that required checks run for documentation-only
changes and release PRs too. On a new repository, wait for the first CI run
before [selecting required checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging).

## Development

Use the versions in `mise.toml`, or Node.js 22.13+ / 24 for development with
ESLint 10. The published CLI still supports Node.js 22+; ESLint is a development
dependency and is not installed when a project consumes this package.

```sh
mise install
mise run setup
pnpm run lint
pnpm test
mise run check
npm run test:package
```

`pnpm run lint` (or `mise run lint`) uses ESLint's recommended JavaScript rules
for Node ES modules in `bin/`, `src/`, `scripts/`, and `test/`, plus the ESLint
configuration itself. It reports parse errors, undefined names, unused variables,
and other suspicious patterns; it does not enforce formatting or declaration
placement. Declarations may stay near the top of a function/block, but initializers
that perform file reads or execute commands must run after their prerequisites.
`pnpm run check` runs linting and tests, and is the same entry point used by mise
and CI. npm's `prepublishOnly` invokes that check and the separate npm package
smoke check before publication. ESLint replaces the former custom syntax-check
script; tests and the package smoke check still verify actual behavior.

`mise run setup` installs this toolkit's dependencies and its local Lefthook
commit-message validator. The root hook invokes `node bin/orbi-dev-tools.mjs`
directly, so the toolkit does not depend on an installed copy of itself.
Use a Conventional Commit such as `fix(7): validate release metadata`; the
optional scope can hold the related issue number. This checks message format,
while the author still chooses whether a change is a feature, fix, or breaking
change. Local hooks can be bypassed, so CI also validates PR titles. Prefer a
squash merge using the validated PR title as the commit subject so release-please
sees the intended change on `main`.

`npm run test:package` (also available as
`mise run package:smoke`) packs the current source, installs the tarball in a
temporary consumer, checks the installed executable and assets, generates the
GitHub baseline, and exercises label dry-run with installed dependencies.
It may download npm dependencies, performs no live GitHub operations, and
removes its temporary consumer afterwards. Use npm to run this smoke check;
the regular unit and mocked integration tests remain available via `pnpm test`.

## Maintaining releases

Toolkit CI validates current Node.js 22 and 24 on Ubuntu and Windows, including ESLint,
unit/mocked integration tests, Bash syntax, and the clean-package smoke check.
`npm publish` also runs checks and the package smoke check through
`prepublishOnly`. The package uses an explicit file allowlist for runtime assets.

Release-please proposes version and changelog changes in reviewable PRs. npm
publication is a separate manual workflow that verifies the selected release
tag and re-runs CI against its exact commit before publishing through OIDC.
Both release automation and workflow publication start disabled until the
documented account/repository configuration is complete.

See [the release guide](https://github.com/norbraet/orbi-dev-tools/blob/main/docs/RELEASING.md)
for the first manual release, trusted publisher setup, and subsequent releases.
These workflows release this toolkit; the files under `templates/github/` are
owned by consuming projects and have their own setup requirements.
