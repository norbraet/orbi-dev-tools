# 0002. Keep project files and governance under project control

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

Two repositories can use the same issue forms while requiring different CI
jobs or protecting different branches. A shared default can become incorrect
as soon as a project customizes its workflow.

## Decision

Orbi owns its templates and the conventions for interpreting configuration.
The project owns the resulting files, overrides, application code, credentials
and governance. A package upgrade alone leaves generated files untouched.
Show conflicts and let the maintainer choose how to reconcile them.

Maintainers configure GitHub rulesets and required checks directly.
Orbi can explain local branch policy and check an operation against it.
A local check cannot establish which protections GitHub enforces.

## Alternatives and consequences

Enforcing one central ruleset reduces manual setup but can block merges
when check names differ. Maintaining independent copies of every script
allows customization but makes fixes harder to share. Project ownership
keeps upgrades deliberate and leaves maintainers responsible for reviewing
drift and verifying remote protections.

## Evidence

[#25](https://github.com/norbraet/orbi-dev-tools/issues/25) and
[PR #44](https://github.com/norbraet/orbi-dev-tools/pull/44) removed
automatic ruleset management. See [branch protection](../../README.md#branch-protection)
for current behavior and the [branch diagnostics design](../BRANCH-DIAGNOSTICS.md)
for proposed read-only GitHub checks.
