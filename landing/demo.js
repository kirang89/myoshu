import { profileCards, ratingChart } from './profile.js';
import { createBoard } from '@kiranpg/goban';
import { gameSgf, gobanGameOf, recordUpTo, withPlayed } from '../core/src/index.ts';
const { games, profile } = import.meta.env.DEMO;
const $ = s => document.querySelector(s);
const paths = {
  games: 'M4 4H20V20H4ZM4 10H20M10 4V20M14 14h2v2h-2z',
  new: 'M12 5v14M5 12h14M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  profile: 'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21v-2q0-5 8-5t8 5v2Z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M10 2h4l1 3 3-1 3 4-2 2v4l2 2-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-2v-4L3 8l3-4 3 1Z',
  back: 'M20 12H4m7-7-7 7 7 7',
  chat: 'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
  more: 'M12 5h.1M12 12h.1M12 19h.1',
  first: 'M7 6v12M17 6l-6 6 6 6',
  prev: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  last: 'M17 6v12M7 6l6 6-6 6',
  close: 'M5 5l14 14M19 5 5 19',
  send: 'M3 3l18 9-18 9 3-9zM6 12h15',
};
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
const btn = (action, label, graphic, attr = '') =>
  `<button data-do="${action}" aria-label="${label}" title="${label}" ${attr}>${icon(graphic)}</button>`;
const stone = black => `<i class="stone ${black ? 'black' : ''}"></i>`;
const phone = $('.phone'),
  modal = $('dialog');
phone.innerHTML = `<div id="screen">
  <div id="status">9:41 <svg viewBox="0 0 60 16" style="width:17cqw;height:5cqw"><path d="M1 13v-1m4 1V9m4 4V6m4 7V3M19 5q7-6 14 0M22 8q4-4 8 0M25 11h2"/><rect x="39" y="3" width="17" height="10" rx="3"/><path d="M42 6h11v4H42zM59 7v2" fill="currentColor"/></svg></div>
  <div id="match">
    <div class="appbar">${btn('games', 'Back', 'back')}<span id="matchname"></span>${btn('chat', 'Chat', 'chat')}${btn('more', 'More options', 'more')}</div>
    <div class="player" id="them"></div>
    <div id="wood"><div id="board"></div></div>
    <div class="player" id="me"></div>
    <input type="range" id="slider" min="0" aria-label="Move" hidden>
    <div id="movebar">${btn('first', 'First move', 'first')}${btn('prev', 'Previous move', 'prev')}<span id="counter"></span>${btn('next', 'Next move', 'next')}${btn('last', 'Latest move', 'last')}</div>
    <div id="prompts"></div><div id="notice" role="status" hidden></div>
  </div>
  <div id="pages" hidden></div>
  <div id="shade" hidden><div id="sheet"></div></div>
  <div id="gesture"></div>
</div>`;
const prefs = { theme: 'Light', light: 'Monochrome', dark: 'Monochrome', board: 'Classic' };
const challenges = ['shicho', 'miai_marta', 'tsumego_tara'].map((name, i) => ({
  name,
  size: [9, 13, 19][i],
  rank: ['4k', '7k', '9k'][i],
  ranked: i !== 1,
}));
const filters = new Set();
let current;
let step;
let preview;
let view = 'match';
let openSheet = '';
let range = profile.ranges.findIndex(r => r.id === profile.defaultRange);
const screen = $('#screen'),
  pages = $('#pages'),
  shade = $('#shade'),
  sheet = $('#sheet');
