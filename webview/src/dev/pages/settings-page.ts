import type { Account } from '@core';
import { boardStyle, setBoardStyle } from '../board-style.ts';
import type { DevPlatform } from '../dev-platform.ts';
import { h } from '../dom.ts';

const TOKEN_HELP = `Register a Public app at online-go.com/oauth2/applications/ with the
"Resource owner password-based" grant, then run:

curl -s https://online-go.com/oauth2/token/ \\
  -d grant_type=password -d client_id=<CLIENT_ID> \\
  --data-urlencode username=<USERNAME> \\
  --data-urlencode password=<PASSWORD>

and paste the access_token here. It lasts 30 days.`;

/** The OGS token, and how boards look. */
export function showSettingsPage(root: HTMLElement, account: Account, platform: DevPlatform): () => void {
  const token = h('textarea', { rows: 3, placeholder: 'OGS access token', spellcheck: false });
  const status = h('p', { class: 'status' });
  const save = h('button', { type: 'button', class: 'primary' }, 'Save and check');
  save.addEventListener('click', async () => {
    status.textContent = 'Checking…';
    try {
      platform.saveToken(token.value);
      account.reconnect();
      const { me } = await account.connection();
      status.textContent = `Signed in as ${me.name}.`;
      location.hash = '#/';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  });

  const style = h('select', {}, h('option', { value: 'classic' }, 'Classic'), h('option', { value: 'realistic' }, 'Realistic (WebGL)'));
  style.value = boardStyle();
  style.addEventListener('change', () => setBoardStyle(style.value === 'realistic' ? 'realistic' : 'classic'));

  root.append(
    h('header', {}, account.hasToken() ? h('a', { href: '#/' }, '‹ Games') : '', h('h1', {}, 'Settings')),
    h('section', { class: 'panel' }, h('label', { class: 'panel' }, 'OGS token', token), save, status, h('pre', { class: 'help' }, TOKEN_HELP)),
    h('section', { class: 'panel' }, h('label', { class: 'panel' }, 'Board style', style)),
    h('p', { class: 'muted' }, 'Development page: the token is kept in localStorage. The Android app signs in with OGS instead.'),
  );
  return () => {};
}
