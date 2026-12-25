// Reads the vault: notes, topics, shelves and what the topic pages say.

import { getAllTags, normalizePath, TFile } from 'obsidian';
import type { Moment } from 'moment';
import type { App, CachedMetadata, TAbstractFile } from 'obsidian';
import { moment } from './moment';
import { readLog } from './upkeep';
import type { Ask, Change, Group, Note, PointGroup, Prefs, Topic } from './types';

// Cloth colors for the books.
const CLOTH = ['#3d5a73', '#6b4a63', '#8c3f37', '#8f621c', '#a34e31', '#4b4f73', '#4f6d58',
  '#93525f', '#646936', '#7d4a2c', '#2f6468', '#6f5a45', '#73456f'];
const EXCERPT = 420; // letters
const SOURCE = /\s*\(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\)/g;

/** Where the books on the shelf come from. */
export const SHELVES = {
  tags: 'Tags',
  folders: 'Folders',
  notes: 'Topic notes in one folder',
};

export const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const plain = (s: string) => s
  .replace(/\(\s*\[\[[^\]]*\]\][^)]*\)/g, '')
  .replace(/!\[\[[^\]]*\]\]/g, '')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/[*`=]{1,2}|~~/g, '')
  .trim();
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A folder or file path as typed in the settings, or '' for none. */
export const tidyPath = (path: string) => {
  const clean = normalizePath((path || '').trim());
  return clean === '/' ? '' : clean;
};
export const notePath = (path: string) => {
  const clean = tidyPath(path);
  return clean && !clean.endsWith('.md') ? `${clean}.md` : clean;
};
const list = (text: string) => (text || '').split(',').map((s) => s.trim()).filter(Boolean);
const within = (path: string, folder: string) => Boolean(folder) && path.startsWith(`${folder}/`);

/** True for a page in the topics folder, when that is where the books come from. */
export const isTopicPage = (settings: Prefs, path: string) => settings.shelf === 'notes' && Boolean(path) && path.endsWith('.md')
  && within(path, tidyPath(settings.topicsFolder));

const withoutProperties = (text: string) => text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');

/** Splits a topic page into its "##" parts. */
export function parts(text: string): Map<string, string[]> {
  const found = new Map<string, string[]>([['', []]]);
  let at = '';
  let fenced = false;
  for (const line of withoutProperties(text).split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const h = !fenced && line.match(/^## (.+)/);
    if (h) {
      at = h[1].trim();
      if (!found.has(at)) found.set(at, []);
    } else {
      found.get(at).push(line);
    }
  }
  return found;
}

/** "**Group**" lines and their "- " points. A point's source links are kept apart from its words. */
export function points(lines: string[]): PointGroup[] {
  const groups: { title: string; items: string[] }[] = [];
  let group: { title: string; items: string[] } | null = null;
  const open = (title: string) => {
    group = { title, items: [] };
    groups.push(group);
  };
  for (const line of lines) {
    const head = line.match(/^(?:\*\*([^*]+)\*\*|### (.+))\s*$/);
    if (head) {
      open((head[1] || head[2]).trim());
    } else if (/^- \s*\S/.test(line)) {
      if (!group) open('');
      group.items.push(line.slice(2));
    } else if (line.trim() && line.trim() !== '-') {
      if (!group) open('');
      if (/^\s/.test(line) && group.items.length) group.items[group.items.length - 1] += `\n${line}`;
      else group.items.push(line);
    }
  }
  return groups.filter((g) => g.items.length).map((g) => ({
    title: g.title,
    items: g.items.map((raw) => ({
      text: raw.replace(SOURCE, '').trim(),
      sources: [...raw.matchAll(SOURCE)].map((m) => ({ link: m[1], label: m[2] || m[1] })),
    })),
  }));
}

/** The words inside the page's "> [!summary]" box. */
function summaryOf(text: string) {
  const box = text.match(/^> \[!summary\][^\n]*\n((?:>[^\n]*(?:\n|$))*)/m);
  return box ? plain(box[1].replace(/^> ?/gm, '').replace(/\n/g, ' ')) : '';
}

/** The opening words of a note, without its properties, headings, code, tasks boxes and tags. */
function excerptOf(text: string) {
  const words = plain(withoutProperties(text)
    .replace(/```[\s\S]*?(?:```|$)/g, '')
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/<[^>\n]+>/g, '')
    .split('\n')
    .filter((l) => !/^\s*(#{1,6}\s|\||-{3,}\s*$|> ?\[!)/.test(l))
    .map((l) => l.replace(/^[\s>]*(?:[-*+]|\d+[.)])?\s*(?:\[.\]\s*)?/, '').replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, '$1').trim())
    .filter(Boolean)
    .join(' '));
  if (words.length <= EXCERPT) return words;
  return `${words.slice(0, EXCERPT).replace(/\s+\S*$/, '')}…`;
}

// What was found in each file, kept until the file changes. Reading hundreds of files again is slow on a phone.
const kept = new WeakMap<TFile, { mtime: number; size: number; found: Map<(text: string) => string, string> }>();

const titled = (name: string) => {
  const words = name.replace(/[-_]+/g, ' ').trim() || name;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function hash(text: string) {
  let n = 0;
  for (const c of text) n = (n * 31 + c.codePointAt(0)) % 9973;
  return n;
}

const text = (value: unknown): string => (Array.isArray(value) ? value.join(', ')
  : typeof value === 'string' || typeof value === 'number' ? String(value) : '');

export class Library {
  app: App;
  settings: Prefs;
  notes: Note[];
  topics: Topic[];
  hidden: Topic[];
  groups: Group[];
  ideas: string[];
  log: TFile | null;
  asks: Ask[];
  changes: Change[];

  constructor(app: App, settings: Prefs) {
    this.app = app;
    this.settings = settings;
  }

  async find(file: TFile, what: (text: string) => string) {
    const { mtime, size } = file.stat;
    let had = kept.get(file);
    if (!had || had.mtime !== mtime || had.size !== size) {
      had = { mtime, size, found: new Map() };
      kept.set(file, had);
    }
    if (!had.found.has(what)) had.found.set(what, what(await this.app.vault.cachedRead(file)));
    return had.found.get(what);
  }

  file(path: string): TFile | null {
    const f = path ? this.app.vault.getAbstractFileByPath(path) : null;
    return f instanceof TFile ? f : null;
  }

  excerpt(file: TFile) { return this.find(file, excerptOf); }

  async load() {
    const { settings } = this;
    const { vault } = this.app;
    const files = vault.getMarkdownFiles();
    const out = list(settings.leaveOut).map(tidyPath).filter(Boolean);
    const answers = tidyPath(settings.answersFolder);
    const own = [notePath(settings.thoughtsNote), notePath(settings.ideasNote), notePath(settings.logNote)];
    const isNote = ({ path }: TAbstractFile) => !own.includes(path) && !within(path, answers) && !isTopicPage(settings, path)
      && !out.some((f) => path === f || path === `${f}.md` || within(path, f));

    this.notes = files.filter(isNote).map((file) => this.readNote(file));
    this.topics = this.findTopics(files);
    for (const t of this.topics) {
      t.notes.sort((a, b) => +b.date - +a.date);
      t.notes.forEach((n) => n.topics.push(t));
    }
    this.group();
    const hidden = list(settings.hiddenTopics).map(slug);
    this.hidden = this.topics.filter((t) => hidden.includes(slug(t.name)) || hidden.includes(slug(t.id)));
    this.topics = this.topics.filter((t) => !this.hidden.includes(t));
    this.groups = this.groups.map((g) => ({ ...g, topics: g.topics.filter((t) => !this.hidden.includes(t)) }))
      .filter((g) => g.topics.length);
    await Promise.all([...this.topics, ...this.hidden].filter((t) => t.file).map(async (t) => { t.summary = await this.find(t.file, summaryOf); }));
    const ideas = this.file(notePath(settings.ideasNote));
    this.ideas = ideas ? (await vault.cachedRead(ideas)).split('\n')
      .filter((l) => /^[-*+] (?!\[[^ ]\] )\S/.test(l) && !l.includes('~~'))
      .map((l) => plain(l.slice(2).replace(/^\[ \] /, ''))).filter(Boolean) : [];
    this.log = this.file(notePath(settings.logNote));
    Object.assign(this, this.log ? readLog(await vault.cachedRead(this.log)) : { asks: [], changes: [] });
    return this;
  }

  /** A note's day is its `date` property, then a date in its name, then the day it was last changed. */
  readNote(file: TFile): Note {
    const cache: CachedMetadata = this.app.metadataCache.getFileCache(file) || {};
    const fm: Record<string, unknown> = cache.frontmatter || {};
    const [day] = text(fm.date).match(/^\d{4}-\d\d-\d\d/) || file.basename.match(/\b\d{4}-\d\d-\d\d\b/) || [''];
    const written = day ? moment(day, 'YYYY-MM-DD', true) : null;
    return {
      file,
      cache,
      title: text(fm.title) || file.basename,
      person: text(fm.author || fm.speaker),
      summary: text(fm.summary),
      date: written && written.isValid() ? written : moment(file.stat.mtime),
      topics: [],
    };
  }

  findTopics(files: TFile[]): Topic[] {
    const { settings } = this;
    const topics = new Map<string, Topic>();
    const add = (id: string, name: string, path: string[], file: TFile | null, note?: Note) => {
      const key = id.toLowerCase();
      if (!topics.has(key)) topics.set(key, { id, name, path, file, notes: [], summary: '' });
      if (note) topics.get(key).notes.push(note);
    };

    if (settings.shelf === 'folders') {
      for (const n of this.notes) {
        const { parent } = n.file;
        if (parent && !parent.isRoot()) add(parent.path, parent.name, parent.path.split('/'), null, n);
      }
    } else if (settings.shelf === 'notes') {
      const base = tidyPath(settings.topicsFolder);
      const bySlug = new Map<string, string>();
      for (const f of files) {
        if (!isTopicPage(settings, f.path)) continue;
        add(f.path, f.basename, f.path.slice(base.length + 1).replace(/\.md$/, '').split('/'), f);
        bySlug.set(slug(f.basename), f.path);
      }
      // A note belongs to a topic when it links to the topic's page or has a tag of the same name.
      for (const n of this.notes) {
        const pages = new Set(this.tags(n).map((tag) => bySlug.get(slug(tag.split('/').pop()))).filter(Boolean));
        for (const link of [...(n.cache.links || []), ...(n.cache.frontmatterLinks || [])]) {
          const target = this.app.metadataCache.getFirstLinkpathDest(link.link.split('#')[0], n.file.path);
          if (target && isTopicPage(settings, target.path)) pages.add(target.path);
        }
        pages.forEach((path) => topics.get(path.toLowerCase()).notes.push(n));
      }
    } else {
      for (const n of this.notes) {
        this.tags(n).forEach((tag) => add(`#${tag}`, titled(tag.split('/').pop()), tag.split('/'), null, n));
      }
    }
    return [...topics.values()];
  }

  /** The note's tags, each one once, without the "#". */
  tags(note: Note): string[] {
    const found = new Map((getAllTags(note.cache) || []).map((t) => [t.slice(1).toLowerCase(), t.slice(1)]));
    return [...found.values()];
  }

  /** "history/rome" stands on the History shelf. Topics without a parent share one shelf. */
  group() {
    const first = (t: Topic) => t.path[0].toLowerCase();
    const parents = new Map(this.topics.filter((t) => t.path.length > 1).map((t) => [first(t), t.path[0]]));
    const groups = new Map<string, Group>();
    for (const t of this.topics) {
      const parent = parents.get(first(t));
      const key = parent ? first(t) : '';
      const name = !parent ? ({ tags: 'Tags', folders: 'Folders' } as Record<string, string>)[this.settings.shelf] || 'Topics'
        : this.settings.shelf === 'tags' ? titled(parent) : parent;
      if (!groups.has(key)) groups.set(key, { id: key, name, topics: [] });
      groups.get(key).topics.push(t);
    }
    // The shared shelf goes last.
    this.groups = [...groups.values()].sort((a, b) => +!a.id - +!b.id || a.name.localeCompare(b.name));
    this.groups.forEach((g, i) => {
      g.topics.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      g.topics.forEach((t) => {
        t.group = g.name;
        t.cloth = CLOTH[(g.id ? i : hash(t.id)) % CLOTH.length];
      });
    });
  }

  detail(note: Note) {
    return [note.person, shortDate(note.date)].filter(Boolean).join(', ');
  }
}

export const shortDate = (date: Moment) => date.format(date.isSame(moment(), 'year') ? 'MMM D' : 'MMM D, YYYY');
