// Runs the fake OGS (core/test/support/fake-ogs-server/) on this computer, for the app to use
// instead of online-go.com: `just fake-ogs`, then `just device fake` to point the emulator at it.
// It logs every request; a line ending in UNMIRRORED is a call the fake doesn't answer yet.
// It takes as long to answer as OGS does (latency.ts); --latency=2 is twice as slow, 0 instant.
//
// Usage: node tools/fake-ogs.ts [port] [--latency=<scale>]
import { prodLatency } from '../core/test/support/fake-ogs-server/latency.ts';
import { startFakeOgs } from '../core/test/support/fake-ogs-server/server.ts';

const args = process.argv.slice(2);
const port = Number(args.find(a => !a.startsWith('--')) ?? 8090);
const scale = Number(args.find(a => a.startsWith('--latency='))?.slice('--latency='.length) ?? 1);
if (!Number.isFinite(scale) || scale < 0) {
  throw new Error(`--latency wants a number, 0 or more, not ${scale}`);
}
const ogs = await startFakeOgs({ port, latency: prodLatency(scale) });
const { me, games, challenges, history } = ogs.world;
const playing = [...games.values()].filter(g => g.phase !== 'finished').length;
console.log(`Fake OGS at ${ogs.url}, signed in as ${me.username} (${me.id}):`);
console.log(`  ${playing} games in play, ${games.size - playing} finished (${history.length} rated), ${challenges.size} open challenges.`);
console.log(`  Latency ${scale === 0 ? 'off' : scale === 1 ? "like OGS's" : `${scale}× OGS's`}. Ctrl-C to stop; moves and games last until then.`);
process.on('SIGINT', () => {
  void ogs.close().then(() => process.exit(0));
});
