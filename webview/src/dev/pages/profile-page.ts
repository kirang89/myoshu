import { createProfiles, openProfileScreen } from '@core';
import type { Account, Platform, ProfileView } from '@core';
import { h } from '../dom.ts';

/** My profile, as text: the same view the Android app draws as charts. */
export function showProfilePage(root: HTMLElement, account: Account, platform: Platform): () => void {
  const profiles = createProfiles(account, platform);
  const screen = openProfileScreen(account, profiles);
  const title = h('h1', {}, 'Profile');
  const body = h('section', { class: 'panel' });
  const refresh = h('button', { type: 'button' }, 'Refresh');
  refresh.addEventListener('click', () => screen.dispatch({ type: 'refresh' }));
  root.append(h('header', {}, h('a', { href: '#/' }, '‹ Games'), title, refresh), body);

  const stop = screen.subscribe((view: ProfileView) => {
    title.textContent = view.header ? `${view.header.name} ${view.header.flag}` : 'Profile';
    const lines: Array<Node | string> = [];
    if (view.loading) {
      lines.push(h('p', { class: 'status' }, 'Loading…'));
    }
    if (view.message) {
      lines.push(h('p', { class: 'status' }, view.message));
    }
    const { rating, results, opponents, calendar } = view;
    if (rating) {
      const ranges = h('p', { class: 'filters' });
      for (const range of rating.ranges) {
        const chip = h('button', { type: 'button', class: range.on ? 'primary' : '' }, range.label);
        chip.addEventListener('click', () => screen.dispatch({ type: 'range', range: range.id }));
        ranges.append(chip);
      }
      lines.push(h('h2', {}, rating.title), h('p', {}, `${rating.change} · ${rating.points.length} points`), ranges);
    }
    if (results) {
      lines.push(h('h2', {}, `${results.title} · ${results.detail}`));
      const rated = results.rated;
      if (rated) {
        lines.push(
          h('p', {}, `${rated.winRate} ${rated.winRateLabel} · ${rated.won} · ${rated.lost}`),
          h('p', {}, `${rated.coloursTitle}: ${rated.coloursDetail}`),
          h('p', {}, `${rated.endingsTitle}: ${rated.endings.map(e => `${e.label} ${e.count}`).join(' · ')}`),
        );
      }
    }
    if (opponents) {
      lines.push(h('p', {}, `${opponents.title} ${opponents.detail}: ${opponents.buckets.map(b => b.label).join(' ')} · ${opponents.you.label} · ${opponents.dots.length} games`));
    }
    if (calendar) {
      lines.push(h('p', {}, `${calendar.title}: ${calendar.detail} (${calendar.start} – ${calendar.end})`));
    }
    body.replaceChildren(...lines);
  });

  return () => {
    stop();
    screen.close();
    profiles.close();
  };
}
