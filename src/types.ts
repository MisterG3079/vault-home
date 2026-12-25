// The shapes the parts of the plugin pass to each other, and the few places it touches that Obsidian's own types leave out.

import type { Moment } from 'moment';
import type { CachedMetadata, TFile } from 'obsidian';

export type Shelf = 'tags' | 'folders' | 'notes';

/** What is saved in data.json. */
export interface Prefs {
  openOnStart: boolean;
  replaceNewTabs: boolean;
  shelf: Shelf;
  topicsFolder: string;
  topicPages: boolean;
  leaveOut: string;
  hiddenTopics: string;
  ideasNote: string;
  thoughtsNote: string;
  logNote: string;
  assistantTab: boolean;
  assistant: string;
  keyName: string;
  model: string;
  answersFolder: string;
  pins: string[];
}

export interface Note {
  file: TFile;
  cache: CachedMetadata;
  title: string;
  person: string;
  summary: string;
  date: Moment;
  topics: Topic[];
}

/** One book. `file` is its page, when books come from topic notes. */
export interface Topic {
  id: string;
  name: string;
  path: string[];
  file: TFile | null;
  notes: Note[];
  summary: string;
  group?: string;
  cloth?: string;
}

export interface Group {
  id: string;
  name: string;
  topics: Topic[];
}

export interface Book {
  el: HTMLElement;
  topic: Topic;
}

export interface Point {
  text: string;
  sources: { link: string; label: string }[];
}

export interface PointGroup {
  title: string;
  items: Point[];
}

/** A question from the log. `lines` is how it was written there. */
export interface Ask {
  lines: string[];
  text: string;
  ticked: boolean;
  details: string[];
  options: string[];
  answer: string;
  done: { day: string; text: string } | null;
}

export interface Change {
  day: string;
  text: string;
}

/** A note an answer leaned on. */
export interface Source {
  source: string;
  title: string;
}

declare module 'obsidian' {
  interface App {
    commands: { executeCommandById(id: string): boolean };
    internalPlugins?: {
      getEnabledPluginById?(id: 'daily-notes'): { options?: { folder?: string; format?: string } } | null;
      getEnabledPluginById?(id: 'global-search'): { openGlobalSearch(query: string): void } | null;
    };
    setting?: { open(): void; openTabById(id: string): void };
  }
  interface WorkspaceLeaf {
    /** The topic page this tab shows as plain Markdown, because you asked to edit it. */
    shelfHomePlain?: string | null;
  }
}
