// Captures a player's real profile answers from OGS, for the core's fake server to serve:
// `just profile-fixtures [username]` (gaman by default). Read-only: GETs that need no token.
// Each answer is saved byte for byte, with its status and content type, under
// core/test/support/fixtures/<username>/, keyed by the URL the core asks (profileUrls).
//
// Usage: node tools/capture-profile-fixtures.ts [username]

import { mkdirSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { profileUrls } from '../core/src/ogs/connection.ts';

const username = process.argv[2] ?? 'gaman';
const lookup = (await (await fetch(`https://online-go.com/api/v1/players?username=${encodeURIComponent(username)}`)).json()) as {
  results: Array<{ id: number; username: string }>;
};
const player = lookup.results.find(p => p.username === username);
if (!player) {
  throw new Error(`No OGS player named ${username}.`);
}
const id = player.id;
const dir = new URL(`../core/test/support/fixtures/${username}/`, import.meta.url);
mkdirSync(dir, { recursive: true });

// Every URL the profile asks, plus /full (what OGS's own profile page reads) and the unrated count, for reference.
const urls = {
  'player.json': profileUrls().player(id),
  'player-full.json': `${profileUrls().player(id)}/full`,
  'rating-history.tsv': profileUrls().ratingHistory(id),
  'finished.json': profileUrls().finishedTally(id),
  'finished-ranked.json': profileUrls().finishedTally(id, true),
  'finished-unranked.json': profileUrls().finishedTally(id, false),
};
const responses: Record<string, { file: string; status: number; contentType: string }> = {};
for (const [file, url] of Object.entries(urls)) {
  const response = await fetch(url);
  const body = new Uint8Array(await response.arrayBuffer());
  writeFileSync(new URL(file, dir), body);
  responses[url] = { file, status: response.status, contentType: response.headers.get('content-type') ?? '' };
  process.stdout.write(`${response.status} ${file} (${body.length} bytes)\n`);
}
writeFileSync(
  new URL('responses.json', dir),
  `${JSON.stringify({ playerId: id, username, capturedAt: new Date().toISOString(), responses }, null, 2)}\n`,
);
