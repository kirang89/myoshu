// Properties of the challenge form: whatever is tapped, in any order, it shows only choices it
// offers and keeps OGS's rules, and what it posts is what it shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openCreateChallengeScreen } from '../src/screens/create-challenge-screen.ts';
import type { CreateChallengeIntent, CreateChallengeView } from '../src/screens/views.ts';
import { fakeServer, MY_RANK, recordOf, settle } from '../test/support/fake-ogs.ts';
import { fc } from './support.ts';

/** A tap on the form: an option of a field it shows (picked by position), or a switch. */
const tap = fc.oneof(
  fc.record({ kind: fc.constant('choose' as const), field: fc.nat(), option: fc.nat() }, { noNullPrototype: true }),
  fc.record({ kind: fc.constant('switch' as const), field: fc.constantFrom('ranked', 'pause-on-weekends'), on: fc.boolean() }, { noNullPrototype: true }),
);

type Tap = typeof tap extends fc.Arbitrary<infer T> ? T : never;

/** The tap as an intent on this view: the nth choice field's nth option, wrapping around. */
function intentFor(view: CreateChallengeView, t: Tap): CreateChallengeIntent | null {
  if (t.kind === 'switch') {
    return { type: 'switch', field: t.field, on: t.on };
  }
  const choices = [...view.fields, ...view.more].flatMap(f => (f.kind === 'choice' ? [f] : []));
  const field = choices[t.field % choices.length];
  const option = field?.options[t.option % field.options.length];
  return field && option ? { type: 'choose', field: field.id, value: option.value } : null;
}

const DAY = 86_400;

test('every view selects only what it offers, keeps the ranked rules, and posts what it shows', async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(tap, { maxLength: 40 }), async taps => {
      const server = fakeServer(recordOf([]));
      const screen = openCreateChallengeScreen(server.account, { load: () => null, save: () => {} });
      let view: CreateChallengeView | null = null;
      screen.subscribe(v => {
        view = v;
      });
      const current = (): CreateChallengeView => view ?? assert.fail('no view');
      for (const t of taps) {
        const intent = intentFor(current(), t);
        if (intent) {
          screen.dispatch(intent);
        }
      }
      const shown = current();
      // A renderer across a bridge gets the view as JSON, so it must survive the trip unchanged.
      // oxlint-disable-next-line unicorn/prefer-structured-clone -- The point is the JSON round trip, which structuredClone doesn't make.
      assert.deepEqual(JSON.parse(JSON.stringify(shown)), shown);
      const fields = [...shown.fields, ...shown.more];
      for (const field of fields) {
        if (field.kind === 'choice') {
          assert.ok(
            field.options.some(o => o.value === field.selected),
            `${field.id} selects ${field.selected}, which it offers`,
          );
        }
      }

      screen.dispatch({ type: 'post' });
      await settle();
      const posted = server.created[0] ?? assert.fail('nothing posted');
      const ranked = fields.find(f => f.id === 'ranked');
      assert.equal(posted.ranked, ranked?.kind === 'switch' && ranked.on);
      if (posted.ranked) {
        assert.equal(posted.komi, null, 'ranked games have automatic komi');
        assert.ok(posted.maxRank - MY_RANK <= 9 && MY_RANK - posted.minRank <= 9, 'ranked games stay within 9 ranks');
      }
      if (posted.handicap < 0) {
        assert.equal(posted.komi, null, 'automatic handicap means automatic komi');
      }
      if (posted.time.system === 'fischer') {
        assert.ok(posted.time.maxTime >= posted.time.initialTime, "Fischer's cap is at least its starting time");
      }
      const size = fields.find(f => f.id === 'size');
      assert.equal(String(posted.size), size?.kind === 'choice' ? size.selected : '');
      const seconds = Object.values(posted.time).filter((v): v is number => typeof v === 'number' && v > 100);
      assert.ok(
        seconds.every(s => s >= 4 * 3600 && s <= 28 * DAY),
        "times stay inside OGS's correspondence limits",
      );
      screen.close();
    }),
  );
});
