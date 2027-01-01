---
spec: none
---

# review-rounds-gaps: handoff

## Next session

Start line: `Port template PR 150 (issue 14) with the port-template skill`, in a new session from latest main.

Now: the port of template PR 146 (issue 10) is in review on `claude/project-thread-by7l6w`, next action port template PR 150 (issue 14) after it merges: it fixes the wrong round numbers below. That port deletes this file.

Read: issue 14, `docs/specs/retro-collect-week.md`, `.claude/skills/port-template/SKILL.md`, the `reviewRounds()` note in `packages/harness/AGENTS.md`.

Lessons:

- Any number before `round` counts as the rounds: `slice 1 round 2` shows `1`, `PR #20 round 2` shows `20` and `21 round` shows `21`. AC-4 counts only `1 round`.
- Keep the space in `reviewRounds()` (`code ?? " "`), not the template's empty string: CodeQL fails that.
