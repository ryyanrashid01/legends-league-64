# Contributing

Thanks for looking. This project is small enough that one good pull request
moves it noticeably.

## Getting set up

You need [bun](https://bun.sh) and Docker.

```bash
bun install
cp .env.example .env.local
bun run db:up
bun run db:migrate
bun run ingest:fide      # ~2 min, gives you real ratings and the 2700 field
bun run seed:seasons
```

That alone is enough to work on the rating maths, the parsers, or the UI with
fixtures. For real games:

```bash
bun run ingest:backfill --from 2025-01     # one year, a few minutes
bun run resolve:players
bun run mark:armageddon
bun run compute:league && bun run compute:performance
bun run dev
```

Before opening a pull request:

```bash
bun run verify     # lint + typecheck + test
```

## How to think about changes here

**Never infer meaning from a name.** Format, variant and game type are decided
by structural fields — the game's own time control, Lichess's `fideTC`, the
clocks in the movetext — or they are not decided at all. Event names change
year to year and cannot distinguish a classical game from the Armageddon played
straight after it. Matching names to decide *what to fetch* is fine; matching
them to decide *what a number means* is not.

**A visible gap beats a confident wrong number.** A game we cannot classify
structurally is stored, kept, and simply does not score. Someone can fix it
later. A guess is much harder to notice and much more expensive.

**Join on FIDE id, never on name.** Unresolved names go to
`unmatched_players` for review. A wrong join corrupts a player's whole season.

**Keep the raw source field.** `time_control` is stored verbatim on every row
precisely so a parser correction can be replayed over the whole corpus without
re-ingesting it. `bun run reclassify` does exactly that.

**Be polite to Lichess.** One request at a time, through `LichessClient`. Do
not add concurrency. They are a nonprofit relaying these games for free.

**Tabular numerals.** Every rating, score and delta uses `.num`, or the table
shimmers as values update.

## Where the reasoning lives

- [docs/RATINGS.md](docs/RATINGS.md) — why each table measures what it does.
  Read this before touching `src/lib/ratings/`.
- [docs/DATA.md](docs/DATA.md) — what the real data does that the documentation
  does not mention. Read this before touching `src/lib/ingest/` or
  `scripts/ingest/`.

Both exist because the reasoning is not reconstructible from the code, and
several decisions look arbitrary until you know what they are defending
against.

## Tests

The rating maths and the ingest parsers are pure functions and are covered.
When you fix a parsing bug, add the **real string that broke it** as a test
case — most of the existing suite is exactly that, and it is why the same bug
has not come back twice.

## Reporting a wrong number

You do not need to write code to help. If a figure looks wrong to you as a
chess player, open an issue with the player, the season and what you expected.
Several real bugs were found that way.

Useful detail: the player's profile page shows the full ledger, so you can
usually point at the exact game that should not be there — or the one that is
missing.
