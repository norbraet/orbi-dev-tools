# Orbi project management playbook

Use [Delivery by epic](https://github.com/users/norbraet/projects/8/views/6)
to choose work and [Epics](https://github.com/users/norbraet/projects/8/views/7)
to review outcomes. For intake, check the
[full backlog](https://github.com/users/norbraet/projects/8/views/1)
and [open issues](https://github.com/norbraet/orbi-dev-tools/issues).
The delivery view filters on parent issue, so new issues can be missing there.

## Decide where to look

| Question | Authoritative source | Who acts |
| --- | --- | --- |
| What outcome will we accept? | Issue description, scope and acceptance criteria | Maintainer agrees scope and judges completion. |
| Who is doing it? | Issue assignees and explicit delegation | Maintainer or authorized contributor confirms ownership. Assignment alone grants no release authority. |
| What belongs together? | Parent and sub-issue links | Maintainer groups independently reviewable work under an outcome. Keep small checks in the issue. |
| What must happen first? | GitHub **Blocked by** links | Contributor records the prerequisite on the dependent issue and names who can resolve it. Use ordinary links for related work. |
| When do we want it? | Milestone on the work issue | Maintainer selects a delivery target. Epics can span milestones and stay outside delivery counts. |
| What stage is it in? | Project **Status** | Contributor updates progress within their remit. Maintainer verifies completion against the issue. |
| What comes first and how big is it? | Project **Priority** (P0 highest through P2) and **Size** (XS through XL) | Maintainer prioritizes. Contributor estimates and flags uncertainty. Blank means unknown. |
| What passed? | PR diff, review and CI for the exact revision | Author links evidence. Reviewer checks the revision and unresolved feedback. |
| Why this approach? | [Accepted ADRs](adr/README.md) | Maintainer accepts or supersedes decisions. |
| What shipped? | Tag and GitHub Release for the revision, registry for the installable version | Release maintainer verifies both against the [release guide](RELEASING.md). |

People and agents use the same evidence. An agent can report gaps and
suggest transitions. Only make changes within the authority delegated for
the task. If you cannot read a field, report it as unavailable.

## Move an issue through the board

| Event | Status | Action |
| --- | --- | --- |
| Intake | Backlog | Capture the problem and expected outcome. Check for duplicates. Treat an issue without a triage decision as inbox work. |
| Triage | Backlog | Record the decision and reason in the issue, for example “Keep for M2 pending the setup design.” Link the parent and dependencies. For duplicates, link the original and close with the reason. Exclude declined work from delivered counts. |
| Ready to start | Ready | Apply the Ready check below. A maintainer can flag eligible work without assigning it. |
| Work starts | In progress | Confirm the owner, starting revision and intended base branch. Link the working branch or draft PR. |
| Review requested | In review | Link the reviewable PR, verification results and remaining scope. Return to In progress if changes are requested. |
| Partial PR merged | In progress | Record what landed and what remains. Keep the issue open. If another PR is already under review, use In review. |
| Outcome verified | Done | Apply the Done check below. Verify issue closure and board status after the merge. |
| Reopened | Backlog, Ready or In progress | Preserve previous evidence, explain the unmet criterion and choose the stage that reflects current work. Use a new issue for new scope. |

**Blocking and inactivity are independent of Status.** A new blocker on
queued work sends it back to Backlog if it prevents starting. For active
work, keep the current stage and record what is blocked. Exclude blocked
items from next-task suggestions. Recheck readiness when the dependency
clears. An optional `attention: stale` marker prompts review. Clear it on
renewed activity without advancing the issue.

### Definition of Ready

- [ ] A contributor can state the outcome, exclusions and how to verify it.
- [ ] Priority, approximate effort and dependencies are understood. No blocker
      prevents starting and no product decision needs to be guessed.
- [ ] Relevant decisions and examples are linked. The contributor knows which
      actions need further authorization.

### Definition of Done

- [ ] Every agreed criterion has evidence or a maintainer-approved scope change.
- [ ] Review is resolved, required checks passed on the reviewed revision,
      and the intended branch contains the change.
- [ ] Documentation and decisions are current. Record remaining obligations
      and verify publication through a consumer when the issue requires it.

Use the [full working agreements](architecture/overview.md#issue-lifecycle)
for edge cases. Record skipped checks and reasons. Missing evidence stays
unknown until verified.

## Trace a change through release

1. [#46](https://github.com/norbraet/orbi-dev-tools/issues/46) required both
   a vision and decision records. [PR #66](https://github.com/norbraet/orbi-dev-tools/pull/66)
   used `Refs #46` and named the missing ADRs. Its merge delivered the vision.
2. [PR #67](https://github.com/norbraet/orbi-dev-tools/pull/67) added the
   records and verification evidence. It used `Closes #46` against the
   default branch, `develop`. After merge, #46 was closed and Done.
   For a different base, check closure explicitly after integration.
3. For the first release, identify the promotion PR from `develop` to
   `main` and verify the candidate contains both changes. Link the PR and
   exact SHA from [#7](https://github.com/norbraet/orbi-dev-tools/issues/7).
   Follow the release guide and record the tag, GitHub Release, npm version
   and clean installation result. These steps remain pending in this example.

## Weekly triage example

This walkthrough uses the board as observed on 2026-12-28. Refresh the
linked issues and Project fields before making decisions in a later review.

1. Check new and reopened issues in the full backlog. Reconcile scope,
   missing parents and duplicates before ranking tasks.
2. Review active work first. [#7](https://github.com/norbraet/orbi-dev-tools/issues/7)
   is open, P1 and In progress. Earlier CI and publication dry runs are
   evidence for those revisions. [#52](https://github.com/norbraet/orbi-dev-tools/issues/52)
   still blocks completion. Keep #7 active and ask the release maintainer
   for rehearsal evidence before publication.
3. Audit a completed item. [#26](https://github.com/norbraet/orbi-dev-tools/issues/26)
   is closed and Done. [PR #45](https://github.com/norbraet/orbi-dev-tools/pull/45)
   delivered optional inactivity management. The pending npm release belongs
   to #7, so #26 stays Done.
4. Recheck dependencies on the current milestone. For example, closing #46
   removes a prerequisite for [#47](https://github.com/norbraet/orbi-dev-tools/issues/47).
   Check its scope, priority and effort before recommending it. Record the
   next action and owner for anything waiting on a decision.

## Handle conflicting fields and projects without a board

The Orbi board uses built-in Status and P0–P2. The consumer
[project template](../templates/github/project.yml) declares
`delivery_status` and four priority levels. The
[label template](../templates/github/labels.yml) also includes lifecycle
and priority labels. Applying these as parallel authorities would make it
unclear which value to trust. For example, a blocked label alone loses
the distinction between queued and active work.

When sources disagree, record the issue, both observed values and the
designated authority. Check the latest PR or maintainer decision. Ask the
maintainer to approve any mapping before migration, especially where four
priorities would collapse to three. Leave live fields, labels and rules
unchanged during diagnosis.

For a repository that deliberately operates without Projects, document
one label per dimension in its contribution guide. For example, choose one
of `status: backlog`, `status: ready`, `status: in-progress`, `status: in-review`
or `status: done`, one `priority:` label and optionally one `size:` label.
Replace the previous value on transition. Keep intake in Backlog and
dependencies in GitHub relationships. These are example conventions for
that repository. A temporary loss of Project access does not trigger a
switch to labels.
