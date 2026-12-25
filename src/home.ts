// The home screen.

import {
  ItemView, Keymap, MarkdownRenderer, normalizePath, Notice, Platform, setIcon, TFile, TFolder,
} from 'obsidian';
import type { TAbstractFile, WorkspaceLeaf } from 'obsidian';
import {
  called, compose, Conversation, explain, linkTo, readKey,
} from './ask';
import { fitBooks, fitTitle, makeBook } from './books';
import { drawClock } from './clock';
import { dailyPath, openDaily } from './daily';
import {
  calm, Library, notePath, plural, shortDate, tidyPath,
} from './library';
import { TopicMap } from './map';
import { PickModal, ThoughtModal } from './modals';
import { moment } from './moment';
import { OpenBook } from './openbook';
import { keepCurrent } from './redraw';
import { openThoughts } from './thoughts';
import type VaultHome from './main';
import type { Book, Group, Note, Source, Topic } from './types';
import { Questions } from './upkeep';

export const VIEW = 'shelf-home';
const ASSISTANT = 'Assistant'; // the tab's own name; its label follows the setting
const DAY = 'YYYY-MM-DD';
const NEGLECTED = 12; // how many of the longest-neglected topics take turns on the home page
const COVERS = 4; // how many of them show at once
const RECENT = 6;
const CHANGES = 5;
const RESTED = 14; // days before a note can come back as "From your notes"
const MOST = 300; // books on the shelf, so that a vault with thousands of tags stays quick

export class HomeView extends ItemView {
  plugin: VaultHome;
  lib: Library;
  day: string; // the day the page was drawn for
  part: string;
  closed: boolean;
  turn: { topic: number; idea: number; note: number }; // how often "Show another" was pressed
  pool: { key: string; ids: string[] };
  thoughts: TFile | null;

  // The page, from top to bottom
  date: HTMLElement;
  query: HTMLInputElement;
  hits: HTMLElement;
  parts: { title: string; tab: HTMLElement; el: HTMLElement }[];
  badge: HTMLElement;
  daily: HTMLElement;
  again: HTMLElement;
  mapBox: HTMLElement;
  map: TopicMap | null;
  todayKey: string;
  revisit: HTMLElement;
  asksEl: HTMLElement;
  asks: Questions;
  study: HTMLElement;
  recent: HTMLElement;
  changed: HTMLElement;
  changes: HTMLElement;
  changesKey: string;
  waiting: HTMLElement;

  // The bookshelf
  shelf: string | null; // the one you picked
  onShow: string;
  shelfNote: HTMLElement;
  tabs: HTMLElement;
  pins: HTMLElement;
  shelfEl: HTMLElement;
  noBooks: HTMLElement;
  shelves: Pick<Group, 'name' | 'topics'>[];
  shelfKey: string;
  books: Book[];
  fitted: boolean;
  watch: IntersectionObserver;
  dialog: OpenBook;

  // The assistant
  panel: HTMLElement;
  answers: HTMLElement;
  fresh: HTMLElement;
  turns: HTMLElement;
  starters: HTMLElement;
  ask: HTMLInputElement | null;
  send: HTMLElement;
  talk: Conversation | null;
  busy: boolean;

  constructor(leaf: WorkspaceLeaf, plugin: VaultHome) {
    super(leaf);
    this.plugin = plugin;
    this.navigation = true;
    this.shelf = null;
    this.turn = { topic: 0, idea: 0, note: 0 };
    this.pool = { key: '', ids: [] };
  }

  getViewType() { return VIEW; }

  getDisplayText() { return 'Home'; }

  getIcon() { return 'library'; }

  async onOpen() {
    this.build();
    await this.refresh();
    keepCurrent(this, () => this.refresh());
    this.registerEvent(this.app.workspace.on('file-open', () => this.drawRecent()));
    this.registerInterval(window.setInterval(() => {
      if (this.day !== moment().format(DAY)) void this.refresh();
    }, 60000));
  }

  onClose() {
    this.closed = true;
    if (this.dialog) this.dialog.close();
    if (this.talk) this.talk.stop();
    if (this.map) this.map.stop();
    if (this.watch) this.watch.disconnect();
    this.contentEl.empty();
    return Promise.resolve();
  }

  /* Small builders */

  section(parent: HTMLElement, title: string) {
    const s = parent.createEl('section', { cls: 'sh-panel' });
    s.createEl('h2', { text: title });
    return s;
  }

  button(parent: HTMLElement, text: string, onClick: (evt: MouseEvent) => unknown, cls?: string): HTMLButtonElement {
    const b = parent.createEl('button', { text, cls });
    b.addEventListener('click', onClick);
    return b;
  }

  rowButton(parent: HTMLElement, text: string, detail: string, onClick: (evt: MouseEvent) => unknown) {
    const b = this.button(parent, text, onClick, 'sh-item');
    if (detail) b.createEl('small', { text: detail });
    return b;
  }

