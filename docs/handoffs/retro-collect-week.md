---
spec: docs/specs/retro-collect-week.md
---

# retro-collect-week: handoff

## Plan

Reviewed 2027-01-01 by the main session. Each slice ports the template's PR for that slice, one `template-sync` issue each. The script and the tests stay the same as the template's, so later ports apply cleanly.

- **Slice 1** (AC-1 to AC-3): template PR 140, issue 7. Merge it before Monday 2027-01-04 15:00 UTC, when the first weekly retro runs.
- **Slice 2** (AC-4, AC-5): template PR 141, issue 8. It changes `reviewRounds()` in `scripts/retro-collect.mjs`, with a fixture and AC-4 tests in `retro-collect.test.ts`. Add a pending row for AC-5 to `docs/setup.md`, with this repo's own expected values from the spec.

## Slices

| #   | State     | Branch                       | PR  |
| --- | --------- | ---------------------------- | --- |
| 1   | merged    | claude/project-thread-7fyg1j | #22 |
| 2   | in review | claude/project-thread-46cj7g |     |

## Next session

Start line: `Record AC-5 of docs/specs/retro-collect-week.md and close the spec`, in a new session from latest main, once slice 2's PR is merged.

Now: branch claude/project-thread-46cj7g, uncommitted none, last `pnpm check` passed, next action once slice 2's PR is merged: close the spec, which is also the port of template PR 145 (issue 9): run AC-5, record it in the spec, mark its `docs/setup.md` row done, then follow `docs/specs/README.md` Workflow step 6. Open follow-up: a comment mark in double-backtick code still hides the reviewer line, and `1 round` shows `?`; the ports of template PRs 146 and 150 (issues 10 and 14) fix both. Keep the space that replaces a comment in `reviewRounds()` in those ports: CodeQL fails the template's empty string.

Read: the spec, this file, the AC-5 row in `docs/setup.md`, `.claude/skills/port-template/SKILL.md`.
