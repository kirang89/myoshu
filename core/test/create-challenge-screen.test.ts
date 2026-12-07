import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FormMemory } from '../src/screens/create-challenge-screen.ts';
import { openCreateChallengeScreen } from '../src/screens/create-challenge-screen.ts';
import type { ChoiceField, CreateChallengeView, FormField } from '../src/screens/views.ts';
import { fakeServer, MY_RANK, recordOf, settle } from './support/fake-ogs.ts';

const DAY = 86_400;

function memory(saved: string | null = null): FormMemory & { saved: string | null } {
  return {
    saved,
    load() {
      return this.saved;
    },
    save(text) {
      this.saved = text;
    },
  };
}

function open(remembered = memory()) {
  const server = fakeServer(recordOf([]));
  const screen = openCreateChallengeScreen(server.account, remembered);
  let view: CreateChallengeView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  return { server, screen, memory: remembered, view: (): CreateChallengeView => view ?? assert.fail('no view yet') };
}

function field(view: CreateChallengeView, id: string): FormField | undefined {
  return [...view.fields, ...view.more].find(f => f.id === id);
}

function choiceField(view: CreateChallengeView, id: string): ChoiceField {
  const found = field(view, id);
  assert.equal(found?.kind, 'choice', `${id} is a choice`);
  return found as ChoiceField;
}

test("the form starts from OGS's defaults: 19×19, ranked, 3 days + 1 day", async () => {
  const { server, screen, view } = open();
  assert.equal(choiceField(view(), 'size').selected, '19');
  assert.equal(choiceField(view(), 'time').selected, 'three-plus-one');
  assert.equal(choiceField(view(), 'opponents').selected, 'within-9');
  assert.equal(view().moreSummary, 'Rules: Japanese · Handicap: automatic · Komi: automatic · Pauses on weekends · Name: Friendly Match');

  screen.dispatch({ type: 'post' });
  assert.equal(view().posting, true);
  await settle();
  assert.equal(view().posted, true);
  assert.deepEqual(server.created, [
    {
      name: '',
      size: 19,
      rules: 'japanese',
      ranked: true,
      handicap: -1,
      komi: null,
      creatorColor: 'automatic',
      minRank: MY_RANK - 9,
      maxRank: MY_RANK + 9,
      time: { system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY },
      pauseOnWeekends: true,
    },
  ]);
  screen.close();
});

test('ranked games lock komi to automatic and drop "Any rank"', () => {
  const { screen, view } = open();
  const opponents = (): Array<string> => choiceField(view(), 'opponents').options.map(o => o.value);
  assert.deepEqual(opponents(), ['within-3', 'within-9']);
  assert.equal(choiceField(view(), 'komi').enabled, false);
  assert.equal(choiceField(view(), 'komi').note, 'Automatic in ranked games');

  screen.dispatch({ type: 'switch', field: 'ranked', on: false });
  assert.deepEqual(opponents(), ['any', 'within-3', 'within-9']);
  screen.dispatch({ type: 'choose', field: 'opponents', value: 'any' });
  assert.equal(choiceField(view(), 'komi').note, 'Automatic with automatic handicap');

  screen.dispatch({ type: 'choose', field: 'handicap', value: '0' });
  assert.equal(choiceField(view(), 'komi').enabled, true);
  screen.dispatch({ type: 'choose', field: 'komi', value: '0.5' });
  assert.equal(choiceField(view(), 'komi').selected, '0.5');

  // Turning ranked back on puts komi back to automatic and limits the ranks again.
  screen.dispatch({ type: 'switch', field: 'ranked', on: true });
  assert.equal(choiceField(view(), 'komi').selected, 'automatic');
  assert.equal(choiceField(view(), 'opponents').selected, 'within-9');
  screen.close();
});

test('a value the form does not offer, or a locked field, changes nothing', () => {
  const { screen, view } = open();
  screen.dispatch({ type: 'choose', field: 'size', value: '7' });
  screen.dispatch({ type: 'choose', field: 'komi', value: '0.5' });
  screen.dispatch({ type: 'choose', field: 'opponents', value: 'any' });
  assert.equal(choiceField(view(), 'size').selected, '19');
  assert.equal(choiceField(view(), 'komi').selected, 'automatic');
  assert.equal(choiceField(view(), 'opponents').selected, 'within-9');
  screen.close();
});

