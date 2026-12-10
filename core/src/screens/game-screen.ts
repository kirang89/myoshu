// One game as a screen. It owns the rules of interaction: a tap previews a stone only on my turn
// and only where it's legal, Submit sends the previewed stone, a tap while scoring marks a whole
// group, and the board shows the server's record plus at most one previewed stone, or an earlier
// position when the person steps back through the game. The players' chat comes with it: each
// message about the move the board showed when it was sent, and counted as new until the chat is
// opened. The record and chat are saved as they come, so the game shows at once next time, and
// offline; until OGS sends it again, it can only be looked through. A finished game opens in
// review (review-session.ts): its moves are a tree to try moves in and annotate, kept on the phone.
import type { Account } from '../account.ts';
import { withMessage } from '../game/chat.ts';
import type { ChatMessage } from '../game/chat.ts';
import { clockText } from '../game/clock.ts';
import type { GameClock } from '../game/clock.ts';
import { colorOfPlayer, moveNumber, opponentOf, recordUpTo, samePoint } from '../game/game-record.ts';
import type { Color, GameRecord, Player, Point } from '../game/game-record.ts';
import { groupAt, isSupportedSize, legalityOf, positionOf, scoreOf } from '../game/rules.ts';
import type { GameChannel, GameUpdate, OgsConnection } from '../ogs/connection.ts';
import { offlineNote } from './offline.ts';
import { dateText, isCancelled, resultLine } from './results.ts';
import { openReview } from './review-session.ts';
import type { ReviewSession } from './review-session.ts';
import type { ActionButton, BoardView, ChatLine, ChatMove, GameChat, GameIntent, GameResultLine, GameView, PlayerLine, Screen } from './views.ts';

export interface GameScreen extends Screen<GameView, GameIntent> {
  /** A finished game's review as an SGF file: the game, its chat, and every variation, note, rating and mark. Null before the game has finished. */
  reviewSgf(): string | null;
}

export interface GameScreenOptions {
  /** Server time in ms. Defaults to the connection's measure of it. */
  readonly now?: () => number;
  /** How often to redraw a running clock, in ms. Defaults to every second; 0 turns it off (for tests). */
  readonly clockTick?: number;
}

const BUTTONS = {
  submit: { action: 'submit', label: 'Submit', confirm: null, primary: true, destructive: false },
  cancel: { action: 'cancel', label: 'Cancel', confirm: null, primary: false, destructive: false },
  pass: {
    action: 'pass',
    label: 'Pass',
    confirm: { title: 'Pass?', text: 'If your opponent passes too, the game moves on to scoring.', confirmLabel: 'Pass' },
    primary: false,
    destructive: false,
  },
  resign: {
    action: 'resign',
    label: 'Resign',
    confirm: { title: 'Resign this game?', text: 'Your opponent wins. This can’t be undone.', confirmLabel: 'Resign' },
    primary: false,
    destructive: true,
  },
  acceptScore: { action: 'accept-score', label: 'Accept score', confirm: null, primary: true, destructive: false },
  resumePlay: { action: 'resume-play', label: 'Resume play', confirm: null, primary: false, destructive: false },
} as const satisfies Record<string, ActionButton>;

