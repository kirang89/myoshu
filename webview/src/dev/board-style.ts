// Which Goban style to draw boards in. A renderer setting, so it lives here rather than in the core.
import type { Style } from '@kiranpg/goban';

const KEY = 'myoshu.board-style';

export function boardStyle(): Style {
  return localStorage.getItem(KEY) === 'realistic' ? 'realistic' : 'classic';
}

export function setBoardStyle(style: Style): void {
  localStorage.setItem(KEY, style);
}
