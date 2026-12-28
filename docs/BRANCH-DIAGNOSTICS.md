# Read-only branch diagnostics

This design covers the optional GitHub checks planned for
[doctor #29](https://github.com/norbraet/orbi-dev-tools/issues/29).
For current setup and migration, see [branch protection](../README.md#branch-protection).

## Evidence

1. Run GitHub checks only on request. Verify the configured host, repository
   and Git origin first. In offline mode, make no network calls.
2. Resolve the project's actual permanent branches. Inspect effective rules for
   each selected branch, including overlapping or inherited protections where
   visible. Report any gaps in visibility, including classic branch protection.
3. For each required check, retain its exact context and expected app ID when
   present. Compare with check runs and commit statuses for the latest relevant
   PR revision on that base branch. Include the PR and commit in the evidence.
   Read all pages. Keep incomplete results separate from confirmed absences.
4. Use local workflow definitions to explain possible causes such as branch
   filters or renamed jobs. Use observed names for matrix jobs, reusable
   workflows and external checks. Never infer that an external check is
   missing just because no local workflow defines it.

## Findings

Each finding includes the branch, check and provider when applicable, severity,
evidence, reason and a manual next step. Use the same findings for human and
machine output. Exclude credentials and raw authenticated URLs.

| Evidence | Finding and next step |
|---|---|
| Matching context and expected provider | Report the observed conclusion. Distinguish a failing job from a missing check. |
| Only a different provider reported the name, or multiple sources could match | Warn and ask the maintainer to verify the check source in GitHub. |
| Complete PR evidence with no matching check | Warn that the check was unobserved on this revision. Inspect triggers, paths and renamed jobs. |
| Skipped, pending or cancelled job | Report the actual state and ask the maintainer to inspect the run. |
| No PR yet, offline, denied access or incomplete discovery | Mark verification unavailable and explain how to obtain evidence. Never claim the branch is unprotected. |

Use mocked responses for these cases, including different checks on release
and integration branches. Assert that diagnostics cannot edit policies, rerun
workflows, create a test PR or invoke bootstrap.
