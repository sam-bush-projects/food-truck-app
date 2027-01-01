---
spec: docs/specs/cross-pr-conflicts.md
---

# cross-pr-conflicts: handoff

## Plan

Slices 1 to 3 were built in the template and came with the copy, so their plan is not repeated here.

Spec: docs/specs/cross-pr-conflicts.md.

- Slice 4 (AC-5, AC-9), ported from template PR 148 and reviewed 2027-01-01 by the main session: `.github/workflows/pr-conflicts.yml` only.
  - Concurrency: group `pr-conflicts`, `queue: max`, no `cancel-in-progress` key. Its AC-5 test changes with the spec. The Slices table lists AC-5 under slice 2 only, because `checkSpecSlices()` allows a criterion in one slice.
  - Find step: fetch each PR's ref on its own, up to 3 tries with `sleep 5` between them. A PR that still fails is left out of the refs passed to the script, and the job summary names it. Write the PRs that were not checked (left out, or in `mainConflicts`) to a file.
  - Comment step: no API write for a PR in that file.
  - AC-9 test: runs the two `run` scripts from the parsed YAML with stub `gh`, `git`, `node` and `sleep`, and the real `jq`.
  - Text only: the comment in `scripts/pr-queue.mjs` (`checkReasons`). Its behaviour stays.

Risks: slice 4's own PR runs its own copy of the workflow with main's script. That works, because the script doesn't change.

## Slices

| #   | State     | Branch                       | PR  |
| --- | --------- | ---------------------------- | --- |
| 1   | merged    | claude/project-thread-j958fa | #49 |
| 2   | merged    | claude/project-thread-8umeig | #54 |
| 3   | merged    | claude/project-thread-0llc8w | #65 |
| 4   | in review | claude/project-thread-4auwo6 |     |

The branches and PRs of slices 1 to 3 are in the template.

## Next session

No slice is left to build. Start line: `Run AC-6 and AC-8 of docs/specs/cross-pr-conflicts.md`, in a new session from latest main (once slice 4 is merged; the queue is on, so both can run then).

Now: branch claude/project-thread-4auwo6, nothing uncommitted, last `pnpm check` passed, next action merge slice 4's PR, then mark slice 4 merged and run AC-6 and AC-8.

Read: the spec (AC-6, AC-8 and Live procedure results) and `docs/setup.md` (Pending live procedures).

Lessons:

- AC-6: record the result in the spec, the `docs/setup.md` row and the spec index status.
- Left open in the template's slice 2: refs passed twice (or as both `origin/pr/<n>` and `refs/remotes/origin/pr/<n>`) are not de-duplicated.
- Slice 4: GitHub rejects `queue: max` together with `cancel-in-progress: true` (seen in the template). A run on a PR waits for the runs before it, so its check can stay pending for a few minutes when many PRs change at once.
- Slice 4: `pnpm check` now needs `jq`. `docs/setup.md` has its row.
