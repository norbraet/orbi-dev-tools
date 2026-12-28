# Architecture decision log

The [product vision](../architecture/overview.md) describes what Orbi aims
to do. These records explain why. An accepted decision guides new work.
Check the [CLI documentation](../../README.md) for what ships today.

| Record | Status | Question |
| --- | --- | --- |
| [0001](0001-single-modular-cli.md) | Accepted | Which integrations belong in Orbi? |
| [0002](0002-project-ownership-and-governance.md) | Accepted | Who controls project files and repository policy? |
| [0003](0003-explicit-opt-in-automation.md) | Accepted | What does enabling an automation authorize? |
| [0004](0004-provider-independent-agent-support.md) | Accepted | Can the workflow run without an AI provider? |
| [0005](0005-versioned-configuration.md) | Accepted | How does Orbi resolve project settings reproducibly? |
| [0006](0006-capability-selection.md) | Accepted | What does selecting a capability allow Orbi to do? |
| [0007](0007-cli-output-contract.md) | Accepted | How can people, CI and agents interpret the same command outcome? |

Records 0001–0004 capture the direction agreed in
[#46](https://github.com/norbraet/orbi-dev-tools/issues/46) and
[PR #66](https://github.com/norbraet/orbi-dev-tools/pull/66).

## Propose and accept a decision

1. Check for an existing decision. Link its file from the issue and explain
   which constraint or new evidence matters.
2. Use the next unused four-digit number and a short descriptive filename.
   Add a **Proposed** row here and a matching record with the date, context,
   decision, alternatives, consequences and evidence. Identify open questions.
3. Link the record from the PR and link back to the issue and review evidence
   in the record. A maintainer accepts the choice explicitly in review.
   Update the record and index to **Accepted** and record the acceptance date.
   Leave unresolved choices **Proposed**. An agent may draft a decision.
   The maintainer owns acceptance.

## Supersede a decision

Propose a new numbered record explaining what changed, how existing projects
are affected and how to migrate. Link to the old record. Until acceptance,
the existing decision still applies.

When the replacement is accepted, mark the old record **Superseded** in
both its header and this index. Add a dated link to its successor and a
reciprocal link in the new record. Update current guidance in the same PR.
Preserve the original rationale, evidence and filename so past reviews
remain understandable.
