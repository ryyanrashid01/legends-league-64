/**
 * A minimal PGN reader for broadcast exports.
 *
 * Broadcast PGN is machine-generated and regular: a block of `[Tag "value"]`
 * lines, a blank line, then movetext. We need the tags and the result, not the
 * moves, so this reads tag pairs and keeps the movetext as an opaque string.
 */

export interface PgnGame {
  tags: Record<string, string>;
  movetext: string;
}

const TAG_LINE = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/;

/** Split a multi-game PGN into games. */
export function parsePgn(pgn: string): PgnGame[] {
  const games: PgnGame[] = [];
  let tags: Record<string, string> = {};
  let movetext: string[] = [];
  let inTags = false;

  const flush = () => {
    if (Object.keys(tags).length === 0 && movetext.length === 0) return;
    games.push({ tags, movetext: movetext.join("\n").trim() });
    tags = {};
    movetext = [];
  };

  for (const rawLine of pgn.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(TAG_LINE);

    if (match) {
      // A tag line after movetext means the next game has begun.
      if (!inTags && movetext.length > 0) flush();
      inTags = true;
      tags[match[1]] = match[2].replace(/\\(["\\])/g, "$1");
      continue;
    }

    if (line === "") {
      inTags = false;
      continue;
    }

    inTags = false;
    movetext.push(line);
  }

  flush();
  return games;
}

/** PGN dates are "2026.12.12", with "??" for unknown parts. */
export function pgnDateToIso(value: string | undefined): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})\.(\d{2}|\?\?)\.(\d{2}|\?\?)$/);
  if (!match) return null;
  const [, year, month, day] = match;
  if (month === "??" || day === "??") return null;
  return `${year}-${month}-${day}`;
}
