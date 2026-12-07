// Posting an open correspondence challenge: a form whose fields, options and constraints all come
// from here (OGS's own rules for ranked games among them), so a renderer only draws it. The form
// starts from the values last posted.
import type { Account } from '../account.ts';
import { ANY_RANK, AUTOMATIC_HANDICAP, durationWords, RULES_NAMES } from '../game/challenge.ts';
import type { CreatorColor, NewChallenge, Rules, TimeControl } from '../game/challenge.ts';
import { PLAYABLE_SIZES } from './challenge-entries.ts';
import type { ChoiceOption, CreateChallengeIntent, CreateChallengeView, FormField, Screen } from './views.ts';

export type CreateChallengeScreen = Screen<CreateChallengeView, CreateChallengeIntent>;

/** Where the form keeps the values last posted, as text. The host decides where that lives. */
export interface FormMemory {
  load(): string | null;
  save(text: string): void;
}

const HOUR = 3600;
const DAY = 86_400;

type TimePreset = 'day-per-move' | 'three-plus-one' | 'seven-plus-one' | 'custom';
type CustomSystem = 'fischer' | 'byo-yomi' | 'per-move';
type CustomTime = Extract<TimeControl, { system: CustomSystem }>;
type Opponents = 'any' | 'within-3' | 'within-9';

interface FormState {
  readonly size: number;
  readonly time: TimePreset;
  /** The custom time control, kept while a preset is chosen so switching back finds it. */
  readonly custom: CustomTime;
  readonly color: CreatorColor;
  readonly ranked: boolean;
  readonly opponents: Opponents;
  readonly rules: Rules;
  readonly handicap: number;
  readonly komi: number | null;
  readonly pauseOnWeekends: boolean;
  readonly name: string;
}

const PRESETS: Readonly<Record<Exclude<TimePreset, 'custom'>, { label: string; time: TimeControl }>> = {
  'day-per-move': { label: '1 day per move', time: { system: 'per-move', perMove: DAY } },
  // OGS's own default for correspondence games.
  'three-plus-one': { label: '3 days + 1 day', time: { system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY } },
  'seven-plus-one': { label: '1 week + 1 day', time: { system: 'fischer', initialTime: 7 * DAY, increment: DAY, maxTime: 14 * DAY } },
};

/** Each custom system's starting values: OGS's defaults for correspondence. */
const CUSTOM_DEFAULTS: Readonly<Record<CustomSystem, CustomTime>> = {
  fischer: { system: 'fischer', initialTime: 3 * DAY, increment: DAY, maxTime: 7 * DAY },
  'byo-yomi': { system: 'byo-yomi', mainTime: 7 * DAY, periodTime: DAY, periods: 5 },
  'per-move': { system: 'per-move', perMove: 2 * DAY },
};

