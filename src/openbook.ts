// The open book: it comes off the shelf, turns to show its cover, and opens.
// Clicking outside it, or pressing Escape, closes it and puts it back.

import { Keymap } from 'obsidian';
import { called } from './ask';
import { fitTitle } from './books';
import type { HomeView } from './home';
import {
  calm, parts, plural, points, shortDate,
} from './library';

import type { PointGroup, Topic } from './types';

const NARROW = '(max-width: 700px)'; // one page at a time; the stylesheet uses the same width
const NOTES = 15;
const SWING = 'cubic-bezier(.45, 0, .2, 1)';

interface Tab {
  name: string;
  fill: ((el: HTMLElement) => void) | null;
  el: HTMLElement;
}

/** Where a closed book stands: how far off, its size, how far it is turned, and how thick it is. */
interface Pose {
  x: number;
  y: number;
  s: number;
  turn: number;
  deep: number;
}

export class OpenBook {
  view: HomeView;
  dialog: HTMLDialogElement;
  topic: Topic;
  excerpt: string;
  tabs: Tab[];
  reading: boolean;
  moving: object | null; // the motion under way
  from: HTMLElement | null;
  book: HTMLElement;
  ribbons: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  cover: HTMLElement;

  /** `view` is the home screen that owns the shelf. */
  constructor(view: HomeView, root: HTMLElement) {
    this.view = view;
    this.dialog = root.createEl('dialog', { cls: 'sh-dialog' });
    let pressed: HTMLElement | null = null; // so that dragging to select text never closes the book
    this.dialog.addEventListener('pointerdown', (e) => { pressed = e.target as HTMLElement; });
    this.dialog.addEventListener('click', (e) => {
      const inside = (el: HTMLElement | null) => Boolean(el && el.closest && el.closest('.sh-half, .sh-ribbon'));
      if (!inside(e.target as HTMLElement) && !inside(pressed)) void this.putBack();
      pressed = null;
    });
    this.dialog.addEventListener('click', (e) => {
      const link = (e.target as HTMLElement).closest<HTMLElement>('a.internal-link');
      if (!link) return;
      e.preventDefault();
      this.close();
      void this.view.app.workspace.openLinkText(link.dataset.href || link.getAttribute('href'), '', Keymap.isModEvent(e) || 'tab');
    });
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      void this.putBack();
    });
    this.dialog.addEventListener('close', () => this.tidy());
  }

  get isOpen() { return this.dialog.open; }

  close() {
    if (this.dialog.open) this.dialog.close();
  }

  tidy() {
    this.moving = null;
    this.dialog.empty();
    if (this.from) this.from.removeClass('sh-gone');
    this.from = null;
  }

  /** Opens a topic. `from` is the book or cover that was pressed, if there was one. */
  async open(topic: Topic, from?: HTMLElement) {
    if (this.dialog.open || this.reading) return;
    this.reading = true;
    let page: Map<string, string[]>;
    try {
      const [latest] = topic.notes;
      this.excerpt = latest && !topic.summary ? await this.view.lib.excerpt(latest.file) : '';
      page = topic.file ? parts(await this.view.app.vault.cachedRead(topic.file)) : new Map<string, string[]>();
    } finally {
      this.reading = false;
    }
    if (this.view.closed || this.dialog.open) return;
    this.draw(topic, page);
    this.from = from && from.isConnected ? from : null;
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
    if (!calm()) void this.takeOut();
  }

  /* What the pages say */

  draw(topic: Topic, page: Map<string, string[]>) {
    const { view } = this;
    this.topic = topic;
    this.dialog.empty();
    this.dialog.setCssProps({ '--cloth': topic.cloth });
    this.book = this.dialog.createDiv('sh-open');
    this.ribbons = this.book.createDiv('sh-ribbons');
    this.left = this.book.createDiv('sh-half sh-left');
    this.right = this.book.createDiv('sh-half sh-right');
    this.cover = this.book.createDiv('sh-cover');
    this.face(this.cover);

    // Focus starts on the title, so nothing looks picked.
    fitTitle(this.left.createEl('h3', { text: topic.name, attr: { tabindex: '-1', autofocus: '' } }));
    this.left.createEl('p', { cls: 'sh-soft', text: `${topic.group} · ${plural(topic.notes.length, 'note')}` });
    if (topic.summary) this.left.createEl('p', { text: topic.summary });
    else if (topic.file) this.left.createEl('p', { text: 'Add a summary box to this topic’s page and it will show here.' });
    const [latest] = topic.notes;
    if (latest && !topic.summary) {
      this.left.createEl('h4', { text: latest.title });
      this.left.createEl('p', { cls: 'sh-soft', text: `Latest note · ${shortDate(latest.date)}` });
      if (this.excerpt) this.left.createEl('p', { cls: 'sh-excerpt', text: this.excerpt });
    }
    const row = this.left.createDiv('sh-row');
    if (topic.file) view.button(row, 'Open topic page', (e) => view.openNote(topic.file, e), 'sh-go');
    if (topic.notes.length && view.plugin.prefs.assistantTab) {
      view.button(row, `Ask ${called(view.plugin.prefs)}`, () => {
        this.close();
        view.suggest(`What do my notes say about ${topic.name}?`);
      });
    }

    const main = points(page.get('Main points') || []);
    const quotes = points(page.get('Key quotes') || []);
    const tabs = ([
      ['Summary', null],
      main.length && ['Main points', (el) => this.drawPoints(el, main)],
      quotes.length && ['Quotes', (el) => this.drawPoints(el, quotes)],
      topic.notes.length && ['Notes', (el) => this.drawNotes(el)],
    ] as ([string, Tab['fill']] | 0)[]).filter((t): t is [string, Tab['fill']] => Boolean(t));
    this.tabs = tabs.map(([name, fill]) => {
      const el = view.button(this.ribbons, name, () => this.turnTo(name), 'sh-ribbon');
      if (!fill) el.addClass('sh-ribbon-about');
      return { name, fill, el };
    });
    const first = this.tabs[1];
    if (first) this.show(first);
    else this.right.createEl('p', { cls: 'sh-soft', text: 'Notes on this topic will show here.' });
    if (window.matchMedia(NARROW).matches) this.show(this.tabs[0]);
  }

  face(el: HTMLElement) {
    fitTitle(el.createSpan({ text: this.topic.name }));
    el.createEl('small', { text: this.topic.group });
  }

  show(tab: Tab) {
    this.tabs.forEach((t) => t.el.setAttribute('aria-pressed', String(t === tab)));
    this.book.toggleClass('sh-about', !tab.fill);
    if (!tab.fill) return;
    this.right.empty();
    this.right.scrollTop = 0;
    tab.fill(this.right);
  }

  /** Turns to another tab with a quick turn of the page. */
  turnTo(name: string) {
    const tab = this.tabs.find((t) => t.name === name);
    if (tab.el.getAttribute('aria-pressed') === 'true') return;
    this.show(tab);
    if (calm()) return;
    const leaf = this.book.createDiv('sh-leaf');
    void this.run(leaf, [
      { transform: 'rotateY(0)', opacity: 1 },
      { transform: 'rotateY(-88deg)', opacity: 1, offset: 0.8 },
      { transform: 'rotateY(-110deg)', opacity: 0 },
    ], 420, 'cubic-bezier(.4, 0, .5, 1)').then(() => leaf.remove());
  }

  drawPoints(el: HTMLElement, groups: PointGroup[]) {
    for (const g of groups) {
      if (g.title) el.createEl('h4', { text: g.title });
      void this.view.write(el.createDiv('sh-prose'), g.items.map((i) => `- ${i.text}`).join('\n'));
    }
  }

  drawNotes(el: HTMLElement) {
    const { notes } = this.topic;
    notes.slice(0, NOTES).forEach((n) => this.view.rowButton(el, n.title,
      [n.person, shortDate(n.date)].filter(Boolean).join(' · '), (e) => this.view.openNote(n.file, e)));
    if (notes.length > NOTES) el.createEl('p', { cls: 'sh-soft', text: `And ${plural(notes.length - NOTES, 'more note')}.` });
  }

  /* Motion */

  run(el: HTMLElement, frames: Keyframe[], duration: number, easing?: string, more?: KeyframeAnimationOptions): Promise<unknown> {
    return el.animate(frames, { duration, easing, fill: 'both', ...more }).finished.catch(() => {});
  }

  /** A solid book with a spine and a cover, standing where the closed book will be. */
  makeFlyer(): { flyer: HTMLElement; start: Pose; fade?: boolean } {
    this.book.getAnimations().forEach((a) => a.cancel()); // measure where the open book sits
    const box = this.book.getBoundingClientRect();
    const one = window.matchMedia(NARROW).matches;
    const w = one ? box.width : box.width / 2;
    const flyer = this.dialog.createDiv('sh-flyer');
    const at = { left: box.left + (box.width - w) / 2, top: box.top };
    Object.assign(flyer.style, { left: `${at.left}px`, top: `${at.top + this.dialog.scrollTop}px`, width: `${w}px`, height: `${box.height}px` });
    this.face(flyer.createDiv('sh-cover'));

    const { from } = this;
    const r = from && from.isConnected && from.offsetWidth ? from.getBoundingClientRect() : null;
    if (!r) return { flyer, start: { x: 0, y: 40, s: 0.6, turn: 0, deep: 60 }, fade: true };
    const spine = from.hasClass('sh-book');
    const s = spine ? from.offsetHeight / box.height : r.width / w;
    const deep = spine ? from.offsetWidth / s : 60;
    if (spine) {
      const side = flyer.createDiv('sh-side');
      side.setCssProps({ '--deep': `${deep}px` });
      const copy = side.appendChild(from.cloneNode(true) as HTMLElement);
      copy.className = 'sh-book';
      copy.tabIndex = -1;
      copy.style.transform = `scale(${1 / s})`;
    }
    return {
      flyer,
      start: {
        x: r.left + r.width / 2 - at.left - w / 2, y: r.top + r.height / 2 - at.top - box.height / 2, s, turn: spine ? 90 : 0, deep,
      },
    };
  }

  /** Where the flyer is, as a transform. The same steps each time, so they blend. */
  pose({ x, y, s, turn, deep }: Pose) {
    return `perspective(2200px) translate(${x}px, ${y}px) scale3d(${s}, ${s}, ${s}) translateZ(${-deep / 2}px) rotateY(${turn}deg) translateZ(${deep / 2}px)`;
  }

  path(start: Pose, fade?: boolean): Keyframe[] {
    const out = { ...start, y: start.y - 14, s: start.s * (fade ? 1.1 : 1.28) };
    const frames: Keyframe[] = [
      { transform: this.pose(start), easing: 'cubic-bezier(.3, 0, .3, 1)' },
      { transform: this.pose(out), offset: 0.3, easing: 'cubic-bezier(.5, 0, .15, 1)' },
      { transform: this.pose({ x: 0, y: 0, s: 1, turn: 0, deep: start.deep }) },
    ];
    // Fading flattens the book, which would hide its spine, so only a book without one fades.
    if (fade) frames.forEach((f, i) => { f.opacity = i ? 1 : 0; });
    return frames;
  }

  swing(duration: number, direction: PlaybackDirection) {
    const one = window.matchMedia(NARROW).matches;
    const go = (el: HTMLElement, frames: Keyframe[]) => this.run(el, frames, duration, SWING, { direction });
    const all = [
      go(this.cover, one
        ? [{ transform: 'rotateY(0)', opacity: 1 }, { transform: 'rotateY(-85deg)', opacity: 1, offset: 0.85 }, { transform: 'rotateY(-100deg)', opacity: 0 }]
        : [{ transform: 'rotateY(0)' }, { transform: 'rotateY(-180deg)' }]),
      go(this.ribbons, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]),
      ...this.tabs.map((t, i) => go(t.el, [
        { transform: one ? 'translateY(100%)' : 'translateX(-100%)' },
        { transform: one ? 'translateY(100%)' : 'translateX(-100%)', offset: 0.55 + i * 0.07 },
        { transform: 'none' },
      ])),
    ];
    if (!one) {
      all.push(go(this.left, [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0)' }]));
      all.push(go(this.book, [{ transform: 'translateX(-25%)' }, { transform: 'none' }]));
    }
    return Promise.all(all);
  }

  async takeOut() {
    const step = {};
    this.moving = step;
    const { flyer, start, fade } = this.makeFlyer();
    this.book.addClass('sh-hidden');
    if (this.from) this.from.addClass('sh-gone');
    void this.run(this.dialog, [{ opacity: 0 }, { opacity: 1 }], 500, 'ease', { pseudoElement: '::backdrop' });
    await this.run(flyer, this.path(start, fade), 850);
    if (this.moving !== step) return;
    const opened = this.swing(850, 'normal');
    this.book.removeClass('sh-hidden');
    flyer.remove();
    await opened;
    if (this.moving !== step) return;
    this.moving = null;
    this.settle();
  }

  /** Drops finished animations, so the open book is plain page again: sharp text and normal scrolling. */
  settle() {
    [this.book, this.cover, this.left, this.ribbons, ...this.tabs.map((t) => t.el)]
      .forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    this.cover.hide();
  }

  async putBack() {
    if (!this.dialog.open) return;
    // A second click, or one while the book is still on its way, closes it at once.
    if (calm() || this.moving) {
      this.close();
      return;
    }
    const step = {};
    this.moving = step;
    this.cover.show();
    await this.swing(380, 'reverse');
    if (this.moving !== step) return;
    const { flyer, start, fade } = this.makeFlyer();
    this.book.addClass('sh-hidden');
    void this.run(this.dialog, [{ opacity: 1 }, { opacity: 0 }], 420, 'ease', { pseudoElement: '::backdrop' });
    await this.run(flyer, this.path(start, fade), 480, 'linear', { direction: 'reverse' });
    if (this.moving === step) this.close();
  }
}
