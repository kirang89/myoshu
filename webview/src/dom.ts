import type { ActionButton } from '@core';

/** A small element builder: h('a', { href: '#/' }, 'Games'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { class?: string } = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  const { class: className, ...rest } = props;
  if (className) {
    element.className = className;
  }
  Object.assign(element, rest);
  element.append(...children);
  return element;
}

/**
 * A button for one of a screen's actions. An action with a confirm label asks again: the first
 * tap shows that label for three seconds, and a second tap within them runs the action.
 */
export function actionButton(button: ActionButton, run: () => void): HTMLButtonElement {
  const element = h('button', { type: 'button', class: button.primary ? 'primary' : '' }, button.label);
  let armed: ReturnType<typeof setTimeout> | undefined;
  const disarm = (): void => {
    clearTimeout(armed);
    armed = undefined;
    element.textContent = button.label;
    element.classList.remove('armed');
  };
  element.addEventListener('click', () => {
    if (button.confirmLabel !== null && armed === undefined) {
      element.textContent = button.confirmLabel;
      element.classList.add('armed');
      armed = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    run();
  });
  return element;
}
