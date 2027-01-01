# Template sync

Which pull requests merged into the template have been ported here (spec: `docs/specs/template-sync.md`). `pnpm template:sync` lists the ones with no row, and a daily workflow opens a `template-sync` issue for each.

Upstream: sam-bush-projects/ai-bootstrap
Since: 2026-12-28

This repo was copied from template commit `086deada9f81` (template PR 135).

| Template PR | Status  | Port | Notes                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #136        | skipped |      | More of the `harness-eval` pilot, whose spec says it is not ported. The earlier part came with the copy (#131, #132, #134); it was removed on 2027-01-01, as Sam approved.                                                                                                                                                                                                                                  |
| #138        | adapted | #18  | Rules, skills and docs. `docs/setup.md` loads `nvm.sh` with `--no-use`, as template #147 does: without it the command stops in this repo when Node 26 is not installed yet. Left out: the template's retro and its log rows, handoff edit, README steps and bootstrap prompt, and the `retro-collect-week` spec. #138 added that spec and #140 builds it, so copy it from the template in the port of #140. |
| #140        | adapted | #22  | Slice 1 of `retro-collect-week`; its spec came first, in PR 20. Script, tests and workflow as in the template. The spec's Problem and AC-5 use this repo's own PRs.                                                                                                                                                                                                                                         |
| #141        | adapted |      | Slice 2 of `retro-collect-week`. Fixture and tests as in the template. `reviewRounds()` turns a comment into a space, not nothing: CodeQL flags the template's form. The handoff and the AC-5 row in `docs/setup.md` are this repo's own, with its own expected values.                                                                                                                                     |
