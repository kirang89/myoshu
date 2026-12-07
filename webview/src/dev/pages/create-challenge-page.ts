import { openCreateChallengeScreen } from '@core';
import type { Account, CreateChallengeScreen, CreateChallengeView, FormField, FormMemory } from '@core';
import { h } from '../dom.ts';

const memory: FormMemory = {
  load: () => localStorage.getItem('kimyou.challenge-form'),
  save: text => localStorage.setItem('kimyou.challenge-form', text),
};

/** The challenge form, every field as a plain control. Posting goes back to the games list. */
export function showCreateChallengePage(root: HTMLElement, account: Account): () => void {
  const screen = openCreateChallengeScreen(account, memory);
  const form = h('section', { class: 'panel' });
  const more = h('details', {}, h('summary', {}, 'More options'));
  const moreFields = h('section', { class: 'panel' });
  const summary = h('p', { class: 'muted' });
  const message = h('p', { class: 'status' });
  const post = h('button', { type: 'button', class: 'primary' }, 'Post challenge');
  post.addEventListener('click', () => screen.dispatch({ type: 'post' }));
  more.append(moreFields);
  root.append(h('header', {}, h('a', { href: '#/new' }, '‹ New game'), h('h1', {}, 'Create challenge')), form, more, summary, message, post);

  const stop = screen.subscribe((view: CreateChallengeView) => {
    if (view.posted) {
      location.replace('#/');
      return;
    }
    form.replaceChildren(...view.fields.map(f => control(f, screen)));
    // The name is typed into, so it's only drawn once: redrawing it would lose the cursor.
    if (moreFields.childElementCount === 0) {
      moreFields.replaceChildren(...view.more.map(f => control(f, screen)));
    } else {
      for (const field of view.more.filter(f => f.kind !== 'text')) {
        moreFields.querySelector(`[data-field="${field.id}"]`)?.replaceWith(control(field, screen));
      }
    }
    summary.textContent = view.moreSummary;
    message.textContent = view.message;
    post.textContent = view.posting ? 'Posting…' : view.postLabel;
    post.disabled = view.posting;
  });

  return () => {
    stop();
    screen.close();
  };
}

function control(field: FormField, screen: CreateChallengeScreen): HTMLElement {
  switch (field.kind) {
    case 'choice': {
      const select = h('select', { disabled: !field.enabled }, ...field.options.map(o => h('option', { value: o.value }, o.label)));
      select.value = field.selected;
      select.addEventListener('change', () => screen.dispatch({ type: 'choose', field: field.id, value: select.value }));
      return labelled(field.id, field.label, field.note, select);
    }
    case 'switch': {
      const box = h('input', { type: 'checkbox', checked: field.on });
      box.addEventListener('change', () => screen.dispatch({ type: 'switch', field: field.id, on: box.checked }));
      return labelled(field.id, field.label, field.note, box);
    }
    case 'text': {
      const input = h('input', { type: 'text', value: field.text, placeholder: field.placeholder });
      input.addEventListener('input', () => screen.dispatch({ type: 'type', field: field.id, text: input.value }));
      return labelled(field.id, field.label, '', input);
    }
  }
}

function labelled(id: string, label: string, note: string, input: HTMLElement): HTMLElement {
  const element = h('label', { class: 'panel' }, label, input, note ? h('small', { class: 'muted' }, note) : '');
  element.dataset.field = id;
  return element;
}
