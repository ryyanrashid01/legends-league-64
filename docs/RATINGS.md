# How the numbers work

Two tables, measuring two different things. Keeping them different is the whole
point: if both answered "what level did this player play at", one of them would
be redundant.

## Legends League — points above your own bar

Every member's score opens at **2700** and moves by `k × (score − expected)` per
game. The expectation comes from the member's **real FIDE rating** against the
opponent's **real FIDE rating** — never from their league score.

That choice is what the table means. Holding each player to their own real
rating gives every member the same bar: zero. Carlsen at 2830 facing a 2700 must
score 0.67 to stand still; a player at exactly 2700 must score 0.50. So the table
answers *who most exceeded what they were supposed to do*, which is the only
reading under which resetting everyone to 2700 means anything.

Feeding the league score back into the expectation instead would produce a true
self-contained Elo — self-damping, converging on the level a player actually
played at. That is a good measurement, but it is **the same one the performance
table already makes**, and it would leave early-season position ranking players
by how underrated their starting point was.

Consequences worth knowing:

- **It does not damp.** A lead does not decay on its own, so the season is a race
  rather than a convergence.
- **K is cosmetic.** It scales every total by the same constant, so it cannot
  reorder the table. FIDE's values are used for fidelity; the ordering would be
  identical at any K. (`ratings.test.ts` asserts this.)
- **No minimum-games gate is needed.** The total is a counting stat, so a short
  sample yields a small total — five flawless games cannot reach the top. It is
  *rate* statistics that need thresholds, which is why the performance table has
  one and this does not.

It is **Legends Points**, not a Legends Rating. 2700 is a scoreboard origin, not
a strength estimate. Calling it a rating invites a comparison with FIDE that it
would lose.

### Membership

Rolling admission. A player joins the day they first cross 2700 and the date is
kept; games before it do not score. Once in, a member stays in for the rest of
the season even after dropping below 2700 — marked `dormant`, keeping every
point earned, rendered de-emphasised so they do not compete for attention with
the players still above the line.

A player joining in September cannot win a counting table, so the table shows
`Since` and `GP` as first-class columns and carries points-per-game alongside
the total. Neither number pretends to be the whole story.

### Where the ratings come from

A PGN's `WhiteElo`/`BlackElo` tags are the players' ratings **at the time the
game was played**, which is exactly what the expectation needs. The monthly FIDE
list is the fallback, because only the current month can be downloaded —
historical months would have to be archived going forward.

## Performance table — what level they played at

The textbook formula (average opponent rating plus a bonus read off the score
percentage) is unusable for a live site: it is undefined on a clean sweep — 3/3
implies an infinite rating — and wildly unstable near the edges, which is exactly
where short samples live.

Instead the rating is **fitted by maximum likelihood**: find the R at which the
sum of expected scores against this exact set of opponents equals the score
actually made. Each game contributes its own expectation rather than being
flattened into an average.

Added to that is a small number of **imaginary drawn games against the player's
own rating** — a prior. It makes a sweep finite and pulls short samples toward
the player's established level in proportion to how little evidence there is.
This is shrinkage: the same idea behind IMDb's weighted average and actuarial
credibility theory.

The fit also yields a **standard error**, and that solves the problem the league
cannot. Ten dazzling games produce a wide interval, sixty solid ones a narrow
one. Ranking on `ratingLower` — the bottom of the interval — sorts a small
sample below a large one of the same estimate automatically, with no arbitrary
threshold doing the work.

A **minimum-games gate** sits on top of that anyway, because readers need a clean
"who is ranked" answer. It is a display rule: unqualified players are still
computed and still shown, de-emphasised, in the same visual register as a
dormant member. Two kinds of "present but not competing", one treatment.

### A property worth knowing

Because `E(R, R−d) + E(R, R+d) = 1` exactly, beating someone *d* above you and
losing to someone *d* below you is worth precisely the same as splitting with two
equals. Spread of opposition alone is not evidence; asymmetry is.

## Formats

FIDE keeps three rating pools and we never mix them. Each season is a
`(year, format)` pair with its own threshold, K and minimum-games gate.

On the December 2026 lists, 2700+ gives **34 classical**, **27 blitz** and
**18 rapid** players — all three a workable league size, which settles the
question of whether blitz needed a higher threshold. It does not.
