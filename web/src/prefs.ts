import type { Style } from '@kiranpg/goban';

const STYLE_KEY = 'kimyou.board-style';

export function boardStyle(): Style {
  return localStorage.getItem(STYLE_KEY) === 'realistic' ? 'realistic' : 'classic';
}

export function setBoardStyle(style: Style): void {
  localStorage.setItem(STYLE_KEY, style);
}
