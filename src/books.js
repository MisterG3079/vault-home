// Books for the shelves.

import { plural } from './library';

const AROUND = 58; // the bands, the count and the space around the title
const TALLEST = 220;

/** One book. More notes make it thicker. */
export function makeBook(parent, topic, i) {
  const count = topic.notes.length;
  const len = topic.name.length;
  const el = parent.createEl('button', { cls: 'sh-book', attr: { 'aria-label': `${topic.name}, ${plural(count, 'note')}` } });
  el.setCssProps({
    '--cloth': topic.cloth,
    '--w': `${31 + Math.min(count, 20) * 1.3}px`,
    '--tall': `${150 + ((len * 37 + count * 13) % 46)}px`,
    '--i': String(i),
  });
  el.createSpan({ cls: 'sh-spine', text: topic.name });
  el.createSpan({ cls: 'sh-count', text: String(count) });
  return el;
}

/** Makes books tall enough for their titles, and shrinks a title that still won't fit.
    Returns false when nothing could be measured yet. */
export function fitBooks(books, again) {
  if (!books.length) return false;
  if (getComputedStyle(books[0].el.querySelector('.sh-spine')).writingMode !== 'vertical-rl') {
    window.setTimeout(() => again(), 200); // the stylesheet has not loaded yet
    return false;
  }
  const sizes = books.map(({ el }) => [el.offsetHeight, el.querySelector('.sh-spine').offsetHeight]);
  sizes.forEach(([height, title], i) => {
    const { el } = books[i];
    if (title + AROUND > height) el.setCssProps({ '--tall': `${Math.min(TALLEST, title + AROUND)}px` });
    if (title + AROUND > TALLEST) {
      el.querySelector('.sh-spine').style.fontSize = `${Math.floor((150 * (TALLEST - AROUND)) / title) / 10}px`;
    }
  });
  return sizes.some(([, title]) => title > 0);
}

/** Shrinks a title until its longest word fits on one line, and again whenever its space changes. */
export function fitTitle(el) {
  const fit = () => {
    if (!el.isConnected || !el.offsetWidth) return;
    el.style.fontSize = '';
    const box = getComputedStyle(el.parentElement);
    const room = el.parentElement.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
    const size = parseFloat(getComputedStyle(el).fontSize);
    Object.assign(el.style, { width: 'min-content', maxWidth: 'none', overflowWrap: 'normal', wordBreak: 'normal' });
    const word = el.offsetWidth + 1; // the longest word, rounded up
    Object.assign(el.style, { width: '', maxWidth: '', overflowWrap: '', wordBreak: '' });
    if (word > room) el.style.fontSize = `${Math.floor((size * room * 10) / word) / 10}px`;
  };
  new ResizeObserver(fit).observe(el.parentElement);
  void activeDocument.fonts.ready.then(fit);
  fit();
}
