# Where the games come from

No scraping. Three sources, each doing a different job.

| Source | Covers | Licence |
| --- | --- | --- |
| [`Lichess/tournament-chess-games`](https://huggingface.co/datasets/Lichess/tournament-chess-games) on Hugging Face | History: 931,021 games, 2020-01 to 2025-11 | **CC-BY-SA-4.0** |
| [Lichess Broadcast API](https://lichess.org/api) | Everything since, and from now on | Public endpoints, no key |
| [FIDE monthly rating lists](https://ratings.fide.com/download_lists.phtml) | Real ratings, the 2700 gate, games-played counts | Published free by FIDE |

## Licence — read this before shipping

The Hugging Face dataset is **CC-BY-SA-4.0**, not CC0. Lichess's *online* game
datasets are CC0; this over-the-board one is not. So:

- Credit Lichess visibly. A "games via Lichess Broadcasts" line in the footer.
- Do not redistribute the corpus under other terms. Share-alike attaches to
  anything that counts as an adaptation of the database.

Lichess runs on donations and volunteer relay operators, and states outright
that they would rather add an endpoint than have anyone scrape. A Patreon
subscription and a visible credit is the whole social contract.

## The broadcast API, in three levels

```
Broadcast tournament     "Tata Steel Masters 2026"      id: a8Kx2pQr
  └─ Round               "Round 7"                      id: 9mLpZ3nW
       └─ Games          13 games, as a PGN file
```

```bash
curl 'https://lichess.org/api/broadcast?page=1'          # NDJSON, one tour per line
curl 'https://lichess.org/api/broadcast/a8Kx2pQr'        # its rounds
curl 'https://lichess.org/api/broadcast/round/9mLpZ3nW.pgn'
```

A finished round never changes, so each is fetched **exactly once, ever** and
recorded in `broadcast_rounds`. Steady state is a handful of requests a night.

**Rate limits.** One request at a time, no concurrency. A one-second gap drew a
`429` after roughly forty requests, so `LichessClient` uses 2.5s and backs off a
full minute on 429. The jobs are nightly; nobody is waiting on them.

**A token is optional and free** — the broadcast read endpoints are public.
Generate one at `lichess.org/account/oauth/token` and set `LICHESS_TOKEN`. Worth
doing so the traffic is identifiable rather than anonymous.

## Things the real data taught us

These cost debugging time. They are written down so they do not cost it twice.

**1. `TimeControl` is free text, not the PGN standard.** A single month contains
`90+30` (minutes), `1800+3` (seconds), `40/5400+30:900+30` (PGN multi-period),
`90'+30''`, `45m+10s`, and prose in several languages. Reading `90+30` as
*ninety seconds* filed the most common classical control in the data as blitz —
218 classical games in a month instead of 10,643. The disambiguation that works:
an increment is always seconds, and a base under 200 is minutes, because no
over-the-board event gives players under three and a half minutes while plenty
give them ninety.

**2. Prefer `tour.info.fideTC`.** The broadcast API carries Lichess's own
classification — `"standard"`, `"rapid"`, `"blitz"` — which beats parsing the
organiser's free text. Only available on the live API, not in the backfill.

**3. A game is never dropped for an unreadable time control.** It is stored with
`format = null` and its raw `time_control`, to be classified later by an
event-level rule. 65% of backfilled games are unclassified this way, nearly all
because `TimeControl` was absent entirely. **This is the largest open task** —
see below.

**4. FIDE ids arrive in two shapes.** The dataset gives
`https://ratings.fide.com/profile/1503014`; broadcast PGN gives a bare `169013`.
`extractFideId` takes either.

**5. Join on FIDE id, never on name.** Names arrive as `"Giri, Anish"` with
inconsistent transliteration. Unresolved names go to `unmatched_players` for
review rather than being fuzzy-matched: a wrong join corrupts a player's whole
season and is far harder to notice than a missing one.

**6. Real PGN contains dates like `0012-10-12`.** 96 of them in the backfill. A
date centuries out silently poisons every season window it lands in, so
`isPlausibleGameDate` rejects anything outside 1990..next year.

**7. FIDE's download filenames changed.** It is
`standard_rating_list_xml.zip`, not `standard_rating_list_xml.xml.zip`. The old
form 404s.

**8. A forfeit is a result with no moves.** When a player does not appear, the
game is recorded with a result and a movetext of nothing but the result token.
FIDE does not rate it, and scoring it as an ordinary loss costs a player real
points for an absence — Carlsen lost 8.42 points to a game he never sat down
for. The test is the absence of moves, not the `Termination` tag, because
losing on time is also a "forfeit" by that tag and *is* rated. Such games are
kept and scored at zero rather than dropped, so a reader looking for a game
they know happened can find it with an explanation attached.

## Coverage, and being honest about it

FIDE's lists carry its own count of games played per player per period. Diffing
that against what we ingested gives a real per-player coverage figure, which
belongs on the player page. It is both an honesty feature and the best debugging
tool available.

Broadcast coverage is excellent for elite classical and thin for opens and
rapid/blitz side events — which is why classical-first is where the data is, not
just scope discipline.

## Open task: the classification backstop

9,417 elite games are unclassified, 9,290 of them with no `TimeControl` at all.
Event names are highly informative (`FIDE World Blitz Championship`,
`Norway Chess`, `Tata Steel Masters 2024`, `Schachbundesliga`), so a rule table
of patterns to formats would recover most of them.

The harder cases are mixed events — `SuperUnited Rapid & Blitz Croatia` contains
both. Those carry a Lichess broadcast round id inside the stored `GameURL`, so
the right fix is to look the round up through the API and take its `fideTC`
rather than guess from the name.
