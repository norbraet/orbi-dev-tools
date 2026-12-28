# 0006. Separate capability selection from execution

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

A project may need issue forms without scheduled jobs or permission to edit
GitHub. Generating every workflow alongside the forms can enable automation
as soon as those files reach the remote.

## Decision

Use a small internal registry for supported workflow templates. In version 1,
select local definitions, automation files and bootstrap scopes independently.
Profiles select conventions and local scaffolding only. Validate incompatible
choices before discovery. Use the existing preview and apply plans for changes.
Keep an explicit policy switch for inactivity management.

## Alternatives and consequences

One switch per integration hides side effects. An extensible plugin runtime
would require an execution and trust model before we have a use case.
Explicit selections require more choices but keep defaults conservative.
Removing a selection stops future generation. Maintainers still decide how
to retire active workflows and remote settings.

## Evidence

[#49](https://github.com/norbraet/orbi-dev-tools/issues/49),
[opt-in automation](0003-explicit-opt-in-automation.md),
[capability reference](../../README.md#select-capabilities),
[preview and execution](../../README.md#preview-and-apply).