export function openGameScreen(account: Account, gameId: number, options: GameScreenOptions = {}): GameScreen {
  const listeners = new Set<(view: GameView) => void>();
  let connection: OgsConnection | null = null;
  let channel: GameChannel | null = null;
  let me: Player | null = null;
  let record: GameRecord | null = null;
  let clock: GameClock | null = null;
  let preview: Point | null = null;
  /** The move the board shows when stepping back through the game; null follows the latest. */
  let shownMove: number | null = null;
  /** The record up to shownMove, kept so the clock's ticks don't replay it. */
  let shown: { record: GameRecord; move: number; upTo: GameRecord } | null = null;
  /** The record shown was saved earlier, not sent by OGS in this run. */
  let fromSaved = false;
  let savedAt: number | null = null;
  let connecting = false;
  /** Something to say that overrides the usual line: a refusal, "Sending…". Cleared by the next record. */
  let notice = 'Connecting…';
  let closed = false;
  /** The players' chat, in time order. */
  let chat: ReadonlyArray<ChatMessage> = [];
  /** When the newest message read was said; my opponent's messages after it are new. */
  let chatRead = 0;
  let chatOpen = false;
  /** The review, once the game has finished. */
  let review: ReviewSession | null = null;

  /** Opens the review once the game has finished; keeps it when OGS sends the same game again. */
  function reviewIfFinished(current: GameRecord | null): void {
    if (current?.phase !== 'finished') {
      review = null;
    } else if (!review?.receive(current)) {
      review = openReview(current, account.reviews());
    }
  }

  const kept = account.saved()?.readGame(gameId);
  if (kept && !problemWith(kept.value.record)) {
    record = kept.value.record;
    reviewIfFinished(record);
    clock = kept.value.clock;
    chat = kept.value.chat ?? [];
    chatRead = kept.value.chatRead ?? 0;
    fromSaved = true;
    savedAt = kept.savedAt;
    notice = '';
  }

  const now = (): number => options.now?.() ?? connection?.serverNow() ?? Date.now();

  function emit(): void {
    const view = viewOf();
    for (const listener of listeners) {
      listener(view);
    }
  }

  function myColor(): Color | null {
    return record && me ? colorOfPlayer(record, me.id) : null;
  }

  function isMyTurn(): boolean {
    return record?.phase === 'playing' && record.nextColor === myColor();
  }

  function isShowingEarlierMove(): boolean {
    return shownMove !== null;
  }

  /** The record is OGS's own, just sent, and moves can go to it: else the game can only be looked through. */
  function isLive(): boolean {
    return channel !== null && !fromSaved && account.online();
  }

  /** Keeps the game as last seen, for next time and offline. */
  function save(): void {
    if (record && !fromSaved) {
      account.saved()?.writeGame({ record, clock, chat, chatRead });
      savedAt = Date.now();
    }
  }

  /** The record as the board shows it: the whole game, or the game up to the shown move. */
  function shownRecord(current: GameRecord): GameRecord {
    if (shownMove === null) {
      return current;
    }
    if (shown?.record !== current || shown.move !== shownMove) {
      shown = { record: current, move: shownMove, upTo: recordUpTo(current, shownMove) };
    }
    return shown.upTo;
  }

  function receive(update: GameUpdate): void {
    switch (update.kind) {
      case 'record':
        preview = null;
        notice = problemWith(update.record);
        record = notice ? null : update.record;
        reviewIfFinished(record);
        fromSaved = false;
        save();
        break;
      case 'unsupported':
        record = null;
        review = null;
        notice = update.reason;
        break;
      case 'clock':
        clock = update.clock;
        save();
        break;
      case 'refused':
        preview = null;
        notice = `OGS: ${update.reason}`;
        break;
      case 'chat':
        chat = withMessage(chat, update.message);
        if (chatOpen) {
          markChatRead();
        }
        save();
        break;
      case 'chat-removed':
        chat = chat.filter(m => !update.ids.includes(m.id));
        save();
        break;
      case 'chat-reset':
        // The log follows, a message at a time.
        chat = [];
        break;
    }
    emit();
  }

  function markChatRead(): void {
    chatRead = Math.max(chatRead, ...chat.map(m => m.time));
  }

  /** Messages can go to OGS: it's my game, and OGS has sent it in this run. */
  function canChat(): boolean {
    return isLive() && myColor() !== null;
  }

  function dispatch(intent: GameIntent): void {
    if (!record) {
      return;
    }
    if (review?.dispatch(intent)) {
      emit();
      return;
    }
    const mine = myColor();
    if (intent.type === 'show-move') {
      showMove(record, intent.move);
    } else if (intent.type === 'open-chat' || intent.type === 'close-chat') {
      chatOpen = intent.type === 'open-chat';
      markChatRead();
      save();
    } else if (intent.type === 'send-chat') {
      const text = intent.text.trim();
      if (text && canChat()) {
        channel?.chat(text, shownGameMove(record));
      }
    } else if (!isLive() || !channel) {
      if (intent.type === 'tap' && record.phase !== 'finished' && mine) {
        notice = account.online() ? 'You can play once OGS answers.' : 'You can play once you’re back online.';
      }
    } else if (intent.type === 'tap') {
      if (record.phase === 'finished') {
        // A finished game is for looking back through; the board takes no moves.
      } else if (isShowingEarlierMove()) {
        notice = 'This is an earlier move. Go to the latest move to play.';
      } else {
        tap(record, channel, mine, intent.point);
      }
    } else if (record.phase === 'playing' && mine) {
      // The notice is set before sending: the server's answer may arrive at once and replace it.
      if (intent.type === 'submit' && preview && isMyTurn()) {
        notice = 'Sending…';
        channel.play(preview);
      } else if (intent.type === 'cancel') {
        preview = null;
        notice = '';
      } else if (intent.type === 'pass' && isMyTurn()) {
        preview = null;
        notice = 'Sending…';
        channel.pass();
      } else if (intent.type === 'resign') {
        notice = 'Sending…';
        channel.resign();
      }
    } else if (record.phase === 'scoring' && mine) {
      if (intent.type === 'accept-score') {
        notice = 'Waiting for your opponent to accept.';
        channel.acceptScore();
      } else if (intent.type === 'resume-play') {
        channel.resumePlay();
      }
    }
    emit();
  }

  function showMove(current: GameRecord, move: number): void {
    const latest = moveNumber(current);
    const clamped = Math.min(Math.max(0, Math.trunc(move)), latest);
    shownMove = clamped === latest ? null : clamped;
    preview = null;
    notice = '';
  }

  function tap(current: GameRecord, live: GameChannel, mine: Color | null, point: Point): void {
    if (!mine) {
      notice = 'You are watching this game.';
    } else if (current.phase === 'playing') {
      if (!isMyTurn()) {
        notice = 'Not your move.';
        return;
      }
      const legality = legalityOf(current, point);
      if (legality.legal) {
        preview = point;
        notice = '';
      } else {
        notice = legality.reason;
      }
    } else if (current.phase === 'scoring') {
      // A tap marks the whole group: dead if it was alive, alive again if it was marked dead.
      const group = groupAt(current, point);
      if (group.length > 0) {
        const markedDead = group.some(stone => current.deadStones.some(dead => samePoint(dead, stone)));
        live.markStones(group, !markedDead);
      }
    }
  }

  function viewOf(): GameView {
    const mine = myColor();
    const board = boardOf();
    const finished = record?.phase === 'finished';
    return {
      gameId,
      players: { black: playerLine('black', board), white: playerLine('white', board) },
      myColor: mine,
      board,
      record: review ? review.shownRecord() : record ? shownRecord(record) : null,
      navigation: review ? review.navigation() : record ? { shown: shownMove ?? moveNumber(record), latest: moveNumber(record), slider: finished } : null,
      message: notice || defaultMessage(),
      // A finished game is all there: nothing to say about where it came from.
      offline:
        record?.phase === 'finished' ? '' : offlineNote(account, { live: channel !== null && !fromSaved, loading: connecting, savedAt }, Date.now()),
      actions: actionsFor(mine),
      result: resultOf(mine),
      chat: chatOf(mine),
      review: review?.view(chat) ?? null,
    };
  }

  /** The game's move the board shows, or a variation leaves from. */
  function shownGameMove(current: GameRecord): number {
    return review ? review.navigation().shown : (shownMove ?? moveNumber(current));
  }

  function chatOf(mine: Color | null): GameChat | null {
    if (!record || !mine || !me) {
      return null;
    }
    const myId = me.id;
    const opponent = record.players[opponentOf(mine)].name;
    const shownNow = shownGameMove(record);
    // Consecutive messages about the same move go under one heading; the date only when it changes.
    const moves: Array<ChatMove & { messages: Array<ChatLine> }> = [];
    let lastDate = '';
    for (const message of chat) {
      const line = { id: message.id, text: message.text, mine: message.playerId === myId };
      const group = moves.at(-1);
      if (group?.move === message.move) {
        group.messages.push(line);
        continue;
      }
      const date = dateText(message.time, now());
      const where = message.move === 0 ? 'Before the first move' : `Move ${message.move}`;
      moves.push({ move: message.move, label: date === lastDate ? where : `${where} · ${date}`, shown: message.move === shownNow, messages: [line] });
      lastDate = date;
    }
    const placeholder = canChat()
      ? `Message ${opponent}`
      : account.online()
        ? 'You can send messages once OGS answers.'
        : 'You can send messages once you’re back online.';
    return {
      unread: chat.filter(m => m.playerId !== myId && m.time > chatRead).length,
      open: chatOpen,
      title: `Chat with ${opponent}`,
      moves,
      empty: chat.length > 0 ? '' : 'No messages yet.',
      about: shownNow === moveNumber(record) ? '' : shownNow === 0 ? 'About the empty board' : `About move ${shownNow}`,
      canSend: canChat(),
      placeholder,
    };
  }

  function playerLine(color: Color, board: BoardView | null): PlayerLine {
    const playing = record?.phase === 'playing';
    const finished = record?.phase === 'finished';
    const captured = finished && board ? board.captures[color] : 0;
    return {
      name: record?.players[color].name ?? '',
      clock: playing && clock ? clockText(clock, color, now()) : '',
      toMove: playing && record?.nextColor === color,
      captures: captured > 0 ? `${captured} captured` : '',
      winner: finished && record?.result?.winner === color && !isCancelled(record.result),
    };
  }

  function boardOf(): BoardView | null {
    if (!record) {
      return null;
    }
    if (review) {
      return review.board();
    }
    return { ...positionOf(shownRecord(record), preview), preview: preview ? { ...preview, color: record.nextColor } : null, marks: [], next: [] };
  }

  /** How the game ended, from my side; null until it has. */
  function resultOf(mine: Color | null): GameResultLine | null {
    const result = record?.phase === 'finished' ? record.result : null;
    if (!result) {
      return null;
    }
    const { text, outcome } = resultLine(result, mine);
    // A game that ended while open has no end time from the server: it ended now.
    return { text, outcome, date: dateText(result.ended ?? now(), now()) };
  }

  // Only what nothing else on screen says. Whose move it is shows in the player lines (toMove),
  // which move is shown in the navigation, and the result in its banner.
  function defaultMessage(): string {
    if (!record || shownMove !== null) {
      return '';
    }
    switch (record.phase) {
      case 'playing':
        return '';
      case 'scoring':
        return `${countText(record)}Tap groups to mark them dead or alive, then accept the score.`;
      case 'finished':
        return '';
    }
  }

  function actionsFor(mine: Color | null): ReadonlyArray<ActionButton> {
    if (!record || !mine || !isLive()) {
      return [];
    }
    if (record.phase === 'playing') {
      if (!isMyTurn()) {
        return [BUTTONS.resign];
      }
      return preview ? [BUTTONS.submit, BUTTONS.cancel, BUTTONS.resign] : [BUTTONS.pass, BUTTONS.resign];
    }
    return record.phase === 'scoring' ? [BUTTONS.acceptScore, BUTTONS.resumePlay] : [];
  }

  function connect(): void {
    connecting = true;
    account
      .session()
      .then(opened => {
        if (closed) {
          return;
        }
        connection = opened.connection;
        me = opened.me;
        connecting = false;
        if (!record) {
          notice = 'Loading the game…';
        }
        channel = opened.connection.openGame(gameId, receive);
        emit();
      })
      .catch((error: unknown) => {
        connecting = false;
        // With the game saved, the offline line says it's not current; else, say why it's missing.
        notice = record ? '' : error instanceof Error ? error.message : String(error);
        emit();
      });
  }

  // Who I am is known before signing in, so a saved game shows whose it is at once.
  me = account.lastMe();
  connect();

  // The network back: connect if that failed before (an open channel reconnects by itself); going:
  // the game can only be looked through.
  const stopNetwork = account.watchNetwork(online => {
    if (online && !channel && !connecting) {
      connect();
    }
    if (!online) {
      preview = null;
    }
    emit();
  });

  const tick = options.clockTick ?? 1000;
  const ticker = tick > 0 ? setInterval(() => clock?.running && emit(), tick) : undefined;

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(viewOf());
      return () => listeners.delete(listener);
    },
    dispatch,
    reviewSgf: () => review?.sgf(chat, account.server()) ?? null,
    close() {
      closed = true;
      clearInterval(ticker);
      listeners.clear();
      channel?.close();
      stopNetwork();
    },
  };
}

/** Why a record from the server can't be shown, or '' if it can. Checked once, so views never fail. */
function problemWith(record: GameRecord): string {
  if (!isSupportedSize(record.size)) {
    return `This app shows 9×9, 13×13 and 19×19 boards; this game is ${record.size}×${record.size}.`;
  }
  try {
    positionOf(record);
    return '';
  } catch (error) {
    return `This game could not be replayed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** The count so far while scoring, as "Black 41 · White 38.5. " (komi included), or '' if there's none. */
function countText(record: GameRecord): string {
  const score = scoreOf(record);
  return score ? `Black ${score.black} · White ${score.white}. ` : '';
}
