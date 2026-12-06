/** A small element builder: h('button', { class: 'primary', onclick }, 'Submit'). */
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
 * A button that asks again before acting: the first tap arms it and changes its label, a second
 * tap within a few seconds runs the action. Used for resign and pass, which can't be taken back.
 */
export function confirmButton(label: string, confirmLabel: string, action: () => void): HTMLButtonElement {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const button = h('button', { type: 'button' }, label);
  const disarm = (): void => {
    clearTimeout(timer);
    timer = undefined;
    button.textContent = label;
    button.classList.remove('armed');
  };
  button.addEventListener('click', () => {
    if (timer === undefined) {
      button.textContent = confirmLabel;
      button.classList.add('armed');
      timer = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    action();
  });
  return button;
}