const slider = $('#slider');
slider.oninput = () => {
  step = Number(slider.value);
  update();
};
const len = g => g.record.moves.length;
const mine = g => !g.result && g.black === (g.record.nextColor === 'black');
function closeSheet() {
  openSheet = '';
  shade.hidden = true;
  shade.className = '';
  sheet.replaceChildren();
  $('#match').inert = view !== 'match';
  pages.inert = false;
}
function overlay(id) {
  openSheet = id;
  shade.className = id;
  shade.hidden = false;
  $('#match').inert = true;
  pages.inert = true;
}
function confirmAction(title, text, label, action) {
  overlay('confirm');
  sheet.innerHTML = `<div class="bar">${title}</div><div class="terms">${text}</div><div class="confirm-buttons"><button data-do="close">Cancel</button><button data-do="${action}">${label}</button></div>`;
}
function openGame(g) {
  view = 'match';
  closeSheet();
  pages.hidden = true;
  current = g;
  step = len(g);
  preview = null;
  $('#matchname').innerHTML = `sora vs ${g.name}${g.result ? `<small>${g.result} · ${g.date}</small>` : ''}`;
  update();
}
function update(notice = '') {
  const g = current,
    end = len(g),
    review = step !== end;
  const position = gobanGameOf(preview || recordUpTo(g.record, step), null);
  board.show(position);
  for (const self of [false, true]) {
    const black = self ? g.black : !g.black;
    const row = $(self ? '#me' : '#them');
    const won = g.result && g.result.startsWith('Won') === self;
    const captures = position.prisoners[black ? 'black' : 'white'];
    row.classList.toggle('active-player', g.result ? !!won : mine(g) === self);
    const clock = self && !g.fresh ? (g.submitted ? '3d 14h' : '2d 14h') : '3d 0h';
    const score = `${won ? '<b>Won</b> ' : ''}${captures ? `${captures} captured` : ''}`;
    row.innerHTML = `${stone(black)}${self ? 'sora' : g.name}<span>${g.result ? score : clock}</span>`;
  }
  slider.hidden = !g.result || !end;
  slider.max = end;
  slider.value = step;
  $('#match [data-do="chat"]').classList.toggle('unread', !!g.unread);
  $('#counter').textContent = `Move ${step}/${end}`;
  for (const key of ['prev', 'first', 'next', 'last']) {
    $(`[data-do="${key}"]`).disabled = key === 'first' || key === 'prev' ? step === 0 : !review;
  }
  const p = $('#prompts');
  p.innerHTML = preview
    ? '<button class="pill primary" data-do="submit">Submit</button><button class="pill" data-do="cancel">Cancel</button>'
    : '';
  $('#notice').hidden = !notice;
  $('#notice').textContent = notice;
}
function tap(point) {
  if (view !== 'match' || openSheet || current.result) {
    return;
  }
  if (step !== len(current)) {
    return update('This is an earlier move. Go to the latest move to play.');
  }
  if (!mine(current)) {
    return update('Not your move.');
  }
  const trial = withPlayed(current.record, { color: current.record.nextColor, point });
  if (!trial.ok) {
    return update(trial.reason);
  }
  preview = trial.record;
  update();
}
const labels = { games: 'Your games', new: 'New game', profile: 'Your profile', settings: 'Settings' };
function gameRows(list) {
  return list
    .map(g => {
      const tone = g.result ? (g.result.startsWith('Won') ? 'won' : 'lost') : '';
      const detail = g.result || `${g.record.size}×${g.record.size}${mine(g) ? ' · 2 days left' : ''}`;
      return `<button class="row" data-do="open:${games.indexOf(g)}">${stone(g.black)}${g.name}<small class="${tone}">${detail}</small></button>`;
    })
    .join('');
}
function options(key, label, values) {
  return `<h4>${label}</h4><div class="choices">${values.map(v => `<button data-do="pref:${key}:${v}" aria-pressed="${prefs[key] === v}">${v}</button>`).join('')}</div>`;
}
function page(id) {
  view = id;
  closeSheet();
  pages.hidden = false;
  $('#match').inert = true;
  const finished = games.filter(g => g.result);
  let html = '';
  if (id === 'games') {
    for (const [label, list] of [
      ['Your move', games.filter(mine)],
      ['Their move', games.filter(g => !g.result && !mine(g))],
      ['Finished', finished],
    ]) {
      if (list.length) {
        html += `<h3>${label} <span>${list.length}</span></h3>${gameRows(list)}`;
      }
    }
  }
  if (id === 'new') {
    html = `<div class="choices">${['9', '13', '19', 'Ranked'].map(v => `<button data-do="filter:${v}" aria-pressed="${filters.has(v)}">${v === 'Ranked' ? v : `${v}×${v}`}</button>`).join('')}</div>`;
    const rows = challenges
      .map(({ name, rank, size, ranked, taken }, i) => {
        if (taken || (!ranked && filters.has('Ranked')) || ([...filters].some(x => x !== 'Ranked') && !filters.has(String(size)))) {
          return '';
        }
        return `<button class="row challenge" data-do="challenge:${i}">${stone(true)}<div>${name} <small style="display:inline">${rank}</small><small>${size}×${size} · ${ranked ? 'Ranked' : 'Unranked'} · 3 days + 1 day</small></div></button>`;
      })
      .join('');
    html +=
      rows ||
      `<div class="note">${challenges.every(c => c.taken) ? 'No open correspondence challenges right now.' : 'No open challenges match these filters.'}</div>`;
  }
  if (id === 'profile') {
    html = profileCards(profile, range, stone);
  }
  if (id === 'settings') {
    const palettes = ['Myoshu', 'Monochrome'];
    html = `<h3>Appearance</h3>${options('theme', 'Theme', ['System', 'Light', 'Dark'])}${options('light', 'Light colours', palettes)}${options('dark', 'Dark colours', palettes)}${options('board', 'Board', ['Classic', 'Realistic'])}${prefs.board === 'Realistic' ? '<div class="note">Realistic boards are path-traced with WebGL and use more battery.</div>' : ''}`;
  }
  pages.innerHTML = `<div class="scroll" tabindex="0"><h2>${id === 'profile' ? '<span class="avatar">S</span>sora 🇮🇳' : labels[id]}</h2>${html}</div><div id="tabs">${Object.entries(
    labels,
  )
    .map(([key, name]) => btn(key, name, key, key === id ? 'aria-current="page"' : ''))
    .join('')}</div>`;
}
function showSheet(id) {
  overlay(id);
  if (id === 'chat') {
    sheet.innerHTML = `<div class="bar">Chat with ${current.name} ${btn('close', 'Close chat', 'close')}</div>`;
    current.unread = false;
    update();
    sheet.insertAdjacentHTML(
      'beforeend',
      `<div id="messages"></div>${step < len(current) ? `<small>${step ? 'About move ' + step : 'About the empty board'}</small>` : ''}<form><input autocomplete="off" aria-label="Message ${current.name}" maxlength="250" placeholder="Message ${current.name}"><button aria-label="Send">${icon('send')}</button></form>`,
    );
    const messages = $('#messages');
    let lastMove = -1,
      lastDate = '';
    if (!current.messages.length) {
      messages.textContent = 'No messages yet.';
    }
    function add([self, text, move, date]) {
      if (lastMove === -1) {
        messages.replaceChildren();
      }
      if (lastMove !== move) {
        const label = document.createElement('button');
        label.textContent = (move ? 'Move ' + move : 'Before the first move') + (date !== lastDate ? ' · ' + date : '');
        label.className = 'chat-move';
        label.dataset.do = 'jump:' + move;
        messages.append(label);
        lastMove = move;
        lastDate = date;
      }
      const line = document.createElement('div');
      line.textContent = text;
      line.className = self ? 'bubble self' : 'bubble';
      messages.append(line);
      messages.scrollTop = messages.scrollHeight;
    }
    for (const m of current.messages) {
      add(m);
    }
    $('#sheet form').onsubmit = e => {
      e.preventDefault();
      const input = $('#sheet form input'),
        text = input.value.trim();
      if (text) {
        const message = [true, text, step, today()];
        current.messages.push(message);
        add(message);
        input.value = '';
      }
    };
  } else {
    sheet.innerHTML = current.result
      ? '<button data-do="sgf" class="row">Download SGF</button>'
      : `${mine(current) && !preview ? '<button data-do="pass" class="row">Pass</button>' : ''}<button data-do="resign" class="row lost">Resign</button>`;
  }
}
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function theme(night) {
  screen.classList.toggle('night', night);
  screen.classList.toggle('warm', prefs[night ? 'dark' : 'light'] === 'Myoshu');
  document.body.classList.toggle('dark', night);
  $('#theme').setAttribute('aria-pressed', String(night));
  if (view === 'settings') {
    page('settings');
  }
}
$('#theme').onclick = () => {
  const night = !screen.classList.contains('night');
  prefs.theme = night ? 'Dark' : 'Light';
  theme(night);
};
function expand() {
  modal.append(phone);
  modal.showModal();
  $('#close').focus({ preventScroll: true });
}
$('#enlarge').onclick = expand;
$('#close').onclick = () => modal.close();
modal.onclick = e => {
  if (e.target === modal) {
    modal.close();
  }
};
modal.onclose = () => $('.gallery').prepend(phone);
shade.onclick = e => {
  if (e.target === shade) {
    closeSheet();
  }
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && openSheet) {
    e.preventDefault();
    closeSheet();
  }
});
const board = await createBoard($('#board'), {
  style: 'classic',
  coordinates: false,
  background: 'transparent',
  navigation: false,
  sound: false,
});
board.onIntent(action => {
  if (action.type === 'play') {
    tap(action.point);
  }
});
const initial = games.find(g => mine(g) && g.messages.length) || games.find(mine);
initial.unread = true;
openGame(initial);

