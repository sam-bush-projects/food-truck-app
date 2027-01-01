# Food Truck App

A live map of food trucks: who is open now, and who will be where later. Trucks post where they will be and for how long, and the pin comes down when their posted time runs out. The goal is a map people can trust: if a pin is there, the truck is there.

**Status:** just set up. The development harness is in place, and no product code exists yet.

- Product and rules for coding agents: [`AGENTS.md`](AGENTS.md)
- Specs: [`docs/specs/`](docs/specs/README.md)
- Human setup and its state: [`docs/setup.md`](docs/setup.md)

## How we work

The harness (the files, checks, agents and rules) comes from [ai-bootstrap](https://github.com/sam-bush-projects/ai-bootstrap). A coding agent plans, builds and tests; a human approves every spec.

### A. Get ready

1. Use Node 26 (`.nvmrc`) and pnpm (`packageManager`).
2. Install and check: `pnpm install`, then `pnpm check`. The check also needs `jq`.
3. Do the human setup in [`docs/setup.md`](docs/setup.md) before the first feature.
4. When a new folder is security-sensitive, add it to `.github/security-paths.txt`. A change to a listed path needs a security review before the push.

### B. Build

1. Start your first feature by describing it. A new idea starts with the `grill-me` interview, unless you say skip, and `write-spec` then drafts the spec from the agreed brief.
2. Build an approved spec with `implement-spec`, one slice per pull request.
3. Every Monday `retro.yml` opens a `Retro: week of <date>` issue. Run the `retro` skill on it. Lessons so far: [`docs/retros/`](docs/retros/README.md).