test('custom time shows the chosen clock\'s fields, and Fischer\'s cap stays at least its starting time', async () => {
  const { server, screen, view } = open();
  assert.equal(field(view(), 'time-system'), undefined);
  screen.dispatch({ type: 'choose', field: 'time', value: 'custom' });
  assert.deepEqual(
    view().fields.map(f => f.id),
    ['size', 'time', 'time-system', 'initial-time', 'increment', 'max-time', 'color', 'ranked', 'opponents'],
  );
  screen.dispatch({ type: 'choose', field: 'initial-time', value: String(10 * DAY) });
  assert.equal(choiceField(view(), 'max-time').selected, String(10 * DAY));
  assert.ok(choiceField(view(), 'max-time').options.every(o => Number(o.value) >= 10 * DAY));

  screen.dispatch({ type: 'choose', field: 'time-system', value: 'byo-yomi' });
  assert.deepEqual(
    view().fields.filter(f => ['main-time', 'periods', 'period-time'].includes(f.id)).map(f => f.id),
    ['main-time', 'periods', 'period-time'],
  );
  screen.dispatch({ type: 'choose', field: 'periods', value: '3' });
  screen.dispatch({ type: 'post' });
  await settle();
  assert.deepEqual(server.created[0]?.time, { system: 'byo-yomi', mainTime: 7 * DAY, periodTime: DAY, periods: 3 });
  screen.close();
});

test('within 3 ranks posts my rank ± 3; any rank posts no limit', async () => {
  const { server, screen } = open();
  screen.dispatch({ type: 'choose', field: 'opponents', value: 'within-3' });
  screen.dispatch({ type: 'post' });
  await settle();
  assert.equal(server.created[0]?.minRank, MY_RANK - 3);
  assert.equal(server.created[0]?.maxRank, MY_RANK + 3);
  screen.close();

  const unranked = open();
  unranked.screen.dispatch({ type: 'switch', field: 'ranked', on: false });
  unranked.screen.dispatch({ type: 'choose', field: 'opponents', value: 'any' });
  unranked.screen.dispatch({ type: 'post' });
  await settle();
  assert.equal(unranked.server.created[0]?.minRank, -1000);
  assert.equal(unranked.server.created[0]?.maxRank, 1000);
  unranked.screen.close();
});

test('the next form starts from the values last posted', async () => {
  const first = open();
  first.screen.dispatch({ type: 'choose', field: 'size', value: '9' });
  first.screen.dispatch({ type: 'choose', field: 'time', value: 'day-per-move' });
  first.screen.dispatch({ type: 'type', field: 'name', text: 'Quick one' });
  first.screen.dispatch({ type: 'post' });
  await settle();
  first.screen.close();

  const second = open(first.memory);
  assert.equal(choiceField(second.view(), 'size').selected, '9');
  assert.equal(choiceField(second.view(), 'time').selected, 'day-per-move');
  assert.equal(second.view().moreSummary.endsWith('Name: Quick one'), true);
  second.screen.close();
});

test('a damaged or outdated saved form falls back to the defaults', () => {
  const { screen, view } = open(memory('{"size": 7, "time": "fortnight", "custom": {"system": "fischer", "initialTime": 5}'));
  assert.equal(choiceField(view(), 'size').selected, '19');
  const again = open(memory('{"size": 7, "time": "custom", "custom": {"system": "fischer", "initialTime": 5}}'));
  assert.equal(choiceField(again.view(), 'size').selected, '19');
  assert.equal(choiceField(again.view(), 'initial-time').selected, String(3 * DAY));
  screen.close();
  again.screen.close();
});

test("when OGS refuses the challenge, the message says why and the form stays", async () => {
  const { server, screen, view, memory: remembered } = open();
  server.refuseNext('Komi is out of range');
  screen.dispatch({ type: 'post' });
  await settle();
  assert.equal(view().posted, false);
  assert.equal(view().posting, false);
  assert.equal(view().message, "Couldn't post the challenge. Komi is out of range");
  assert.equal(remembered.saved, null, 'nothing is remembered from a refused post');
  screen.close();
});
