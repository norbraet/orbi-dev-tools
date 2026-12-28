# 0005. Resolve versioned settings from the project

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

An unversioned configuration assumes separate integration and release
branches. Changing that default in place would redirect PRs in existing
projects. A contributor and CI must be able to explain the same result.

## Decision

Keep the nearest project JSON file authoritative. Preserve legacy behavior
when the version is absent. Version the file format with an integer independent
of package versions. Resolve defaults, one built-in profile, explicit project
fields and supported one-run overrides in that order. Replace lists as units.
Preserve false and empty selections. Expose field origins offline.

## Alternatives and consequences

Personal settings or multiple inherited profiles reduce repetition but
make results depend on another machine or merge order. A single profile
keeps precedence predictable. Projects commit their own exceptions and
choose when to migrate. We must test legacy and versioned files separately.

## Evidence

[#49](https://github.com/norbraet/orbi-dev-tools/issues/49),
[configuration reference](../../README.md#configuration-reference),
[resolver tests](../../test/versioned-config.test.mjs).
