# Template sync

Which pull requests merged into the template have been ported here (spec: `docs/specs/template-sync.md`). `pnpm template:sync` lists the ones with no row, and a daily workflow opens a `template-sync` issue for each.

Upstream: sam-bush-projects/ai-bootstrap
Since: 2026-12-28

This repo was copied from template commit `086deada9f81` (template PR 135).

| Template PR | Status  | Port | Notes                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #136        | skipped |      | More of the `harness-eval` pilot, whose spec says it is not ported. The earlier part came with the copy (#131, #132, #134) and is still here.                                                                                                                                                                                                                                                               |
| #138        | adapted | #18  | Rules, skills and docs. `docs/setup.md` loads `nvm.sh` with `--no-use`, as template #147 does: without it the command stops in this repo when Node 26 is not installed yet. Left out: the template's retro and its log rows, handoff edit, README steps and bootstrap prompt, and the `retro-collect-week` spec. #138 added that spec and #140 builds it, so copy it from the template in the port of #140. |
| #140        | pending |      | Slice 1 of `retro-collect-week`. Only its approved spec is here so far.                                                                                                                                                                                                                                                                                                                                     |
