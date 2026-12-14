<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:project-notes -->

## Legends League 64

A chess site with two season-long tables: the **Legends League** (every 2700+
player resets to 2700 points on 1 January and scores against their own real
rating) and a **performance table** (what level each player actually played at).

Read `docs/RATINGS.md` before touching anything in `src/lib/ratings/` — the
choice of which rating sets the expectation is load-bearing and the reasoning is
not reconstructible from the code.

Read `docs/DATA.md` before touching anything in `src/lib/ingest/` or
`scripts/ingest/` — it lists seven things real Lichess and FIDE data does that
the documentation does not mention, each of which has already cost debugging
time once.

### Conventions

- **Join on FIDE id, never on name.** Unresolved names go to
  `unmatched_players`. Never fuzzy-match at ingest.
- **Never drop a game you could classify later.** `format` is nullable and the
  raw `time_control` is kept.
- **Never mix formats.** Classical, rapid and blitz are separate rating pools
  and separate leagues.
- **Tabular numerals everywhere.** Every rating, score and delta sets
  `font-variant-numeric: tabular-nums`, or the table shimmers as it updates.
- **Semantic tokens only.** Components use `--color-*` from `globals.css`, never
  raw Tailwind colours. Carried over from the taqyeem setup.
- **One request at a time to Lichess.** Everything goes through
  `LichessClient`. Do not add concurrency.
- Run `bun run verify` (lint, typecheck, tests) before calling anything done.

<!-- END:project-notes -->
