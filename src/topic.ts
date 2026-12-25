// Shows a page in the topics folder as a designed page. The Markdown file stays as it is,
// so links and plain editing all keep working.

import {
  FileView, Keymap, MarkdownRenderer, WorkspaceLeaf,
} from 'obsidian';
import type { MarkdownView, TFile, ViewState } from 'obsidian';
import { called } from './ask';
import { fitBooks, fitTitle, makeBook } from './books';
import { keepCurrent } from './redraw';
import {
  calm, isTopicPage, Library, parts, plural, points, shortDate, slug,
} from './library';

import type VaultHome from './main';
import type { Book, Note, Point, PointGroup, Topic } from './types';

export const TOPIC = 'shelf-home-topic';
const THOUGHTS = 'My thoughts';
/** A quote, or another point that starts with a name in bold. */
interface Card extends Point { title: string }

/** Where in a note a link or a search result points. */
interface Inside { subpath?: string; match?: unknown; line?: number }

const FIRST = { cards: 6, notes: 5 };

/** Topic files open as designed pages, except when a link or a search points inside one. */
export function showTopicPages(plugin: VaultHome) {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- it is always called with the leaf as `this`
  const original = WorkspaceLeaf.prototype.setViewState;
  const patched = function setViewState(this: WorkspaceLeaf, next: ViewState, inside?: Inside, ...rest: []) {
    const file = next && next.type === 'markdown' && next.state && next.state.file as string;
    if (plugin.prefs.topicPages && isTopicPage(plugin.prefs, file) && this.shelfHomePlain !== file
      && !(inside && (inside.subpath || inside.match || inside.line !== undefined))) {
      return original.call(this, { ...next, type: TOPIC, state: { file } }, inside, ...rest);
    }
    if (file && this.shelfHomePlain !== file) this.shelfHomePlain = null;
    return original.call(this, next, inside, ...rest);
  };
  WorkspaceLeaf.prototype.setViewState = patched;
  return () => {
    if (WorkspaceLeaf.prototype.setViewState === patched) WorkspaceLeaf.prototype.setViewState = original;
    else plugin.prefs.topicPages = false; // another plugin wrapped it later, so just step aside
  };
}

export class TopicView extends FileView {
  plugin: VaultHome;
  key: string | null;
  books: Book[];
  fitted: boolean;

  constructor(leaf: WorkspaceLeaf, plugin: VaultHome) {
    super(leaf);
    this.plugin = plugin;
    this.navigation = true;
    this.allowNoFile = false;
  }

  getViewType() { return TOPIC; }

  getIcon() { return 'book-open'; }

  /** Says no, so that following a link to an ordinary note leaves this view. */
  canAcceptExtension() { return false; }

  onOpen() {
    this.contentEl.addClass('shelf-home', 'sh-topic');
    this.addAction('pencil', 'Edit this page', () => this.edit());
    keepCurrent(this, () => this.draw());
    return Promise.resolve();
  }

  async onLoadFile(file: TFile) {
    await super.onLoadFile(file);
    this.key = null;
    this.contentEl.scrollTop = 0;
    await this.draw();
  }

  async onUnloadFile(file: TFile) {
    this.contentEl.empty();
    await super.onUnloadFile(file);
  }

  onResize() {
    if (this.books && !this.fitted) this.fitSpines();
  }

  /** Opens the plain Markdown in this tab. */
  async edit() {
    const { file, leaf } = this;
    leaf.shelfHomePlain = file.path;
    await leaf.setViewState({ type: 'markdown', active: true, state: { file: file.path, mode: 'source', source: false } });
    (leaf.view as FileView).addAction('book-open', 'Back to the designed page', () => {
      leaf.shelfHomePlain = null;
      void leaf.setViewState({ type: TOPIC, active: true, state: { file: (leaf.view as FileView).file.path } });
    });
  }

