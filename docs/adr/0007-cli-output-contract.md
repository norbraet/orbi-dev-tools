# 0007. Version the CLI output contract

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

Reading terminal logs makes automation depend on wording and interleaved
subprocess output. A failed operation may have already written some changes.
A caller needs that evidence before deciding whether to retry.

## Decision

Produce one public result for a supported invocation and render it as text
or one JSON document. Version the response independently of project settings
and package releases. Publish a schema, stable codes, examples and a discovery
command. Validate responses against the schema in contract tests.

JSON implies unattended operation. Require an explicit preview or apply choice
for automation that can change the project. Reject unsupported modes before
execution. Keep subprocess streams, execution callbacks and snapshots private.
Report incomplete discovery separately from interrupted execution.

## Alternatives and consequences

Parsing plain text would cost less initially but couple clients to presentation.
Separate agent commands would duplicate decisions about plan verification and
permissions. Shared results keep both renderers aligned and require us to
maintain compatibility, sanitize public fields and test real CLI responses.
Clients must inspect the version, status and operation details before retrying.

## Evidence

[#28](https://github.com/norbraet/orbi-dev-tools/issues/28),
[automation guide](../../README.md#automation-and-json-output),
[response schema](../../templates/output/schema-v1.json),
[contract tests](../../test/structured-cli.test.mjs) and
[ADR 0003](0003-explicit-opt-in-automation.md).
