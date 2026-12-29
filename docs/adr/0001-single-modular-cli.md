# 0001. Keep one modular CLI

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

Setting up a project, preparing a PR and checking a release all depend on
the same repository conventions. Separate scripts can disagree about the
target branch or interpret the same configuration differently.

## Decision

Provide one CLI across the five [product areas](../architecture/overview.md).
Share configuration, planning and validation. Keep tool-specific behavior
in optional integrations. A project can adopt one capability at a time.

### Integration criteria

Before adding an integration, show in the issue or PR that it meets all
three conditions.

1. Name a recurring task across projects and the product area it serves.
   Identify which parts scaffold files, perform actions or diagnose state.
2. Describe the shared behavior independently of the tool. A project may
   expose a test task through mise or its own command, for example.
3. Show what happens when the tool is absent or disabled. Identify required
   permissions, preview any changes and verify unrelated workflows still work.

Keep application-specific choices such as a Flutter state management library
in the consuming project.

## Alternatives and consequences

Separate CLIs allow independent releases but duplicate configuration and
discovery. A mandatory toolchain simplifies testing but excludes projects
with existing tools. One CLI gives users a common entry point and requires
us to test optional combinations and manage compatibility across commands.

## Evidence

The [CLI dispatcher](../../src/cli/main.mjs) routes commands to separate
modules. [Local setup](../../src/github/init-github.mjs) and
[GitHub bootstrap](../../src/github/bootstrap-github.mjs) illustrate the split.