  /** Opens the editor at the end of "My thoughts", adding that heading if the page lacks it. */
  async writeThought() {
    const { file, leaf } = this;
    if (!parts(await this.app.vault.read(file)).has(THOUGHTS)) {
      await this.app.vault.process(file, (text) => `${text.trimEnd()}\n\n## ${THOUGHTS}\n- \n`);
    }
    await this.edit();
    const { editor } = leaf.view as MarkdownView;
    if (!editor) return;
    const lines = editor.getValue().split('\n');
    const start = lines.indexOf(`## ${THOUGHTS}`);
    if (start < 0) return;
    let end = start + 1;
    while (end < lines.length && !/^## /.test(lines[end])) end += 1;
    while (end > start + 1 && !lines[end - 1].trim()) end -= 1;
    const spot = { line: end - 1, ch: lines[end - 1].length };
    editor.setCursor(spot);
    editor.scrollIntoView({ from: spot, to: spot }, true);
    editor.focus();
  }

  goTo(link: string, evt: MouseEvent) {
    return this.app.workspace.openLinkText(link, this.file.path, Keymap.isModEvent(evt));
  }

  /* Drawing. It reads everything first, and redraws only when something changed. */

  async draw() {
    const { file } = this;
    const { prefs: settings } = this.plugin;
    if (!file || !isTopicPage(settings, file.path)) return;
    const text = await this.app.vault.cachedRead(file);
    const lib = await new Library(this.app, settings).load();
    const topic = [...lib.topics, ...lib.hidden].find((t) => t.file === file);
    if (!topic || this.file !== file) return;
    const { notes } = topic;
    const key = JSON.stringify([text, topic.group, topic.cloth, notes.map((n) => [n.file.path, n.title, n.person, n.date.format('YYYY-MM-DD')]), settings.assistant, settings.assistantTab]);
    if (this.file !== file || key === this.key) return;
    this.key = key;

    const page = parts(text);
    const take = (name: string) => {
      const lines = page.get(name) || [];
      page.delete(name);
      return lines;
    };
    const intro = take('').join('\n').replace(/^> \[!summary\][^\n]*\n(?:>[^\n]*(?:\n|$))*/m, '').trim();
    const main = points(take('Main points'));
    const quotes = this.cards(take('Key quotes'));
    const related = take('Related topics').join('\n');
    const thoughts = take(THOUGHTS).join('\n').trim();

    const root = this.contentEl;
    const scrolled = root.scrollTop;
    root.empty();
    this.drawTop(root, topic, notes);
    const body = root.createDiv('sh-wide sh-body');
    if (intro) this.write(body.createDiv('sh-prose'), intro);
    if (main.length) this.drawPoints(body, 'Main points', main);
    if (quotes.length) this.drawCards(body, 'Key quotes', quotes, 'sh-verse');
    // Anything added to the page under a heading of its own still shows.
    for (const [name, lines] of page) {
      if (!lines.join('').trim()) continue;
      const s = body.createEl('section');
      s.createEl('h2', { text: name });
      this.write(s.createDiv('sh-prose'), lines.join('\n'));
    }
    if (body.childElementCount) {
      this.drawThoughts(body, thoughts);
      this.drawNotes(root, notes);
    } else {
      // A page with no summary yet leads with its notes.
      body.remove();
      this.drawNotes(root, notes);
      this.drawThoughts(root.createDiv('sh-wide sh-body'), thoughts);
    }
    this.drawRelated(root, lib, related);
    root.scrollTop = scrolled;
  }

  /** Lines like "- **Name** words (source)". A line without a bold start keeps an empty title. */
  cards(lines: string[]): Card[] {
    return points(lines).flatMap((g) => g.items).map((item) => {
      const m = item.text.match(/^\*\*(.+?)\*\*\s*([\s\S]*)/);
      return m ? { title: m[1], text: m[2], sources: item.sources } : { title: '', ...item };
    });
  }

  write(el: HTMLElement, markdown: string) {
    void MarkdownRenderer.render(this.app, markdown, el, this.file.path, this).then(() => {
      el.findAll('a.internal-link').forEach((a) => a.addEventListener('click', (e) => {
        e.preventDefault();
        void this.goTo(a.dataset.href || a.getAttribute('href'), e);
      }));
    });
  }

  sources(el: HTMLElement, list: Point['sources']) {
    if (!list.length) return;
    const p = el.createDiv('sh-from');
    list.forEach((s) => {
      const a = p.createEl('a', { text: s.label, href: s.link, cls: 'sh-source' });
      a.addEventListener('click', (e) => {
        e.preventDefault();
        void this.goTo(s.link, e);
      });
      a.addEventListener('mouseover', (event) => this.app.workspace.trigger('hover-link', {
        event, source: 'preview', hoverParent: this, targetEl: a, linktext: s.link, sourcePath: this.file.path,
      }));
    });
  }

  button(parent: HTMLElement, text: string, onClick: (evt: MouseEvent) => unknown, cls?: string): HTMLButtonElement {
    const b = parent.createEl('button', { text, cls });
    b.addEventListener('click', onClick);
    return b;
  }

  /** A part you can fold. Narrow panes start with only the first one open. */
  fold(parent: HTMLElement, title: string, i: number, cls: string) {
    const el = parent.createEl('details', { cls });
    el.open = i === 0 || this.contentEl.clientWidth > 760;
    const head = el.createEl('summary');
    head.createEl('h3', { text: title });
    return el;
  }

  /** Two columns, filled down the first and then the second. Narrow panes put one under the other. */
  halves<T>(parent: HTMLElement, cls: string, items: T[], size: (item: T) => number, each: (col: HTMLElement, item: T, i: number) => void) {
    const el = parent.createDiv(cls);
    const cols = [el.createDiv(), el.createDiv()];
    const all = items.reduce((n, item) => n + size(item), 0);
    let above = 0;
    items.forEach((item, i) => {
      each(cols[above * 2 < all ? 0 : 1], item, i);
      above += size(item);
    });
  }

  drawTop(root: HTMLElement, topic: Topic, notes: Note[]) {
    const top = root.createDiv('sh-hero sh-topichero').createDiv('sh-wide');
    const cover = top.createDiv('sh-bookcover');
    cover.setCssProps({ '--cloth': topic.cloth });
    fitTitle(cover.createEl('h1', { text: topic.name }));
    cover.createSpan({ text: topic.group });
    const words = top.createDiv('sh-toptext');
    words.createDiv({
      cls: 'sh-soft',
      text: [plural(notes.length, 'note'), notes.length && `latest ${notes[0].date.format('MMMM D, YYYY')}`].filter(Boolean).join(' · '),
    });
    words.createEl('p', {
      cls: 'sh-lead',
      text: topic.summary || (notes.length ? 'Your notes on this topic are below.' : 'No notes link here yet.'),
    });
    const row = words.createDiv('sh-row');
    if (notes.length && this.plugin.prefs.assistantTab) this.button(row, `Ask ${called(this.plugin.prefs)}`, () => this.plugin.askAbout(topic.name), 'sh-go');
    this.button(row, 'Home', () => this.plugin.show());
    this.button(row, 'Edit page', () => this.edit());
  }

  drawPoints(body: HTMLElement, title: string, groups: PointGroup[]) {
    const s = body.createEl('section');
    s.createEl('h2', { text: title });
    const size = (g: PointGroup) => g.items.reduce((n, item) => n + 60 + item.text.length, 80);
    this.halves(s, 'sh-points', groups, size, (cols, g, i) => {
      const card = g.title ? this.fold(cols, g.title, i, 'sh-card') : cols.createDiv('sh-card');
      for (const item of g.items) {
        const point = card.createDiv('sh-point');
        this.write(point.createDiv('sh-prose'), item.text);
        this.sources(point, item.sources);
      }
    });
  }

  drawCards(body: HTMLElement, title: string, cards: Card[], cls: string) {
    const s = body.createEl('section');
    s.createEl('h2', { text: title });
    const grid = s.createDiv(`sh-grid ${cls}`);
    this.some(s, grid, cards, FIRST.cards, (c) => {
      const card = grid.createDiv('sh-card');
      if (c.title) this.write(card.createDiv('sh-cardtitle'), c.title);
      this.write(card.createDiv('sh-prose'), c.text);
      this.sources(card, c.sources);
    });
  }

  /** Shows the first few, with a button for the rest. One extra never hides behind a button. */
  some<T>(parent: HTMLElement, list: HTMLElement, items: T[], first: number, each: (item: T) => void) {
    const count = items.length <= first + 1 ? items.length : first;
    items.slice(0, count).forEach(each);
    if (count === items.length) return;
    const more = this.button(parent, `Show ${items.length - count} more`, () => {
      const at = list.childElementCount;
      items.slice(count).forEach(each);
      more.remove();
      const next = list.children[at];
      const target = next && next.querySelector<HTMLElement>('a, button');
      if (target) target.focus({ preventScroll: true });
    }, 'sh-more');
  }

  drawThoughts(body: HTMLElement, thoughts: string) {
    const s = body.createEl('section', { cls: 'sh-thoughts' });
    const head = s.createDiv('sh-libhead');
    head.createEl('h2', { text: THOUGHTS });
    const empty = !thoughts.replace(/^-\s*$/gm, '').trim();
    this.button(head, empty ? 'Write a thought' : 'Edit', () => this.writeThought());
    if (empty) s.createEl('p', { cls: 'sh-soft', text: 'This part is yours. Nothing else writes here.' });
    else this.write(s.createDiv('sh-prose'), thoughts.replace(/^-\s*$/gm, '').trim());
  }

  /** The notes on this topic, by the folder they are in. */
  drawNotes(root: HTMLElement, notes: Note[]) {
    if (!notes.length) return;
    const wide = root.createDiv('sh-library').createDiv('sh-wide');
    wide.createDiv('sh-libhead').createEl('h2', { text: 'From your notes' });
    const kinds = new Map<string, Note[]>();
    for (const n of notes) {
      const { parent } = n.file;
      const title = parent && !parent.isRoot() ? parent.name : 'Other notes';
      kinds.set(title, [...(kinds.get(title) || []), n]);
    }
    const sorted = [...kinds].sort((a, b) => b[1].length - a[1].length);
    this.halves(wide, 'sh-kinds', sorted, ([, own]) => 2 + Math.min(own.length, FIRST.notes), (cols, [title, own], i) => {
      const s = this.fold(cols, title, i, 'sh-kind');
      s.querySelector('h3').createSpan({ cls: 'sh-tally', text: String(own.length) });
      const list = s.createDiv();
      this.some(s, list, own, FIRST.notes, (n) => {
        const open = this.button(list.createDiv('sh-note'), n.title, (e) => this.openNote(n.file, e), 'sh-item');
        open.createEl('small', { text: [n.person, shortDate(n.date)].filter(Boolean).join(' · ') });
      });
    });
  }

  openNote(file: TFile, evt: MouseEvent) {
    return this.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(file);
  }

  drawRelated(root: HTMLElement, lib: Library, text: string) {
    const topics = [...text.matchAll(/\[\[([^\]|#]+)/g)]
      .map((m) => lib.topics.find((t) => slug(t.name) === slug(m[1]))).filter(Boolean);
    this.books = [];
    if (!topics.length) return;
    const wide = root.createDiv('sh-library sh-relatedshelf').createDiv('sh-wide');
    wide.createDiv('sh-libhead').createEl('h2', { text: 'Related topics' });
    const shelf = wide.createDiv('sh-shelf');
    this.books = topics.map((topic, i) => {
      const el = makeBook(shelf, topic, i);
      el.addEventListener('click', (e) => {
        el.addClass('sh-out');
        window.setTimeout(() => this.openNote(topic.file, e), calm() ? 0 : 320);
      });
      return { el, topic };
    });
    this.fitSpines();
  }

  fitSpines() {
    if (this.file && this.books.length && this.books[0].el.isConnected) {
      this.fitted = fitBooks(this.books, () => this.fitSpines());
    }
  }
}
