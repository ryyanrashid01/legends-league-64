#!/usr/bin/env bash
# Everything that has to happen after new games or rating lists arrive.
#
#   bun run refresh              # current year
#   bun run refresh --year 2026
#
# These steps have an order and a dependency between them, and running an
# ingest without them leaves games sitting in the database unlinked and
# invisible — which is exactly how an entire elite event went missing from a
# player's ledger while its games were already stored. One command, so the
# order cannot be got wrong and no step can be forgotten.
set -euo pipefail
cd "$(dirname "$0")/../.."
ARGS=("$@")

echo "1/5 linking games to players"
bun run scripts/db/resolve-players.ts | tail -1

echo "2/5 marking Armageddon games by their clocks"
bun run scripts/db/mark-armageddon.ts | tail -2

echo "3/5 league membership and standings (FIDE rating lists)"
bun run scripts/db/compute-league.ts "${ARGS[@]}"

echo "4/5 per-game ledger (broadcast games)"
bun run scripts/db/compute-ledger.ts "${ARGS[@]}"

# The standings pick up their provisional tail from the ledger, so they are
# rebuilt once the ledger exists.
echo "5/5 standings again, for the provisional tail, then performance"
bun run scripts/db/compute-league.ts "${ARGS[@]}"
bun run scripts/db/compute-performance.ts "${ARGS[@]}"