  openNote(file: TFile, evt?: MouseEvent | KeyboardEvent) {
    this.dialog.close();
    const leaf = evt && Keymap.isModEvent(evt) ? this.app.workspace.getLeaf('tab') : this.leaf;
    return leaf.openFile(file);
  }

  build() {
    const root = this.contentEl;
    root.empty();
    root.addClass('shelf-home');
    const page = root.createDiv('sh-page');

    const head = page.createEl('header', { cls: 'sh-wide sh-head' });
    const tick = drawClock(head);
    this.registerInterval(window.setInterval(tick, 5000));
    const name = head.createDiv('sh-name');
    name.createEl('h1', { text: this.app.vault.getName() });
    this.date = name.createEl('p');
    this.query = head.createEl('input', {
      type: 'search', cls: 'sh-search', attr: { placeholder: 'Search your notes', 'aria-label': 'Search your notes' },
    });
    this.query.addEventListener('input', () => this.search());
    this.query.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || !this.query.value.trim()) return;
      e.preventDefault();
      const first = this.hits.querySelector('button');
      if (first) first.click();
    });
    this.button(head, 'Quick thought', () => new ThoughtModal(this.plugin).open());
    this.hits = page.createDiv('sh-wide').createDiv('sh-hits');

    const bar = page.createDiv('sh-wide sh-bar');
    const nav = bar.createDiv({ cls: 'sh-nav', attr: { role: 'tablist', 'aria-label': 'Home' } });
    const make = bar.createDiv({ cls: 'sh-make', attr: { role: 'group', 'aria-labelledby': 'sh-make' } });
    make.createSpan({ cls: 'sh-soft', text: 'New note', attr: { id: 'sh-make' } });
    this.button(make, 'Today’s note', (e) => this.openToday(e));
    this.button(make, 'Blank note', (e) => this.newBlank(e));
    this.parts = [['Today', 'sun'], ['Study', 'book-open'], ['Library', 'library'], [ASSISTANT, 'message-circle']].map(([title, icon]) => {
      const id = `sh-${title.toLowerCase()}`;
      const tab = nav.createEl('button', { cls: 'sh-part', attr: { role: 'tab', id: `${id}-tab`, 'aria-controls': id } });
      setIcon(tab.createSpan({ cls: 'sh-particon', attr: { 'aria-hidden': 'true' } }), icon);
      tab.createSpan({ text: title });
      tab.addEventListener('click', () => this.showPart(title));
      const el = page.createDiv({ attr: { role: 'tabpanel', id, 'aria-labelledby': `${id}-tab` } });
      return { title, tab, el };
    });
    nav.addEventListener('keydown', (e) => {
      const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
      if (!step) return;
      const shown = this.parts.filter((p) => p.title !== ASSISTANT || this.plugin.prefs.assistantTab);
      const at = shown.findIndex((p) => p.tab === activeDocument.activeElement);
      const next = shown[(at + step + shown.length) % shown.length];
      this.showPart(next.title);
      next.tab.focus();
    });
    this.badge = this.parts[1].tab.createSpan('sh-badge');
    const [today, study, library, assistant] = this.parts.map((p) => p.el);

    const day = today.createDiv('sh-wide sh-today');
    this.daily = day.createDiv('sh-panel sh-herotext');
    this.again = day.createDiv('sh-panel sh-herotext');
    this.mapBox = day.createDiv('sh-mapbox');

    const cols = study.createDiv('sh-wide sh-cols sh-studycols');
    this.revisit = cols.createEl('section', { cls: 'sh-revisit' });
    this.asksEl = this.section(cols, 'Questions for you');
    this.asksEl.addClass('sh-asks');
    this.asks = new Questions(this, this.asksEl.createDiv('sh-asklist'), {
      pick: (done) => this.pickPlace(done), changed: () => this.placeAsks(),
    });
    this.study = this.section(cols, 'Study next').createDiv();
    this.recent = this.section(cols, 'Recent notes').createDiv();
    this.changed = this.section(cols, 'Recent AI changes');
    this.changed.addClass('sh-changed');
    this.changes = this.changed.createDiv();
    [this.asksEl, this.changed].forEach((part) => this.followLinks(part));
    this.waiting = this.button(cols, '', (e) => { if (this.thoughts) void this.openNote(this.thoughts, e); }, 'sh-link sh-waiting');

    const lib = library.createDiv('sh-library').createDiv('sh-wide');
    const top = lib.createDiv('sh-libhead');
    const words = top.createDiv();
    words.createEl('h2', { text: 'Your library' });
    this.shelfNote = words.createEl('p', { cls: 'sh-soft' });
    this.tabs = lib.createDiv('sh-row sh-tabs');
    this.pins = lib.createDiv('sh-pins');
    this.shelfEl = lib.createDiv('sh-shelf');
    this.noBooks = lib.createDiv();
    this.watch = new IntersectionObserver((seen) => {
      if (!seen[0].isIntersecting || !this.books) return;
      this.dropBooks();
      this.watch.disconnect();
    }, { rootMargin: '-80px' });
    this.watch.observe(this.shelfEl);

    const desk = assistant.createDiv('sh-wide sh-cols sh-assistant');
    this.panel = desk.createDiv('sh-panel sh-ask-panel');
    this.answers = this.section(desk, 'Saved answers').createDiv();
    this.followLinks(desk);

    this.showPart('Today');

    this.dialog = new OpenBook(this, root);
  }

  /** Links in rendered Markdown open in a new tab, so home stays where it is. */
  followLinks(el: HTMLElement) {
    this.registerDomEvent(el, 'click', (e) => {
      const link = (e.target as HTMLElement).closest<HTMLElement>('a.internal-link');
      if (!link) return;
      e.preventDefault();
      void this.app.workspace.openLinkText(link.dataset.href || link.getAttribute('href'), '', Keymap.isModEvent(e) || 'tab');
    });
  }

  /** Shows one tab and hides the others. */
  showPart(title: string) {
    this.part = title;
    this.parts.forEach((p) => {
      const on = p.title === title;
      p.tab.setAttribute('aria-selected', String(on));
      p.tab.tabIndex = on ? 0 : -1;
      p.el.toggle(on);
    });
    this.onResize(); // the books can only be measured while they show
    if (title === ASSISTANT && !this.talk) this.drawAssistant(); // the key may have been added since
  }


  /* The parts that follow the vault */

  async refresh() {
    const { prefs: settings } = this.plugin;
    const lib = await new Library(this.app, settings).load();
    const thoughts = await openThoughts(this.app, settings);
    if (this.closed) return;
    this.lib = lib;
    this.day = moment().format(DAY);
    this.date.setText(moment().format('dddd, MMMM D'));
    this.thoughts = thoughts.file;
    this.waiting.setText(thoughts.label);
    await this.drawToday();
    if (this.closed || this.lib !== lib) return;
    this.drawRevisit();
    this.asks.draw(lib.asks);
    this.drawIdea();
    this.drawRecent();
    this.drawChanges();
    this.drawAssistant();
    this.drawAnswers();
    this.drawPins();
    this.drawShelf();
    this.search();
  }

  /** Today's daily note, a note from a while ago, and the topics of whichever has some. */
  async drawToday() {
    const { lib } = this;
    const file = this.app.vault.getFileByPath(dailyPath(this.app));
    const again = this.oldNote(file);
    // A note's own summary says more than its opening words.
    const own = file && lib.readNote(file);
    const words = (n: Note | null) => n && (n.summary || lib.excerpt(n.file));
    const [now, then] = await Promise.all([words(own), words(again)]);
    if (this.closed || this.lib !== lib) return;
    const listed = lib.notes.find((n) => n.file === file);
    const source = [listed, again].find((n) => n && n.topics.length);
    const key = JSON.stringify([this.day, file && file.path, now, again && [again.file.path, again.title, again.person, again.date.format(DAY)], then,
      source && [source.file.path, source.topics.map((t) => t.id)]]);
    if (key === this.todayKey) return;
    this.todayKey = key;

    this.daily.empty();
    this.daily.createDiv({ cls: 'sh-soft', text: 'Today’s note' });
    this.daily.createEl('h2', { text: file ? file.basename : 'A fresh page' });
    this.daily.createEl('p', { cls: 'sh-prose', text: file ? now || 'Nothing is written here yet.' : 'Today’s note isn’t started yet.' });
    this.button(this.daily, file ? 'Open today’s note' : 'Start today’s note', (e) => this.openToday(e), 'sh-go');

    this.again.empty();
    this.again.createDiv({ cls: 'sh-soft', text: again ? ['From your notes', again.person, shortDate(again.date)].filter(Boolean).join(' · ') : 'From your notes' });
    this.again.createEl('h2', { text: again ? again.title : 'Your older notes will come back here' });
    if (again) {
      this.again.createEl('p', { cls: 'sh-prose', text: then });
      const row = this.again.createDiv('sh-row');
      this.button(row, 'Open note', (e) => this.openNote(again.file, e), 'sh-go');
      this.button(row, 'Show another', () => { this.turn.note += 1; void this.drawToday(); });
    }

    if (this.map) this.map.stop();
    this.map = null;
    this.mapBox.empty();
    if (source) {
      this.map = new TopicMap(this.mapBox.createDiv('sh-map'), source === listed ? 'Today' : 'Topics',
        source.topics.slice(0, 6), (t) => this.openBook(t), () => this.covered());
    }
  }

  /** A note to read again: another one each day, from those left alone for a while. */
  oldNote(today: TFile | null): Note | null {
    const line = moment().subtract(RESTED, 'days');
    const notes = this.lib.notes.filter((n) => n.file !== today && n.file.stat.size > 200 && n.date.isBefore(line));
    if (!notes.length) return null;
    notes.sort((a, b) => a.file.path.localeCompare(b.file.path));
    // Steps through the notes in a scattered order, so neighbors in a folder don't follow each other.
    const day = Math.floor(moment(this.day, DAY).valueOf() / 86400000) + this.turn.note;
    return notes[(day * 7919) % notes.length];
  }

  async openToday(evt?: MouseEvent) {
    this.dialog.close();
    await openDaily(this.app, evt && Keymap.isModEvent(evt) ? this.app.workspace.getLeaf('tab') : this.leaf);
  }
  /** On a phone or tablet, an open sidebar lies over the page. */
  covered() {
    const { leftSplit, rightSplit } = this.app.workspace;
    return Platform.isMobile && !(leftSplit.collapsed && rightSplit.collapsed);
  }

  /** The topics left alone the longest: not in a note, and not opened on this device. */
  neglected() {
    const opened = this.plugin.opened();
    const last = (t: Topic) => Math.max(t.notes[0].date.valueOf(), opened[t.id] ? moment(opened[t.id]).valueOf() : 0);
    return this.lib.topics.filter((t) => t.notes.length)
      .map((t) => ({ t, at: last(t) }))
      .sort((a, b) => a.at - b.at || a.t.notes.length - b.t.notes.length)
      .slice(0, NEGLECTED).map(({ t }) => t.id);
  }

  drawRevisit() {
    // The list is made once a day, so the card doesn't change under you when you open the topic.
    const key = `${this.day} ${this.plugin.prefs.shelf}`;
    if (this.pool.key !== key || !this.pool.ids.length) this.pool = { key, ids: this.neglected() };
    const el = this.revisit;
    el.empty();
    const pool = this.pool.ids.map((id) => this.lib.topics.find((t) => t.id === id && t.notes.length)).filter(Boolean);
    if (!pool.length) return;
    const head = el.createDiv('sh-libhead');
    const words = head.createDiv();
    words.createEl('h2', { text: 'Topics to revisit' });
    words.createEl('p', { cls: 'sh-soft', text: 'The ones you have left alone the longest' });
    if (pool.length > COVERS) {
      this.button(head, 'Show others', () => { this.turn.topic += 1; this.drawRevisit(); });
    }
    const covers = el.createDiv('sh-covers');
    const from = (moment().dayOfYear() + this.turn.topic) * COVERS;
    for (let i = 0; i < Math.min(COVERS, pool.length); i += 1) {
      const t = pool[(from + i) % pool.length];
      const cover = this.button(covers, '', () => this.openBook(t, cover), 'sh-bookcover');
      cover.setCssProps({ '--cloth': t.cloth });
      fitTitle(cover.createEl('strong', { text: t.name }));
      cover.createSpan({ text: `Last note ${shortDate(t.notes[0].date)}` });
    }
  }

  /** Open questions stand above the other cards. With nothing to show, the card is gone. */
  placeAsks() {
    const { shown, waiting } = this.asks;
    this.badge.setText(waiting ? String(waiting) : '');
    this.badge.setAttribute('aria-label', waiting ? `${plural(waiting, 'question')} for you` : '');
    this.asksEl.toggle(shown > 0);
  }

  pickPlace(done: (link: string) => void) {
    const { log, notes, topics } = this.lib;
    const places = [...topics.filter((t) => t.file).map((t) => ({ file: t.file, label: `${t.name} (topic)` })),
      ...notes.map((n) => ({ file: n.file, label: n.title }))];
    new PickModal(this.app, 'Where should it go?', places, (p) => p.label,
      (p) => done(`[[${this.app.metadataCache.fileToLinktext(p.file, log.path)}]]`)).open();
  }

  /** The newest entries in the log's history. */
  drawChanges() {
    const { changes, log } = this.lib;
    const recent = changes.slice(0, CHANGES);
    this.changed.toggle(recent.length > 0);
    const key = JSON.stringify([log && log.path, recent]);
    if (key === this.changesKey) return;
    this.changesKey = key;
    this.changes.empty();
    recent.forEach(({ day, text }, i) => {
      const row = this.changes.createDiv('sh-change');
      const date = moment(day, 'YYYY-MM-DD', true);
      const again = i && recent[i - 1].day === day; // each date shows once
      row.createDiv({ cls: 'sh-soft', text: date.isValid() && !again ? shortDate(date) : '' });
      void MarkdownRenderer.render(this.app, text, row.createDiv('sh-prose'), log.path, this);
    });
    if (recent.length) this.button(this.changes, 'Open the log', (e) => this.openNote(log, e));
  }

  drawIdea() {
    const { ideas } = this.lib;
    this.study.empty();
    const file = this.lib.file(notePath(this.plugin.prefs.ideasNote));
    if (!ideas.length) {
      this.study.createEl('p', { cls: 'sh-soft', text: file ? `Add a list to ${file.basename} and its ideas show up here.` : 'Keep a list of things to study in a note, and they show up here one at a time.' });
      if (file) this.button(this.study, 'Open list', (e) => this.openNote(file, e));
      else this.button(this.study, 'Choose the note', () => this.plugin.openSettings());
      return;
    }
    this.study.createEl('p', { text: ideas[(moment().dayOfYear() + this.turn.idea) % ideas.length] });
    const row = this.study.createDiv('sh-row');
    this.button(row, 'Show another idea', () => { this.turn.idea += 1; this.drawIdea(); });
    this.button(row, 'Open list', (e) => this.openNote(file, e));
  }

  drawRecent() {
    if (!this.lib) return;
    this.recent.empty();
    // First what was opened last on this device, then the newest notes.
    const notes = new Map(this.lib.notes.map((n) => [n.file.path, n]));
    const opened = this.app.workspace.getLastOpenFiles().map((path) => notes.get(path)).filter(Boolean);
    const dated = this.lib.notes.filter((n) => !n.date.isAfter(moment(), 'day')).sort((a, b) => +b.date - +a.date);
    [...new Set([...opened, ...dated])].slice(0, RECENT)
      .forEach((n) => this.rowButton(this.recent, n.title, this.lib.detail(n), (e) => this.openNote(n.file, e)));
  }

  drawPins() {
    this.pins.empty();
    for (const path of this.plugin.prefs.pins) {
      const item = this.app.vault.getAbstractFileByPath(path);
      if (item instanceof TFolder) {
        this.rowButton(this.pins, item.name, 'Folder', () => this.pickFrom(item));
      } else if (item instanceof TFile) {
        const detail = (item.parent && !item.parent.isRoot() && item.parent.path) || 'Note';
        this.rowButton(this.pins, item.basename, detail, (e) => this.openNote(item, e));
      }
    }
    this.button(this.pins, 'Edit pins', () => this.plugin.openSettings(), 'sh-link');
  }

  pickFrom(folder: TFolder) {
    const inside = this.app.vault.getFiles()
      .filter((f) => f.path.startsWith(`${folder.path}/`))
      .sort((a, b) => b.basename.localeCompare(a.basename, undefined, { numeric: true }));
    new PickModal(this.app, `Open a note in ${folder.name}`, inside, (f) => f.path.slice(folder.path.length + 1).replace(/\.md$/, ''),
      (f, evt) => this.openNote(f, evt)).open();
  }

  /* Search */

  search() {
    const q = this.query.value.trim().toLowerCase();
    this.hits.empty();
    this.markBooks(q);
    if (!q || !this.lib) return;
    const topics = this.lib.topics.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 4);
    const notes = this.lib.notes
      .filter((n) => `${n.title} ${n.person} ${n.file.basename}`.toLowerCase().includes(q)).slice(0, 5);
    topics.forEach((t) => this.rowButton(this.hits, t.name, `Topic · ${plural(t.notes.length, 'note')}`, () => this.openBook(t)));
    notes.forEach((n) => this.rowButton(this.hits, n.title, this.lib.detail(n), (e) => this.openNote(n.file, e)));
    const global = this.app.internalPlugins?.getEnabledPluginById?.('global-search');
    if (global) {
      this.rowButton(this.hits, `Search inside all notes for “${this.query.value.trim()}”`, '',
        () => global.openGlobalSearch(this.query.value.trim()));
    } else if (!topics.length && !notes.length) {
      this.hits.createEl('p', { cls: 'sh-soft', text: 'No match.' });
    }
  }

  /* Asking Claude */

  /** The assistant's tab before a conversation: a place to ask, a few questions to start from, and saved answers. */
  drawAssistant() {
    const { assistant: name, assistantTab } = this.plugin.prefs;
    const { tab } = this.parts.find((p) => p.title === ASSISTANT);
    tab.querySelector('span:last-child').setText(name);
    tab.toggle(assistantTab);
    tab.parentElement.toggleClass('sh-three', !assistantTab);
    if (!assistantTab && this.part === ASSISTANT) this.showPart('Today');
    if (!this.lib || this.talk) return;
    const typed = this.ask ? this.ask.value : '';
    const typing = this.ask && this.ask === activeDocument.activeElement;
    this.panel.empty();
    this.ask = null;
    const head = this.panel.createDiv('sh-libhead');
    const words = head.createDiv();
    words.createEl('h2', { text: `Ask ${called(this.plugin.prefs)}` });
    words.createEl('p', { cls: 'sh-soft', text: 'Answers come from your own notes and show which ones they used.' });
    this.fresh = this.button(head, 'New conversation', () => this.endTalk());
    this.fresh.hide();
    if (!readKey(this.app, this.plugin.prefs)) {
      this.panel.createEl('p', {
        text: 'This runs on Claude, and needs your own Claude API key. Your question and the passages that match it are sent to Anthropic. '
          + 'Nothing is sent until you ask.',
      });
      this.button(this.panel, 'Add your key', () => this.plugin.openSettings(), 'sh-go');
      return;
    }
    this.turns = this.panel.createDiv('sh-turns');
    const form = this.panel.createEl('form', { cls: 'sh-follow' });
    this.ask = form.createEl('input', { type: 'text', cls: 'sh-search' });
    this.nameAsk('Ask a question');
    this.ask.value = typed;
    if (typing) this.ask.focus({ preventScroll: true });
    this.send = form.createEl('button', { text: 'Ask', cls: 'sh-go', attr: { type: 'submit' } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.busy) {
        this.talk.stop();
        return;
      }
      const question = this.ask.value.trim();
      if (!question) return;
      this.ask.value = '';
      this.askNow(question);
    });
    this.starters = this.panel.createDiv('sh-starters');
    this.starters.createEl('h3', { text: 'Try asking' });
    const list = this.starters.createDiv('sh-questions');
    this.questions().forEach((q) => this.button(list, q, () => this.askNow(q)));
  }

  nameAsk(hint: string) {
    this.ask.setAttribute('placeholder', hint);
    this.ask.setAttribute('aria-label', hint);
  }

  /** Questions to start from, drawn from neglected topics and the study list. */
  questions(): string[] {
    const { ideas, topics } = this.lib;
    const [alone] = this.pool.ids.map((id) => topics.find((t) => t.id === id)).filter(Boolean);
    const biggest = [...topics].sort((a, b) => b.notes.length - a.notes.length)[0];
    return [
      biggest && biggest.notes.length && `What do my notes say about ${biggest.name}?`,
      alone && alone !== biggest && `What are the main points in my notes on ${alone.name}?`,
      ideas.length && `What do I already have on “${ideas[moment().dayOfYear() % ideas.length]}”?`,
      'What have I been writing about this month?',
    ].filter((q): q is string => Boolean(q));
  }

  drawAnswers() {
    const date = (f: TFile) => String(((this.app.metadataCache.getFileCache(f) || {}).frontmatter || {}).date || '');
    const saved = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${this.answersFolder()}/`))
      .sort((a, b) => date(b).localeCompare(date(a))).slice(0, 5);
    this.answers.empty();
    if (!saved.length) this.answers.createEl('p', { cls: 'sh-soft', text: 'Answers you save show up here.' });
    saved.forEach((f) => {
      const day = moment(date(f), 'YYYY-MM-DD', true);
      this.rowButton(this.answers, f.basename, day.isValid() ? day.format('MMM D') : '', (e) => this.openNote(f, e));
    });
  }

  answersFolder() { return tidyPath(this.plugin.prefs.answersFolder) || 'Answers'; }

  /** Opens the assistant's tab with a question typed in, ready to change or send. */
  suggest(question: string) {
    this.showPart(ASSISTANT);
    this.contentEl.scrollTo({ top: 0 });
    if (!this.ask) return;
    this.ask.value = question;
    this.ask.focus();
  }

  endTalk() {
    if (this.talk) this.talk.stop();
    this.talk = null;
    this.busy = false;
    this.drawAssistant();
    if (this.ask) this.ask.focus();
  }

  askNow(question: string) {
    if (this.busy) return;
    if (!this.talk) {
      this.talk = new Conversation({
        key: readKey(this.app, this.plugin.prefs),
        model: this.plugin.prefs.model,
        name: this.plugin.prefs.assistant,
        topics: [...this.lib.topics].sort((a, b) => b.notes.length - a.notes.length).slice(0, 200).map((t) => t.name),
        finder: this.plugin.finder,
      });
      this.starters.hide();
      this.fresh.show();
      this.nameAsk('Ask a follow-up');
    }
    void this.turnTalk(question);
  }

  async turnTalk(question: string) {
    const { talk } = this;
    const turn = this.turns.createDiv('sh-turn');
    window.setTimeout(() => turn.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }), 0);
    turn.createEl('h3', { text: question });
    const status = turn.createDiv({ cls: 'sh-thinking', attr: { role: 'status' } });
    const words = status.createSpan({ text: 'Reading your notes' });
    const body = turn.createDiv('sh-answer');
    const spent = talk.cost;
    this.setBusy(true);
    try {
      await this.plugin.finder.index(this.lib);
      const { blocks, cut } = await talk.ask(question, {
        onText: (text) => body.setText(text),
        onStatus: (text) => { words.setText(text); body.empty(); },
      });
      if (this.talk !== talk) return;
      const { text, sources } = compose(blocks);
      body.empty();
      body.addClass('sh-done');
      await MarkdownRenderer.render(this.app, text, body, '', this);
      if (cut) turn.createEl('p', { cls: 'sh-soft', text: 'This answer was cut short because it got too long.' });
      this.drawSources(turn, sources);
      const row = turn.createDiv('sh-row sh-after');
      const save = this.button(row, 'Save as a note', async () => {
        save.disabled = true;
        if (await this.saveAnswer(question, text, sources)) save.setText('Saved');
        else save.disabled = false;
      });
      row.createSpan({ cls: 'sh-soft', text: `Cost ${this.price(talk.cost - spent)}` });
    } catch (e) {
      if (this.talk !== talk) return;
      console.error('Vault Home', e);
      body.empty();
      turn.createEl('p', { cls: 'sh-problem', text: explain(e as Error) });
    } finally {
      status.remove();
      if (this.talk === talk) this.setBusy(false);
    }
  }

  setBusy(busy: boolean) {
    this.busy = busy;
    this.send.setText(busy ? 'Stop' : 'Ask');
  }

  /** An estimate, from Claude's prices when this version was made. */
  price(dollars: number) {
    if (dollars < 0.01) return 'less than 1¢';
    return dollars < 1 ? `about ${Math.round(dollars * 100)}¢` : `about $${dollars.toFixed(2)}`;
  }

  drawSources(turn: HTMLElement, sources: Source[]) {
    if (!sources.length) return;
    const list = turn.createDiv('sh-sources');
    list.createEl('p', { cls: 'sh-soft', text: 'From your notes' });
    sources.forEach((s, i) => this.rowButton(list, `${i + 1}. ${s.title}`, '',
      (e) => this.app.workspace.openLinkText(linkTo(s.source), '', Keymap.isModEvent(e) || 'tab')));
  }

  /** Answers go in a folder of their own, so they never mix with your own notes. */
  async saveAnswer(question: string, text: string, sources: Source[]) {
    const folder = this.answersFolder();
    try {
      await this.folder(folder);
      const base = question.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim().slice(0, 80).trim() || 'Answer';
      let path = `${folder}/${base}.md`;
      for (let n = 2; this.app.vault.getAbstractFileByPath(path); n += 1) path = `${folder}/${base} ${n}.md`;
      await this.app.vault.create(path, [
        '---', 'type: answer', `date: ${moment().format('YYYY-MM-DD')}`, `question: ${JSON.stringify(question)}`, '---',
        `*Written by ${this.plugin.prefs.assistant} (Claude) from your notes.*`, '', text, '',
        ...(sources.length ? ['## Sources', ...sources.map((s, i) => `${i + 1}. [[${linkTo(s.source)}|${s.title.replace(/[[\]|]/g, ' ')}]]`), ''] : []),
      ].join('\n'));
      new Notice(`Saved to ${path}`);
      return true;
    } catch (e) {
      this.failed(e);
      return false;
    }
  }

  /* The bookshelf. Only topics with notes get a book. */

  drawShelf() {
    const filled = this.lib.topics.filter((t) => t.notes.length);
    const top = new Set(filled.length > MOST ? [...filled].sort((a, b) => b.notes.length - a.notes.length).slice(0, MOST) : filled);
    const groups = this.lib.groups
      .map((g) => ({ name: g.name, topics: g.topics.filter((t) => top.has(t)) }))
      .filter((g) => g.topics.length);
    const key = JSON.stringify(groups.map((g) => [g.name, g.topics.map((t) => [t.id, t.name, t.notes.length])]));
    const off = this.lib.topics.length - filled.length;
    const more = filled.length > MOST ? ` These are the ${MOST} with the most notes.`
      : off ? ` ${plural(off, 'topic')} will join the shelf once ${off === 1 ? 'it has' : 'they have'} notes.` : '';
    this.shelfNote.setText(filled.length
      ? `${plural(this.lib.notes.length, 'note')} on ${plural(filled.length, 'topic')}. Thicker books have more notes.${more}` : '');
    this.drawEmptyShelf(!filled.length);
    this.shelves = groups;
    if (key === this.shelfKey) {
      // Same books, but point them at the freshly read topics.
      const fresh = new Map(this.lib.topics.map((t) => [t.id, t]));
      this.books.forEach((b) => { b.topic = fresh.get(b.topic.id) || b.topic; });
      return;
    }
    this.shelfKey = key;
    if (this.shelf !== 'All' && !groups.some((g) => g.name === this.shelf)) this.shelf = null;
    this.tabs.empty();
    ['All', ...groups.map((g) => g.name)].forEach((name) => {
      this.button(this.tabs, name, () => { this.shelf = name; this.fillShelf(name); this.dropBooks(); }, 'sh-tab');
    });
    this.fillShelf(this.startShelf());
  }

  /** Says how to fill the shelf when there is nothing to put on it. */
  drawEmptyShelf(empty: boolean) {
    this.shelfEl.toggle(!empty);
    this.tabs.toggle(!empty);
    this.noBooks.empty();
    if (!empty) return;
    const { prefs: settings } = this.plugin;
    const hint = {
      tags: 'Each tag in your vault becomes a book. Tag a note, or use your folders instead.',
      folders: 'Each folder with notes in it becomes a book. Put a note in a folder, or use your tags instead.',
      notes: 'Each note in your topics folder becomes a book once other notes link to it.',
    }[settings.shelf];
    this.noBooks.createEl('p', { text: hint });
    const row = this.noBooks.createDiv('sh-row');
    if (settings.shelf !== 'notes') {
      const other = settings.shelf === 'tags' ? 'folders' : 'tags';
      this.button(row, `Use my ${other}`, () => { settings.shelf = other; void this.plugin.save(); }, 'sh-go');
    }
    this.button(row, 'Open settings', () => this.plugin.openSettings());
  }

  /** Until you pick a shelf, wide panes show every book and narrow ones show one group. */
  startShelf() {
    if (this.shelf) return this.shelf;
    return this.contentEl.clientWidth < 700 && this.shelves.length ? this.shelves[0].name : 'All';
  }

  onResize() {
    if (!this.shelves || this.contentEl.clientWidth === 0) return;
    const name = this.startShelf();
    if (name !== this.onShow) this.fillShelf(name);
    else if (!this.fitted) this.fitSpines();
  }

  fillShelf(shown: string) {
    this.onShow = shown;
    this.tabs.findAll('.sh-tab').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === shown)));
    this.shelfEl.empty();
    this.books = [];
    for (const g of this.shelves) {
      if (shown !== 'All' && g.name !== shown) continue;
      // The bookend stays with its first two books, so it never ends a shelf alone.
      const start = this.shelfEl.createDiv('sh-start');
      start.createDiv({ cls: 'sh-bookend', text: g.name });
      g.topics.forEach((t, i) => this.addBook(i < 2 ? start : this.shelfEl, t));
    }
    this.fitSpines();
    this.markBooks(this.query.value.trim().toLowerCase());
  }

  fitSpines() {
    if (!this.closed) this.fitted = fitBooks(this.books, () => this.fitSpines());
  }

  addBook(parent: HTMLElement, topic: Topic) {
    const book = { el: makeBook(parent, topic, this.books.length), topic };
    book.el.addEventListener('click', () => this.openBook(book.topic, book.el));
    this.books.push(book);
  }

  dropBooks() {
    this.shelfEl.removeClass('sh-drop');
    void this.shelfEl.offsetWidth; // restarts the animation
    this.shelfEl.addClass('sh-drop');
  }

  markBooks(q: string) {
    (this.books || []).forEach(({ el, topic }) => {
      const hit = Boolean(q) && topic.name.toLowerCase().includes(q);
      el.toggleClass('sh-hit', hit);
      el.toggleClass('sh-dim', Boolean(q) && !hit);
    });
  }

  openBook(topic: Topic, from?: HTMLElement) {
    if (this.closed) return;
    this.plugin.noteOpened(topic.id);
    void this.dialog.open(topic, from);
  }

  write(el: HTMLElement, markdown: string) {
    return MarkdownRenderer.render(this.app, markdown, el, '', this);
  }

  /* New notes. An existing note is opened, never overwritten. */

  async folder(path: string): Promise<TAbstractFile | null> {
    if (!this.app.vault.getAbstractFileByPath(path)) await this.app.vault.createFolder(path);
    return this.app.vault.getAbstractFileByPath(path);
  }

  async newBlank(evt: MouseEvent) {
    try {
      const folder = this.app.fileManager.getNewFileParent('').path;
      const at = (name: string) => normalizePath(`${folder}/${name}.md`);
      let path = at('Untitled');
      for (let n = 1; this.app.vault.getAbstractFileByPath(path); n += 1) path = at(`Untitled ${n}`);
      const file = await this.app.vault.create(path, '');
      const leaf = Keymap.isModEvent(evt) ? this.app.workspace.getLeaf('tab') : this.leaf;
      await leaf.openFile(file, { active: true, state: { mode: 'source' }, eState: { rename: 'all' } });
    } catch (e) {
      this.failed(e);
    }
  }

  failed(e: unknown) {
    console.error('Vault Home', e);
    new Notice(`The note could not be made: ${(e as Error).message}`);
  }
}
