import { h } from '../dom.ts';
import { getToken, inApp, setToken } from '../native.ts';
import { connect, disconnect } from '../ogs.ts';
import { boardStyle, setBoardStyle } from '../prefs.ts';

const TOKEN_HELP = `Register a Public app at online-go.com/oauth2/applications/ with the
"Resource owner password-based" grant, then run:

curl -s https://online-go.com/oauth2/token/ \\
  -d grant_type=password -d client_id=<CLIENT_ID> \\
  --data-urlencode username=<USERNAME> \\
  --data-urlencode password=<PASSWORD>

and paste the access_token here. It lasts 30 days.`;

export function showSettings(root: HTMLElement): () => void {
  const token = h('textarea', { rows: 3, placeholder: 'OGS access token', spellcheck: false, value: getToken() });
  const status = h('p', { class: 'status' });
  const style = h(
    'select',
    {},
    h('option', { value: 'classic' }, 'Classic'),
    h('option', { value: 'realistic' }, 'Realistic (WebGL)'),
  );
  style.value = boardStyle();
  style.addEventListener('change', () => setBoardStyle(style.value === 'realistic' ? 'realistic' : 'classic'));

  const save = h('button', { type: 'button', class: 'primary' }, 'Save and check');
  save.addEventListener('click', async () => {
    setToken(token.value.trim());
    disconnect();
    status.textContent = 'Checking…';
    try {
      const { me } = await connect();
      status.textContent = `Logged in as ${me.username}.`;
      location.hash = '#/';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  });

  root.append(
    h('header', {}, getToken() ? h('a', { href: '#/' }, '‹ Games') : '', h('h1', {}, 'Settings')),
    h('section', { class: 'panel' }, h('label', { class: 'panel' }, 'OGS token', token), save, status, h('pre', { class: 'help' }, TOKEN_HELP)),
    h('section', { class: 'panel' }, h('label', { class: 'panel' }, 'Board style', style)),
    h('p', { class: 'muted' }, inApp ? 'Running in the Android app.' : 'Running in a browser: the token is kept in localStorage.'),
  );
  return () => {};
}
