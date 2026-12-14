<div align="center">

# Legends League 64

**Every 2700+ player resets to 2700 points on 1 January. Who had the best year?**

**[→ See it live](https://legends-league-64.vercel.app)**

[![Live](https://img.shields.io/badge/demo-live-22c55e?logo=vercel&logoColor=white)](https://legends-league-64.vercel.app)
[![CI](https://github.com/ryyanrashid01/legends-league-64/actions/workflows/ci.yml/badge.svg)](https://github.com/ryyanrashid01/legends-league-64/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-22c55e.svg)](CONTRIBUTING.md)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Postgres](https://img.shields.io/badge/Postgres-18-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Bun](https://img.shields.io/badge/Bun-1.4-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Data: Lichess](https://img.shields.io/badge/data-Lichess%20Broadcasts-22c55e)](https://lichess.org/broadcast)
[![Built with Claude](https://img.shields.io/badge/built%20with-Claude-D97757?logo=anthropic&logoColor=white)](https://claude.com/claude-code)

<img src="docs/img/league-table.png" alt="The Legends League table" width="100%">

</div>

---

> **The live site is a staging deploy showing the 2026 season only.** Earlier
> years were ingested before format was decided structurally, so they carry
> guesses this pipeline no longer makes; they stay out until they are
> reprocessed. Coverage of 2026 is still filling in — see
> [Contributing](#contributing).

## The idea

Live rating sites already tell you **who is strongest**. That number barely
moves, and it is cumulative over a career — a 2800 who has a quiet year is
still a 2800.

Nothing tells you **who had the best year**.

So: on 1 January, every player at 2700 or above is reset to **2700 points**.
From there they earn points by beating what they were supposed to do —
measured against their *own* real rating, so a 2830 facing a 2700 must score
0.67 just to stand still, while a player at exactly 2700 must score 0.50.

Everyone starts at zero net. The table answers *who most exceeded expectations*
rather than *who is strongest*, and at the end of the year somebody has won it.

> This was the hard part of the design, and the reasoning is in
> **[docs/RATINGS.md](docs/RATINGS.md)**. The short version: feeding the league
> score back into its own expectation would produce a self-correcting Elo that
> converges on a player's true strength — which is a fine measurement, but it is
> the one the performance table already makes, and it would make the 2700 reset
> cosmetic.

## Two tables, two questions

|  | **Legends League** | **Performance** |
| --- | --- | --- |
| Asks | Who exceeded expectations most? | What level did they actually play at? |
| Type | Counting stat | Rate stat |
| Measured against | Their own real rating | Every opponent individually |
| Minimum games | None to appear; a qualification to win | Yes, to be ranked |

<img src="docs/img/performance.png" alt="The performance table" width="100%">

The performance table does not use the textbook formula — average opponent
rating plus a bonus from the score percentage — because it is undefined on a
clean sweep and unstable exactly where short samples live. Instead the rating
is **fitted by maximum likelihood**, with a shrinkage prior of a few imaginary
draws against the player's own rating, and the table **ranks on the lower bound
of the credible interval**.

That one choice does the work a threshold usually does: ten dazzling games
produce a wide interval and sort *below* sixty solid ones, automatically.

## What makes this different

A live rating is a career number: cumulative, slow-moving, and a perfectly good
answer to a question this project is not asking. What is missing is the season
— so this one is:

- **Season-shaped.** A league table with a form guide, a title race and a
  champion, not a static ladder.
- **Auditable.** Every figure traces to a single game. Open any player and the
  ledger shows the expectation each game was scored against; the league total is
  the sum of that column and nothing else.
- **Honest about gaps.** A game whose format cannot be determined *structurally*
  does not score at all. We would rather show a visible hole than a confident
  wrong number.

<img src="docs/img/player.png" alt="A player profile with the season ledger" width="100%">

## Where the data comes from

No scraping. Three sources, each doing one job — full detail in
**[docs/DATA.md](docs/DATA.md)**.

| Source | Role |
| --- | --- |
| [FIDE monthly rating lists](https://ratings.fide.com/download_lists.phtml) | **The league table.** Twelve files a year, per format |
| [Lichess Broadcast API](https://lichess.org/api) | The live tail, the ledger, the form guide |
| [Lichess tournament dataset](https://huggingface.co/datasets/Lichess/tournament-chess-games) | ~931k historical games (CC-BY-SA-4.0) |

### Why the league is not computed from games

A player's FIDE rating change across a period is, by definition,
`K × Σ(score − expected)` against their real rating — which is exactly what
this league scores. So twelve monthly lists describe a season completely,
while crawling the games that produced it never can: elite players play rated
events nobody broadcasts.

That matters more than it sounds. **A counting stat built from partial coverage
is not a smaller version of the truth, it is a different number.** Measured
against FIDE, a games-derived table had one player at −18 where FIDE had him
level, and another at +14 where FIDE had him −3. Wrong signs, not short totals.
A performance rating with half the games widens its interval and tells you;
a points total with half the games just lies.

So the settled season comes from the rating lists, and the games played **since
the last published list** are scored from broadcasts and added on top — the
live tail, marked with a dot in the table. Only that tail depends on game
coverage, it spans days rather than a year, and it covers current broadcasts
where coverage is strongest.

Games still carry everything the lists cannot: the per-game ledger, the form
guide, the opponents, and the sample the performance ratings are fitted on.
Those are rate statistics, and they degrade gracefully.

Lichess is a nonprofit run on donations and volunteer relay operators, and says
plainly that they would rather add an endpoint than have anyone scrape. The
client here sends one request at a time and backs off a full minute on a 429.
**If this project is useful to you, [support them](https://lichess.org/patron).**

## Things the real data does that no documentation mentions

These each cost a debugging session. They are written down so they cost nobody
else one — and they are the best illustration of why this is harder than it
looks.

<details>
<summary><b>"90+30" means ninety minutes, and "60+1" means sixty seconds</b></summary>

Broadcast `TimeControl` is free text typed by whoever set the relay up. One
month of real data contains `90+30` (minutes), `1800+3` (seconds),
`40/5400+30:900+30` (PGN multi-period), `90'+30''`, `45m+10s`, and prose in
several languages.

Reading `90+30` as ninety *seconds* filed the most common classical control in
the corpus as blitz — 218 classical games in a month instead of 10,643. But
reading every small number as minutes is also wrong: Lichess relays online
speed events, where `60+1` is one-minute bullet. That put a Speed Chess
Championship match in the 2023 **classical** league at 19 wins, 4 draws and 18
losses — a profile no elite classical season has ever had.

The tell is the increment. A one-second increment on a game of half an hour or
more is not a control anyone plays.
</details>

<details>
<summary><b>Armageddon games are caught by their clocks, not their names</b></summary>

Norway Chess plays an Armageddon after every drawn classical game. Both land in
the broadcast, so the drawn classical game *and* a decisive Armageddon both
scored — which is how Nakamura came to "beat" Carlsen in a game that was drawn.

The round is helpfully named `Round 2 | Armageddon`, but reading meaning out of
a label is exactly what we are trying to avoid. And the game's own
`TimeControl` tag is worse than useless: the organiser copied the classical
`40/7200:0+10` onto nine of the ten Armageddon rounds, so a ten-minute game
claims a two-hour control.

The clocks cannot lie that way. In standard chess both players start with the
same time; an Armageddon gives White more and Black draw odds — **10:00 against
7:00**. The clocks are a recording of what happened rather than a description of
what was intended.
</details>

<details>
<summary><b>Two of the three broadcast list endpoints cannot reach a past season</b></summary>

`/api/broadcast?page=N` **ignores its page parameter** — pages 1, 40, 100 and
200 return identical bytes. `/api/broadcast/top` caps at five pages of recent,
mostly amateur events.

`/api/broadcast/search?q=` reaches everything. And the right thing to search for
is **player names, not event names**: no query for an event name found the 2026
World Championship, while searching `sindarov` returned it first. The player
list comes from the FIDE rating lists, so there is nothing to guess.
</details>

<details>
<summary><b>Join on FIDE id, never on name</b></summary>

Names arrive as `"Giri, Anish"` with inconsistent transliteration, and the FIDE
id itself arrives in two shapes — a bare `169013` from broadcast PGN, a profile
URL from the dataset. Unresolved names go to a reconciliation queue rather than
being fuzzy-matched: a wrong join corrupts a player's whole season and is far
harder to notice than a missing one.

Real PGN also contains dates like `0012-10-12`, which silently poison any
season window they land in.
</details>

## Running it

```bash
bun install
cp .env.example .env.local
bun run db:up          # Postgres 18 on 127.0.0.1:55434
bun run db:migrate
```

Then load data, in this order:

```bash
bun run ingest:fide          # FIDE rating lists — real ratings and the 2700 gate
bun run seed:seasons         # season rows for the current year
bun run ingest:backfill      # ~931k historical games from Hugging Face (~15 min)
bun run watchlist:build      # derive which events elite players turn up to
bun run ingest:broadcasts --by-player --since 2026-01-01   # the live season
bun run resolve:players      # link games to players on FIDE id
bun run mark:armageddon      # exclude Armageddons, by their clocks
bun run compute:league       # rebuild the ledger and standings
bun run compute:performance  # fit performance ratings
bun run dev
```

`ingest:backfill` reads Parquet over HTTP range requests, fetching only the
columns it needs — which skips `movetext`, roughly four fifths of every file.

```bash
bun run test      # the rating maths and the ingest parsers
bun run verify    # lint + typecheck + test
```

## Stack

Next 16 · React 19 · Tailwind v4 · shadcn on Base UI · Drizzle + Postgres 18 ·
TanStack Table · Recharts · bun · vitest

## Contributing

**This is the fun part, and there is plenty of it.** The maths is settled; the
data is where the work is. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to
get set up, and the issues labelled `good first issue`.

Some things worth doing, roughly in order of value:

- **Coverage auditing.** FIDE publishes games-played per player per period.
  Diffing that against what we ingested would tell a reader — and us — the
  difference between "they didn't play" and "we're missing their games". This
  is the single highest-value contribution.
- **Per-round format.** Mixed events such as `SuperUnited Rapid & Blitz` carry
  two pools in one broadcast; the round's own `fideTC` can separate them.
- **Dates.** Some broadcasts stamp every game with the tournament start date,
  which breaks form ordering. The round's `startsAt` is the fix.
- **Fischer Random.** Chess960 games are already detected and stored rather than
  discarded, waiting for a league of their own.
- **Month-by-month performance.** Already computed and sitting in the database,
  not yet on any page.
- **Design and accessibility.** Charts, a season race graph, keyboard
  navigation, prefers-reduced-motion.

If you are a chess player rather than a developer: **telling us a number looks
wrong is a real contribution.** Several of the bugs above were found exactly
that way — someone said "Nakamura didn't beat Carlsen in Norway Chess" and they
were right.

## Credits

Games via [Lichess Broadcasts](https://lichess.org/broadcast) (CC-BY-SA-4.0).
Ratings from [FIDE](https://ratings.fide.com). Neither endorses this project.

Much of this was written with [Claude Code](https://claude.com/claude-code),
including the ingest pipeline and the rating engine. Several of the sharper
bugs in it — the Armageddon games scoring as classical, the Speed Chess
Championship filed under classical, the search endpoint read only one page
deep — were caught by a human looking at the table and saying that a number
could not be right. That division of labour is worth knowing about if you are
deciding whether to trust the data: the maths is tested, the coverage is not
finished, and a chess player's eye is still the best detector of a wrong
number here.

Code is [MIT](LICENSE). The data is not ours to relicense — see
[docs/DATA.md](docs/DATA.md).