// Times are steps from OGS's own time picker, inside its limits for correspondence games, so OGS
// accepts every one.
const DAYS = [1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 28].map(days => days * DAY);
const INCREMENTS = [...[4, 6, 8, 12, 16, 20].map(hours => hours * HOUR), ...[1, 1.5, 2, 3, 4, 5, 6, 7].map(days => days * DAY)];
const MAIN_TIMES = [0, ...DAYS];
const PER_MOVE = [...[12, 16, 20].map(hours => hours * HOUR), ...DAYS];
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const HANDICAPS = [AUTOMATIC_HANDICAP, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const KOMIS = [0.5, 5.5, 6.5, 7.5];

const DEFAULTS: FormState = {
  size: 19,
  time: 'three-plus-one',
  custom: CUSTOM_DEFAULTS.fischer,
  color: 'automatic',
  ranked: true,
  opponents: 'within-9',
  rules: 'japanese',
  handicap: AUTOMATIC_HANDICAP,
  komi: null,
  pauseOnWeekends: true,
  name: '',
};

const DEFAULT_NAME = 'Friendly Match';

export function openCreateChallengeScreen(account: Account, memory: FormMemory): CreateChallengeScreen {
  const listeners = new Set<(view: CreateChallengeView) => void>();
  let form = restore(memory.load());
  let posting = false;
  let posted = false;
  let message = '';

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function viewOf(): CreateChallengeView {
    return {
      fields: mainFields(form),
      more: moreFields(form),
      moreSummary: moreSummary(form),
      postLabel: 'Post challenge',
      posting,
      message,
      posted,
    };
  }

  function change(next: FormState): void {
    form = settled(next);
    message = '';
    emit();
  }

  async function post(): Promise<void> {
    if (posting || posted) {
      return;
    }
    posting = true;
    message = '';
    emit();
    try {
      const connection = await account.connection();
      await connection.createChallenge(challengeOf(form, connection.myRank));
      memory.save(JSON.stringify(form));
      posted = true;
    } catch (error) {
      message = `Couldn't post the challenge. ${error instanceof Error ? error.message : String(error)}`;
    }
    posting = false;
    emit();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch(intent) {
      if (posting || posted) {
        return;
      }
      switch (intent.type) {
        case 'choose': {
          // Only a value the form offers, in a field that takes one.
          const field = [...mainFields(form), ...moreFields(form)].find(f => f.id === intent.field);
          if (field?.kind === 'choice' && field.enabled && field.options.some(o => o.value === intent.value)) {
            change(chosen(form, intent.field, intent.value));
          }
          break;
        }
        case 'switch':
          if (intent.field === 'ranked') {
            change({ ...form, ranked: intent.on });
          } else if (intent.field === 'pause-on-weekends') {
            change({ ...form, pauseOnWeekends: intent.on });
          }
          break;
        case 'type':
          if (intent.field === 'name') {
            change({ ...form, name: intent.text.slice(0, 100) });
          }
          break;
        case 'post':
          void post();
          break;
      }
    },
    close() {
      listeners.clear();
    },
  };
}

/**
 * The form with OGS's rules applied: ranked games have automatic komi and a limited rank range
 * (within 9 ranks), automatic handicap means automatic komi, and Fischer's cap is at least its
 * starting time.
 */
function settled(form: FormState): FormState {
  const opponents = form.ranked && form.opponents === 'any' ? 'within-9' : form.opponents;
  const komi = form.ranked || form.handicap === AUTOMATIC_HANDICAP ? null : form.komi;
  const custom =
    form.custom.system === 'fischer' && form.custom.maxTime < form.custom.initialTime ? { ...form.custom, maxTime: form.custom.initialTime } : form.custom;
  return { ...form, opponents, komi, custom };
}

function chosen(form: FormState, field: string, value: string): FormState {
  const number = Number(value);
  const custom = form.custom;
  switch (field) {
    case 'size':
      return { ...form, size: number };
    case 'time':
      return { ...form, time: value as TimePreset };
    case 'time-system':
      return { ...form, custom: custom.system === value ? custom : CUSTOM_DEFAULTS[value as CustomSystem] };
    case 'initial-time':
      return custom.system === 'fischer' ? { ...form, custom: { ...custom, initialTime: number } } : form;
    case 'increment':
      return custom.system === 'fischer' ? { ...form, custom: { ...custom, increment: number } } : form;
    case 'max-time':
      return custom.system === 'fischer' ? { ...form, custom: { ...custom, maxTime: number } } : form;
    case 'main-time':
      return custom.system === 'byo-yomi' ? { ...form, custom: { ...custom, mainTime: number } } : form;
    case 'periods':
      return custom.system === 'byo-yomi' ? { ...form, custom: { ...custom, periods: number } } : form;
    case 'period-time':
      return custom.system === 'byo-yomi' ? { ...form, custom: { ...custom, periodTime: number } } : form;
    case 'per-move':
      return custom.system === 'per-move' ? { ...form, custom: { ...custom, perMove: number } } : form;
    case 'color':
      return { ...form, color: value as CreatorColor };
    case 'opponents':
      return { ...form, opponents: value as Opponents };
    case 'rules':
      return { ...form, rules: value as Rules };
    case 'handicap':
      return { ...form, handicap: number };
    case 'komi':
      return { ...form, komi: value === 'automatic' ? null : number };
    default:
      return form;
  }
}

function choice(
  id: string,
  label: string,
  style: 'segmented' | 'chips' | 'menu',
  options: ReadonlyArray<ChoiceOption>,
  selected: string,
  extra: { note?: string; enabled?: boolean } = {},
): FormField {
  return { kind: 'choice', id, label, note: extra.note ?? '', style, options, selected, enabled: extra.enabled ?? true };
}

const durations = (seconds: ReadonlyArray<number>): Array<ChoiceOption> =>
  seconds.map(s => ({ value: String(s), label: s === 0 ? 'None' : durationWords(s) }));

function mainFields(form: FormState): Array<FormField> {
  const fields: Array<FormField> = [
    choice(
      'size',
      'Board',
      'segmented',
      PLAYABLE_SIZES.map(size => ({ value: String(size), label: `${size}×${size}` })),
      String(form.size),
    ),
    choice(
      'time',
      'Time',
      'chips',
      [...Object.entries(PRESETS).map(([value, preset]) => ({ value, label: preset.label })), { value: 'custom', label: 'Custom' }],
      form.time,
    ),
  ];
  if (form.time === 'custom') {
    fields.push(...customTimeFields(form.custom));
  }
  fields.push(
    choice(
      'color',
      'You play',
      'segmented',
      [
        { value: 'automatic', label: 'Auto' },
        { value: 'black', label: 'Black' },
        { value: 'white', label: 'White' },
      ],
      form.color,
      { note: form.color === 'automatic' ? 'OGS picks colours by rank' : '' },
    ),
    { kind: 'switch', id: 'ranked', label: 'Ranked', note: 'Counts towards your OGS rank', on: form.ranked },
    choice(
      'opponents',
      'Opponents',
      'menu',
      [
        // OGS keeps ranked games within 9 ranks either way.
        ...(form.ranked ? [] : [{ value: 'any', label: 'Any rank' }]),
        { value: 'within-3', label: 'Within 3 ranks' },
        { value: 'within-9', label: 'Within 9 ranks' },
      ],
      form.opponents,
      { note: 'Who can accept' },
    ),
  );
  return fields;
}

function customTimeFields(custom: CustomTime): Array<FormField> {
  const system = choice(
    'time-system',
    'Clock',
    'segmented',
    [
      { value: 'fischer', label: 'Fischer' },
      { value: 'byo-yomi', label: 'Byo-yomi' },
      { value: 'per-move', label: 'Per move' },
    ],
    custom.system,
  );
  switch (custom.system) {
    case 'fischer':
      return [
        system,
        choice('initial-time', 'Starting time', 'menu', durations(DAYS), String(custom.initialTime)),
        choice('increment', 'Added per move', 'menu', durations(INCREMENTS), String(custom.increment)),
        choice('max-time', 'At most', 'menu', durations(DAYS.filter(d => d >= custom.initialTime)), String(custom.maxTime)),
      ];
    case 'byo-yomi':
      return [
        system,
        choice('main-time', 'Main time', 'menu', durations(MAIN_TIMES), String(custom.mainTime)),
        choice(
          'periods',
          'Periods',
          'menu',
          PERIODS.map(n => ({ value: String(n), label: String(n) })),
          String(custom.periods),
        ),
        choice('period-time', 'Each period', 'menu', durations(DAYS), String(custom.periodTime)),
      ];
    case 'per-move':
      return [system, choice('per-move', 'Time per move', 'menu', durations(PER_MOVE), String(custom.perMove))];
  }
}

function moreFields(form: FormState): Array<FormField> {
  const komiNote = form.ranked ? 'Automatic in ranked games' : form.handicap === AUTOMATIC_HANDICAP ? 'Automatic with automatic handicap' : '';
  return [
    choice(
      'rules',
      'Rules',
      'menu',
      Object.entries(RULES_NAMES).map(([value, label]) => ({ value, label })),
      form.rules,
    ),
    choice(
      'handicap',
      'Handicap',
      'menu',
      HANDICAPS.map(h => ({ value: String(h), label: handicapText(h) })),
      String(form.handicap),
    ),
    choice(
      'komi',
      'Komi',
      'menu',
      [{ value: 'automatic', label: 'Automatic' }, ...KOMIS.map(k => ({ value: String(k), label: String(k) }))],
      form.komi === null ? 'automatic' : String(form.komi),
      { note: komiNote, enabled: komiNote === '' },
    ),
    { kind: 'switch', id: 'pause-on-weekends', label: 'Pause on weekends', note: "Clocks don't run on Saturday and Sunday", on: form.pauseOnWeekends },
    { kind: 'text', id: 'name', label: 'Name', text: form.name, placeholder: DEFAULT_NAME },
  ];
}

function handicapText(handicap: number): string {
  return handicap === AUTOMATIC_HANDICAP ? 'Automatic' : handicap === 0 ? 'None' : String(handicap);
}

function moreSummary(form: FormState): string {
  return [
    `Rules: ${RULES_NAMES[form.rules]}`,
    `Handicap: ${handicapText(form.handicap).toLowerCase()}`,
    `Komi: ${form.komi === null ? 'automatic' : form.komi}`,
    ...(form.pauseOnWeekends ? ['Pauses on weekends'] : []),
    `Name: ${form.name.trim() || DEFAULT_NAME}`,
  ].join(' · ');
}

/** What the form posts. */
function challengeOf(form: FormState, myRank: number): NewChallenge {
  const within = form.opponents === 'within-3' ? 3 : form.opponents === 'within-9' ? 9 : null;
  return {
    name: form.name.trim(),
    size: form.size,
    rules: form.rules,
    ranked: form.ranked,
    handicap: form.handicap,
    komi: form.komi,
    creatorColor: form.color,
    minRank: within === null ? ANY_RANK.min : myRank - within,
    maxRank: within === null ? ANY_RANK.max : myRank + within,
    time: form.time === 'custom' ? form.custom : PRESETS[form.time].time,
    pauseOnWeekends: form.pauseOnWeekends,
  };
}

/** The form as last posted, with anything missing or no longer offered back at its default. */
function restore(text: string | null): FormState {
  // oxlint-disable-next-line quality/no-unsafe-dictionary-type -- Saved text, checked field by field below.
  let saved: Partial<Record<keyof FormState, unknown>> = {};
  try {
    const parsed: unknown = text === null ? null : JSON.parse(text);
    if (parsed !== null && typeof parsed === 'object') {
      saved = parsed as typeof saved;
    }
  } catch {
    // A form saved by an older version, or damaged: start from the defaults.
  }
  return settled({
    size: pick(saved.size, PLAYABLE_SIZES, DEFAULTS.size),
    time: pick(saved.time, ['day-per-move', 'three-plus-one', 'seven-plus-one', 'custom'] as const, DEFAULTS.time),
    custom: restoreCustom(saved.custom),
    color: pick(saved.color, ['automatic', 'black', 'white'] as const, DEFAULTS.color),
    ranked: pick(saved.ranked, [true, false], DEFAULTS.ranked),
    opponents: pick(saved.opponents, ['any', 'within-3', 'within-9'] as const, DEFAULTS.opponents),
    rules: pick(saved.rules, Object.keys(RULES_NAMES) as Array<Rules>, DEFAULTS.rules),
    handicap: pick(saved.handicap, HANDICAPS, DEFAULTS.handicap),
    komi: pick(saved.komi, [null, ...KOMIS], DEFAULTS.komi),
    pauseOnWeekends: pick(saved.pauseOnWeekends, [true, false], DEFAULTS.pauseOnWeekends),
    name: typeof saved.name === 'string' ? saved.name.slice(0, 100) : DEFAULTS.name,
  });
}

/** A saved value if the form still offers it, else the fallback. */
function pick<T>(value: unknown, allowed: ReadonlyArray<T>, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function restoreCustom(value: unknown): CustomTime {
  // oxlint-disable-next-line quality/no-unsafe-dictionary-type -- Saved text, checked field by field below.
  const saved = (value !== null && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const offered = (key: string, allowed: ReadonlyArray<number>): number | null => (allowed.includes(saved[key] as number) ? (saved[key] as number) : null);
  if (saved.system === 'fischer') {
    const [initialTime, increment, maxTime] = [offered('initialTime', DAYS), offered('increment', INCREMENTS), offered('maxTime', DAYS)];
    if (initialTime !== null && increment !== null && maxTime !== null) {
      return { system: 'fischer', initialTime, increment, maxTime };
    }
  } else if (saved.system === 'byo-yomi') {
    const [mainTime, periods, periodTime] = [offered('mainTime', MAIN_TIMES), offered('periods', PERIODS), offered('periodTime', DAYS)];
    if (mainTime !== null && periods !== null && periodTime !== null) {
      return { system: 'byo-yomi', mainTime, periods, periodTime };
    }
  } else if (saved.system === 'per-move') {
    const perMove = offered('perMove', PER_MOVE);
    if (perMove !== null) {
      return { system: 'per-move', perMove };
    }
  }
  return CUSTOM_DEFAULTS.fischer;
}
