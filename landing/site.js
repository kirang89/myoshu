const shots = [
  ['play', 'Playing a 19×19 game'],
  ['list', 'Your games, sorted by turn'],
  ['chat', 'In-game chat'],
  ['night', '9×9 in dark mode'],
];
const viewer = document.querySelector('dialog');
const dots = document.querySelector('.dots');
const theme = document.querySelector('#theme');
theme.addEventListener('click', () => {
  const dark = document.body.classList.toggle('dark');
  theme.setAttribute('aria-pressed', String(dark));
});

let current = 0;
function show(index) {
  current = (index + shots.length) % shots.length;
  const [file, caption] = shots[current];
  for (const image of document.querySelectorAll('.phone img, dialog img')) {
    image.src = `${file}.webp`;
    image.alt = caption;
  }
  viewer.querySelector('span').textContent = caption;
  for (const [i, dot] of [...dots.children].entries()) {
    dot.setAttribute('aria-current', String(i === current));
  }
}

for (const [index, [, caption]] of shots.entries()) {
  const dot = document.createElement('button');
  dot.setAttribute('aria-label', caption);
  dot.addEventListener('click', () => show(index));
  dots.append(dot);
}
show(0);

for (const button of document.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => show(current + Number(button.dataset.step)));
}
for (const button of document.querySelectorAll('.phone, #enlarge')) {
  button.addEventListener('click', () => viewer.showModal());
}
document.querySelector('#close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', (event) => {
  if (event.target === viewer) {
    viewer.close();
  }
});
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') {
    show(current + 1);
  }
  if (event.key === 'ArrowLeft') {
    show(current - 1);
  }
});
