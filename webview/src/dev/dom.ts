import type { ActionButton, Confirmation } from '@core';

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

/** A button for one of a screen's actions. */
export function actionButton(button: ActionButton, run: () => void): HTMLButtonElement {
  return confirmButton(button.label, button.confirm, run, button.primary);
}

/**
 * A button that may ask first. Asking takes a second tap: the first shows the confirmation's
 * title for three seconds, and a second tap within them runs the action.
 */
export function confirmButton(label: string, confirm: Confirmation | null, run: () => void, primary = false): HTMLButtonElement {
  const element = h('button', { type: 'button', class: primary ? 'primary' : '' }, label);
  let armed: ReturnType<typeof setTimeout> | undefined;
  const disarm = (): void => {
    clearTimeout(armed);
    armed = undefined;
    element.textContent = label;
    element.classList.remove('armed');
  };
  element.addEventListener('click', () => {
    if (confirm !== null && armed === undefined) {
      element.textContent = `${confirm.title} Tap again.`;
      element.title = confirm.text;
      element.classList.add('armed');
      armed = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    run();
  });
  return element;
}
