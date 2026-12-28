# 0004. Keep core workflows independent of AI providers

**Accepted** · 2026-12-28 · [Decision log](README.md)

## Context

A contributor returning on another machine may have a different assistant
or no AI account. They still need to understand the issue, reconstruct the
current state and verify what the previous contributor did.

## Decision

Keep core workflows usable by a person through the CLI and repository
documentation. Give agents access to the same evidence and checks.
Record decisions in version control and work status in the
[authoritative project fields](../architecture/overview.md#ownership-model).
Identify missing evidence explicitly.

AI assistance is optional. Before sending project content to a provider,
show what would be shared and obtain permission. Generating a suggested PR
description grants no authority to post it, merge it or publish a release.

## Alternatives and consequences

A provider-specific assistant could offer a richer interface but would tie
the workflow to one account and its history. Human-only prose is simple
to maintain but harder for tools to interpret consistently. Supporting
both people and agents requires stable outputs and documented failure modes.

## Evidence and open choices

The [current commands](../../bin/orbi-dev-tools.mjs) work without an AI
provider. [#28](https://github.com/norbraet/orbi-dev-tools/issues/28)
tracks structured output. [#2](https://github.com/norbraet/orbi-dev-tools/issues/2)
tracks optional PR summaries.

**Proposed** — Evaluate an MCP interface after the CLI has been exercised
in real handovers ([#57](https://github.com/norbraet/orbi-dev-tools/issues/57)).
Adopting such an interface remains an open decision.
