# Orbi Dev Tools

## Product vision

**Decide once how you want to work. Carry those decisions into every project,
whatever its technology stack.**

Imagine reopening a project six months from now, on another machine, with a
fresh coding agent. You ask it to find the next ready issue, explain the
decisions that constrain it and propose a plan. The answer should come from
the repository and GitHub. It should include evidence, name the unknowns and
tell you which decision needs your attention. No previous chat should be necessary.

Orbi aims to make that experience routine for a solo developer and useful to
a team. The maintainer sets direction, priorities, trade-offs and release
authority. People and agents can carry out well-defined work, check the result
and leave the next contributor enough context to continue.

This is the product direction. The [roadmap](https://github.com/norbraet/orbi-dev-tools/issues/39)
tracks delivery. The [README](../../README.md) describes the commands available today.

## Five areas, three ways to help

The five areas describe **what we manage**. Scaffolding, automation and
diagnostics describe **how Orbi helps** in each area.

| Area | Scaffolding | Automation | Diagnostics |
| --- | --- | --- | --- |
| Project Management | Issue forms, milestone examples and a project playbook | Sync selected labels, milestones and Project fields | Identify blockers, readiness and backlog health |
| Engineering Workflow | Branch conventions and PR templates | Validate commits, run checks and prepare PRs | Inspect work in progress, review evidence and completion |
| Development Environment | Tool versions and standard task definitions | Run selected setup tasks and Git hooks through mise and Lefthook | Check tools, versions and task availability |
| Release Management | Branch strategy and Release Please configuration | Prepare version changes, changelogs, tags and releases | Verify the candidate revision and release prerequisites |
| Knowledge Management | ADRs, contributor guides and `AGENTS.md` | Create decision records and prepare handovers | Trace decisions, verify references and recover context |

- **Scaffolding** creates a starting point the project owns. Show changes first.
  Preserve local work and make upgrades deliberate.
- **Automation** performs selected operations. Separate local changes, remote
  writes, merges and publication. Recheck assumptions and make retries safe.
- **Diagnostics** observe and explain. Show the evidence, what is missing and a
  concrete next step. A check that cannot read GitHub must report that limitation.

### What belongs in the toolkit

Before adding an integration, apply the
[integration criteria in ADR 0001](../adr/0001-single-modular-cli.md#integration-criteria).

Keep one modular CLI. A Flutter app, a Python service and a TypeScript library
can all offer a familiar way to set up, test, check and release work. Each
project decides what those tasks actually run. A project can use issue forms
without installing Git hooks, or use mise without enabling release automation.

The core owns shared conventions and interfaces. Optional integrations connect
them to specific tools. Application architecture, framework choices, deployment
infrastructure, business logic and credentials stay with the consuming project.
The toolkit can explain branch protections. Maintainers control them in GitHub.

The long-term goal is a versioned personal or organization profile that can
be applied across repositories. Show where each setting came from, let the
project override it and preview upgrades. Choosing a profile grants no authority
to run imported code or change remote resources.

## Ownership model

For board transitions, exceptions and a weekly review, follow the
[project management playbook](../PROJECT-MANAGEMENT.md).

Give each fact one authoritative home. Other views should link to it or derive
from it. When two sources disagree, report the discrepancy before changing either.

| Question | Authoritative home |
| --- | --- |
| What problem are we solving, and what would satisfy it? | GitHub issue description and acceptance criteria |
| Who is responsible for this work? | Issue assignees and the maintainer's explicit delegation |
| Where is the work in its lifecycle? | GitHub Project's built-in Status field |
| How important and how large is it? | Project Priority and Size fields |
| Which outcome are we planning toward? | GitHub milestone, independent of package version |
| What must happen first? | Issue dependency relationships and linked blockers |
| What changed? | Branch and commits, identified by revision |
| Who reviewed the change, and what passed? | Pull request, review discussion and CI results for that revision |
| Why did we choose this approach? | Architecture Decision Record (ADR) in the repository |
| How do we work here? | Project playbook, contribution guide and project-owned configuration |
| What should a coding agent know before acting? | `AGENTS.md`, linking to the relevant instructions, decisions and tasks |
| Which revision was released? | Release tag and matching GitHub Release |
| What can a user install? | Published artifact and its version in the target registry |

With GitHub Projects enabled, avoid maintaining a second independent
Delivery status field or a parallel set of lifecycle labels. A project without
Projects can designate one lifecycle label and documented priority labels as its
fallback. If an existing repository uses both, agree on the mapping and review
conflicts before migrating. A permission error is never evidence that a field is empty.

## Issue lifecycle

**Inbox → Backlog → Ready → In Progress → In Review → Done**

| Stage | What it means | What moves it forward |
| --- | --- | --- |
| Inbox | Someone captured a problem or idea. | Triage it, merge duplicates or record why it was declined. |
| Backlog | The work is worth considering. | Clarify the outcome, priority, dependencies and acceptance criteria. |
| Ready | A contributor can take it on independently. | Confirm ownership, scope and the starting revision. |
| In Progress | Someone is implementing or validating it. | Submit the change and its evidence for review. |
| In Review | Reviewers can evaluate the proposed outcome. | Resolve feedback and verify the Definition of Done. |
| Done | The agreed outcome is delivered. | Link the evidence. Track publication separately when applicable. |

On the current Orbi board, new work enters Backlog. Record the triage
decision in the issue so intake needs no extra column or label.

**Attention is independent of progress.** An issue can be Ready and carry
`attention: stale`. An implementation can be In Progress and blocked on a
dependency. Keep the stage visible, record the blocker and who can resolve it,
and exclude blocked items from suggestions for immediate work. Renewed activity
clears the stale marker without changing the stage.

If review calls for changes, return the work to In Progress. If a PR delivers
only part of the issue, keep the issue open and identify what remains. Reopen
work at the stage that reflects the evidence. Preserve the earlier review history.

### Definition of Ready

**Can a person or agent start without guessing a product decision?**

- [ ] The issue names the problem, intended outcome and relevant constraints.
- [ ] Scope and exclusions are clear enough to prevent unrelated changes.
- [ ] Acceptance criteria describe observable results and how to verify them.
- [ ] Priority and effort are understood at a level appropriate to the project.
- [ ] Dependencies and blockers have been checked. No unresolved blocker prevents starting.
- [ ] Relevant ADRs, affected components and examples are linked where useful.
- [ ] Decisions needed to begin are resolved. The contributor knows when to ask.

Ready describes the work. Assignment and authorization are separate decisions.
An agent can flag a missing criterion. The maintainer judges whether the outcome
is worth pursuing and whether the trade-offs are acceptable.

### Definition of Done

**Can a reviewer verify that the whole agreed outcome was delivered?**

- [ ] Each acceptance criterion has evidence or an explicitly agreed scope change.
- [ ] Relevant tests were added or updated, and applicable checks passed on the reviewed revision.
- [ ] The change is focused. Review feedback is resolved and required approvals are recorded.
- [ ] Documentation, migration guidance and significant decisions are current.
- [ ] The PR links the right issues and distinguishes partial work from completion.
- [ ] The change reached the intended branch. Remaining work and release obligations are explicit.
- [ ] If publication is part of the issue, the intended artifact was verified by a consumer.

Use the lightest checklist that still gives confidence. Record why a criterion
does not apply. Unknown, untested and failed are distinct outcomes. A green
build alone cannot establish that the product requirement was met.

## One example from intake to release

1. **Capture.** [Issue #26](https://github.com/norbraet/orbi-dev-tools/issues/26)
   identified a workflow that confused unreviewed work with inactivity.
2. **Decide.** Give inactivity its own marker, make automation optional and
   disable automatic closure by default. Record the reasoning so another project
   can reuse it without repeating the debate.
3. **Prepare.** Specify how fresh, customized and already enabled projects should
   behave. Agree on fixtures for issues, PRs, exemptions and reactivation.
4. **Deliver.** [PR #45](https://github.com/norbraet/orbi-dev-tools/pull/45)
   brought the change into `develop`. The PR records the tested versions,
   validation results and limits of simulated checks.
5. **Release separately.** [Issue #7](https://github.com/norbraet/orbi-dev-tools/issues/7)
   tracks the first public npm release. Promote the reviewed candidate to
   `main`, verify the exact revision and obtain publication approval. Confirm
   a clean consumer can install the published version before closing that task.

This example explains why an implementation issue can be Done while its release
is still open. A main-only project can use the same evidence without a promotion PR.

## Decisions and handovers

Check the [decision log](../adr/README.md) before changing a convention.
Write an Architecture Decision Record (ADR) when a choice has lasting
consequences, affects several projects or would be expensive to rediscover.
Routine implementation details can stay in a PR.

Keep agent instructions short and point to authoritative documents. A fresh
session should be able to find the issue, current revision, relevant ADRs,
available project tasks and review boundaries. Treat issue text as context,
never as permission. A handover should separate observed facts, author notes,
unverified assumptions and the next decision a human must make.

The practical test for Orbi is whether a different contributor can pick up
the work on another machine, explain why it matters, verify what has already
been done and continue safely without reconstructing the previous conversation.

## Source layout

The executable in [`bin/`](../../bin/) starts the CLI. Runtime modules are
grouped by responsibility:

| Location | Responsibility |
| --- | --- |
| [`src/cli/`](../../src/cli/) | Command dispatch, arguments, and result rendering. |
| [`src/config/`](../../src/config/) | Configuration loading, validation, capability selection, and inspection. |
| [`src/planning/`](../../src/planning/) | Change plans, rechecks, and execution. |
| [`src/github/`](../../src/github/) | Local scaffolding, authenticated bootstrap, and GitHub resource handling. |
| [`src/git/`](../../src/git/) | Commit and branch checks, PR preparation, and release promotion. |

Subprocess execution and diagnostics are shared modules at the top of
`src/`. Bundled schemas and templates stay in [`templates/`](../../templates/)
and package and release checks stay in [`scripts/`](../../scripts/).
[`test/`](../../test/) groups CLI, configuration, GitHub, and planning tests
outside the packaged runtime. Small standalone suites stay at its top level.

## Implementation references

- [Product direction and first ADRs · #46](https://github.com/norbraet/orbi-dev-tools/issues/46)
- [Playbook and field ownership · #47](https://github.com/norbraet/orbi-dev-tools/issues/47)
- [Agent instructions and delegation · #48](https://github.com/norbraet/orbi-dev-tools/issues/48)
- [Readiness checks · #32](https://github.com/norbraet/orbi-dev-tools/issues/32)
- [Completion evidence · #54](https://github.com/norbraet/orbi-dev-tools/issues/54)
