---
spec: docs/specs/grill-me.md
---

# grill-me: handoff

## Plan

Slice 1 was built in the template and came with the copy, so its plan is not repeated here.

### Slice 2

Ported from template PR 152 and reviewed 2027-01-01 by the main session. AC-6, AC-7 and AC-8 are proved in `packages/harness/test/grill-me.test.ts`; AC-9 is live, after merge.

- **`write-spec` step 1** (AC-6): don't renumber the steps. With no agreed brief, it decides whether the request is a new idea, in the spec's words (**What counts as a new idea**). For a new idea it says in one line that it starts with a few questions, and runs `grill-me` before it creates the spec file. Only the person can skip it; then each guess becomes an open question.
- **`grill-me`** (AC-7): the description gains "when a human brings a new idea". A clear idea still gets the restatement, one short round and the final question. When `write-spec` started the interview, go back to it with the agreed brief without asking.
- **Docs** (AC-8): the `grill-me` row in `AGENTS.md`, with no net growth; the first step of Build in `README.md`; the `grill-me` and `write-spec` bullets of `docs/harness-bootstrap-prompt.md`, not its version line; the AC-9 row in `docs/setup.md`; the spec index.

## Slices

| #   | State     | Branch                         | PR  |
| --- | --------- | ------------------------------ | --- |
| 1   | merged    | `claude/project-thread-fu9omj` | #90 |
| 2   | in review | `claude/project-thread-awejsb` |     |

Slice 1's branch and PR are in the template. Slice 2's are in this repo.

## Next session

Start line: `Record AC-5 and AC-9 of docs/specs/grill-me.md`, in a new session from latest main, after slice 2 merges. No slice is left to build.

Now: branch `claude/project-thread-awejsb`, uncommitted files none, last `pnpm check` passed, next action: after slice 2 merges, mark it merged, run the AC-5 and AC-9 live procedures, record them, set the spec to `implemented` and delete this handoff.

Read: AC-5 and AC-9 in the spec, and their rows in `docs/setup.md`.

Lessons: `packages/harness/test/grill-me.test.ts` checks skill text one sentence at a time, so keep each rule in one sentence.
