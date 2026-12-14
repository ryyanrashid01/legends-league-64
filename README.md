# Legends League 64

Live ratings for elite chess, plus two season-long tables that 2700chess does not
have:

- **Legends League** — every 2700+ player resets to 2700 points on 1 January and
  earns points by beating their own real rating's expectations. A league table
  with a form guide, matchday cadence and a season race.
- **Performance table** — what level each player actually played at, month by
  month and across the year, fitted properly so a short hot streak does not
  outrank a long strong season.

Why both, and why each is built the way it is: **[`docs/RATINGS.md`](docs/RATINGS.md)**.
Where the games come from and what the real data does that the docs do not
mention: **[`docs/DATA.md`](docs/DATA.md)**.

## Running it

```bash
bun install
cp .env.example .env.local
bun run db:up            # Postgres 18 on 127.0.0.1:55434
bun run db:migrate
```

Then load data, in this order:

```bash
bun run ingest:fide       # FIDE rating lists — the real ratings and the 2700 gate
bun run seed:seasons      # season rows for the current year
bun run ingest:backfill    # 931k historical games from Hugging Face (~15 min)
bun run ingest:broadcasts  # everything since, from the Lichess API
bun run compute:league     # rebuild the ledger and standings
```

`ingest:backfill` reads Parquet over HTTP range requests, fetching only the
columns it needs — that skips `movetext`, roughly four fifths of every file.
Pass `--download` to cache whole shards locally instead (~30 MB a month), and
`--from 2024-01 --to 2024-12` to limit the range. `--dry-run` parses and reports
without storing.

`ingest:broadcasts` walks finished rounds it has not already taken. A finished
round never changes, so steady state is a handful of requests a night.

## Development

```bash
bun run dev
bun run test       # 56 tests, mostly the rating maths and the ingest parsers
bun run verify     # lint + typecheck + test
```

## Stack

Next 16 · React 19 · Tailwind v4 (CSS-first `@theme`) · shadcn on Base UI
(`base-nova`) · Drizzle + Postgres 18 · TanStack Table · Recharts · bun · vitest

## Credits

Games via [Lichess Broadcasts](https://lichess.org/broadcast). The historical
corpus is the [Lichess tournament games
dataset](https://huggingface.co/datasets/Lichess/tournament-chess-games),
CC-BY-SA-4.0. Ratings from [FIDE](https://ratings.fide.com).

Lichess is a nonprofit run on donations and volunteer relay operators, and asks
that clients stay polite rather than scrape. If this ships, support them.
