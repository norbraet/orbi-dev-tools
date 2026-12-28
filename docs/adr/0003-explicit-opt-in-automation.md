# 0003. Require explicit selection of optional automation

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

Marking an issue inactive can help a maintainer triage it. Closing it can
remove valid planned work. These actions have different consequences even
when the same workflow performs both.

## Decision

Keep optional automation disabled until the project selects it. Describe
its scope, trigger, permissions and effects before activation. A scheduled
workflow can repeat the authorized action within that scope.

Keep diagnostics read-only. Distinguish preview, applying local changes,
writing to GitHub, merging and publishing. Permission for one action does
not imply permission for the next. Check the target again before applying
a plan and explain how to recover from partial failure.

For example, enabling inactivity management permits marking eligible items.
Automatic closure requires a separate choice for each item type.

## Alternatives and consequences

Enabling every workflow by default saves setup steps but can change live
repositories unexpectedly. Asking for confirmation on every run prevents
unattended use. Explicit configuration supports repeatable runs and requires
tests for fresh, enabled and previously customized projects.

## Evidence

[#26](https://github.com/norbraet/orbi-dev-tools/issues/26) and
[PR #45](https://github.com/norbraet/orbi-dev-tools/pull/45) established
the [inactivity defaults](../../README.md#optional-inactivity-management).
The [policy tests](../../test/github-stale.test.mjs) exercise those settings.