phone.addEventListener('click', e => {
  const target = e.target.closest('[data-do]');
  if (!target) {
    return;
  }
  const [id, i, value] = target.dataset.do.split(':');
  if (labels[id]) {
    page(id);
  }
  if (id === 'open') {
    openGame(games[i]);
  }
  if (id === 'range') {
    range = Number(i);
    $('.rating').innerHTML = ratingChart(profile, range);
    $(`[data-do="range:${i}"]`).focus({ preventScroll: true });
  }
  if (id === 'filter') {
    if (filters.has(i)) {
      filters.delete(i);
    } else {
      filters.add(i);
    }
    page('new');
  }
  if (id === 'challenge') {
    const c = challenges[i];
    confirmAction(
      `Play ${c.name}?`,
      `${c.size}×${c.size}, Japanese rules\nYou play black, no handicap, komi 6.5\n${c.ranked ? 'Ranked' : 'Unranked'}\nTime: 3 days, plus 1 day per move, up to 1 week`,
      'Play',
      'start:' + i,
    );
  }
  if (id === 'start') {
    const c = challenges[i];
    c.taken = true;
    const record = {
      id: -games.length,
      name: '',
      size: c.size,
      komi: 6.5,
      scoring: 'territory',
      players: { black: { name: 'sora', id: 1 }, white: { name: c.name, id: 2 } },
      moves: [],
      setupMoves: 0,
      phase: 'playing',
      deadStones: [],
      nextColor: 'black',
      result: null,
    };
    const g = { name: c.name, record, black: true, messages: [], fresh: true };
    games.unshift(g);
    openGame(g);
  }
  if (id === 'chat' || id === 'more') {
    showSheet(id);
  }
  if (id === 'close') {
    closeSheet();
  }
  if (id === 'jump') {
    step = Number(i);
    preview = null;
    closeSheet();
    update();
  }
  if (id === 'pref') {
    prefs[i] = value;
    if (i === 'board') {
      board.configure({ style: value.toLowerCase() });
    }
    theme(prefs.theme === 'System' ? matchMedia('(prefers-color-scheme:dark)').matches : prefs.theme === 'Dark');
  }
  if (id === 'sgf') {
    const a = document.createElement('a');
    a.download = `myoshu-${current.name}.sgf`;
    a.href = 'data:application/x-go-sgf;charset=utf-8,' + encodeURIComponent(gameSgf(current.record));
    a.click();
    closeSheet();
  }
  if (id === 'pass') {
    confirmAction('Pass?', 'If your opponent passes too, the game moves on to scoring.', 'Pass', 'confirm-pass');
  }
  if (id === 'resign') {
    confirmAction('Resign this game?', 'Your opponent wins. This can’t be undone.', 'Resign', 'confirm-resign');
  }
  if (id === 'confirm-resign') {
    current.result = 'Lost by resignation';
    current.date = today();
    openGame(current);
  }
  if (id === 'confirm-pass') {
    closeSheet();
    step = len(current);
    tap(null);
  }
  if (id === 'cancel') {
    preview = null;
    update();
  }
  if ((id === 'submit' || id === 'confirm-pass') && preview && mine(current)) {
    // Commit only this move. There is no opponent or network connection in the demo.
    current.record = preview;
    step++;
    preview = null;
    current.submitted = true;
    update();
  }
  if (['next', 'prev', 'first', 'last'].includes(id)) {
    preview = null;
    step = { first: 0, prev: step - 1, next: step + 1, last: len(current) }[id];
    update();
  }
});
