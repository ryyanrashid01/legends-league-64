#!/usr/bin/env bash
# Pull every monthly FIDE rating list for a season.
#
#   bash scripts/ingest/fide-season.sh 2026
#
# Twelve files per format describe a season completely. A player's rating
# change across a period is K x sum(score - expected) against their real
# rating, which is exactly what the Legends League scores — so the league is
# computable from these alone, with no game-level data and no coverage gaps.
set -euo pipefail
cd "$(dirname "$0")/../.."
YEAR="${1:-$(date -u +%Y)}"
for m in 01 02 03 04 05 06 07 08 09 10 11 12; do
  for f in classical rapid blitz; do
    bun run scripts/ingest/fide-ratings.ts --period "$YEAR-$m-01" --format "$f" \
      2>&1 | grep -E 'players,|Error' || true
  done
done
