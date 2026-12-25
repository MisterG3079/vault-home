// The settings tab.

import {
  PluginSettingTab, requireApiVersion, SecretComponent, Setting,
} from 'obsidian';
import type { App, SettingDefinitionItem } from 'obsidian';
import { MODEL, MODELS } from './ask';
import { SHELVES } from './library';
import type VaultHome from './main';
import { FolderSuggest, PickModal } from './modals';
import type { Prefs, Shelf } from './types';

/** The settings of one kind, such as the ones that are text. */
type Keys<T> = { [K in keyof Prefs]: Prefs[K] extends T ? K : never }[keyof Prefs];

export const DEFAULTS: Prefs = {
  openOnStart: true,
  replaceNewTabs: false,
  shelf: 'tags',
  topicsFolder: 'Topics',
  topicPages: true,
  leaveOut: 'Templates, Upkeep',
  hiddenTopics: '',
  ideasNote: 'Study ideas.md',
  thoughtsNote: 'Quick thoughts.md',
  logNote: 'Upkeep/Log.md',
  assistantTab: true,
  assistant: 'Assistant',
  keyName: '',
  model: MODEL,
  answersFolder: 'Answers',
  pins: [],
};

/** One setting. `draw` adds its box, switch or buttons. */
interface Row {
  id?: string; // for names that may repeat
  name: string;
  desc?: string;
  draw: (row: Setting) => unknown;
  listed?: boolean; // false keeps it out of Obsidian's settings search
}

export class HomeSettings extends PluginSettingTab {
  plugin: VaultHome;

  constructor(app: App, plugin: VaultHome) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Obsidian 1.13 and later draws the settings from this, and can search them. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return this.groups().map(([heading, rows]) => ({
      type: 'group',
      heading,
      items: rows.map(({ id, name, desc, draw, listed }) => ({
        id, name, desc, searchable: listed !== false, render: (row) => { draw(row); },
      })),
    }));
  }

  /** Earlier versions of Obsidian call this instead. */
  display() {
    this.containerEl.empty();
    this.groups().forEach(([heading, rows]) => {
      if (heading) new Setting(this.containerEl).setName(heading).setHeading();
      rows.forEach(({ name, desc, draw }) => draw(new Setting(this.containerEl).setName(name).setDesc(desc || '')));
    });
  }

  /** Draws the settings again after a change that adds or removes some. */
  redraw() {
    if (requireApiVersion('1.13.0')) this.update();
    else this.display();
  }

  toggle(name: string, desc: string, key: Keys<boolean>, after?: () => void): Row {
    const { plugin } = this;
    return {
      name,
      desc,
      draw: (row) => row.addToggle((t) => t.setValue(plugin.prefs[key]).onChange(async (v) => {
        plugin.prefs[key] = v;
        await plugin.save();
        if (after) after();
      })),
    };
  }

  /** A text box. An empty box goes back to `empty`. */
  text(name: string, desc: string, key: Exclude<Keys<string>, 'shelf'>, { empty = '', folder = false } = {}): Row {
    const { plugin } = this;
    const set = (v: string) => {
      plugin.prefs[key] = v.trim() || empty;
      void plugin.save();
    };
    return {
      name,
      desc,
      draw: (row) => row.addText((t) => {
        t.setPlaceholder(DEFAULTS[key]).setValue(plugin.prefs[key]).onChange(set);
        if (folder) new FolderSuggest(this.app, t.inputEl, set);
      }),
    };
  }

  /** Every setting that applies right now, under its heading. */
  groups(): [string, Row[]][] {
    const { prefs } = this.plugin;
    return [
      ['', [
        this.toggle('Open home when Obsidian starts', '', 'openOnStart'),
        this.toggle('Show home in new tabs', 'Turn this off if another plugin fills your new tabs.', 'replaceNewTabs'),
      ]],
      ['Bookshelf', [
        this.shelf(),
        ...(prefs.shelf === 'notes' ? [
          this.text('Topics folder', 'Folders inside it become shelves.', 'topicsFolder', { empty: DEFAULTS.topicsFolder, folder: true }),
          this.toggle('Show topics as designed pages', 'Off shows the plain notes. The files are the same either way.', 'topicPages'),
        ] : []),
        this.text('Folders to leave out', 'Notes in these folders don’t count. Separate them with commas.', 'leaveOut'),
        this.text('Books to hide', 'Names of tags, folders or topics, separated by commas.', 'hiddenTopics'),
      ]],
      ['Notes it uses', [
        this.text('Study list', 'Home shows one item a day from the list in this note.', 'ideasNote', { empty: DEFAULTS.ideasNote }),
        this.text('Quick thoughts', 'Thoughts are added to this note. It is made when you save the first one.', 'thoughtsNote', { empty: DEFAULTS.thoughtsNote }),
        this.text('Log', 'If Claude keeps your vault up to date with scheduled tasks, its questions and changes are read from this note.', 'logNote', { empty: DEFAULTS.logNote }),
      ]],
      ['Assistant', [
        this.toggle('Show the assistant', 'It answers questions from your notes, using Claude.', 'assistantTab', () => this.redraw()),
        ...(prefs.assistantTab ? this.assistant() : []),
      ]],
      ['Pinned', this.pins()],
    ];
  }

  shelf(): Row {
    const { plugin } = this;
    return {
      name: 'Make books from',
      desc: {
        tags: 'Each tag is a book. A tag like #history/rome stands on the History shelf.',
        folders: 'Each folder with notes in it is a book.',
        notes: 'Each note in your topics folder is a book. It holds the notes that link to it or have a tag of the same name.',
      }[plugin.prefs.shelf],
      draw: (row) => row.addDropdown((d) => d
        .addOptions(SHELVES)
        .setValue(plugin.prefs.shelf)
        .onChange(async (v) => {
          plugin.prefs.shelf = v as Shelf;
          await plugin.save();
          this.redraw();
        })),
    };
  }

  assistant(): Row[] {
    const { plugin } = this;
    const { prefs } = plugin;
    return [
      {
        name: 'Claude API key',
        desc: 'Kept in Obsidian’s secret storage on this device, not in your vault. Anthropic charges your account for each question. '
          + 'Your question, the matching passages, and your topic names are sent to Anthropic when you ask.',
        draw: (row) => row.addComponent((box) => new SecretComponent(this.app, box)
          .setValue(prefs.keyName)
          .onChange((name) => { prefs.keyName = name || ''; void plugin.save(); })),
      },
      {
        name: 'Model',
        desc: 'Smarter models cost more per question.',
        draw: (row) => row.addDropdown((d) => {
          Object.entries(MODELS).forEach(([id, m]) => d.addOption(id, m.label));
          d.setValue(MODELS[prefs.model] ? prefs.model : MODEL).onChange((v) => { prefs.model = v; void plugin.save(); });
        }),
      },
      this.text('Name', 'What to call the assistant.', 'assistant', { empty: DEFAULTS.assistant }),
      this.text('Folder for saved answers', 'Answers you save go here, apart from your own notes.', 'answersFolder', { empty: DEFAULTS.answersFolder, folder: true }),
    ];
  }

  pins(): Row[] {
    const { plugin } = this;
    const { pins } = plugin.prefs;
    const changed = () => {
      void plugin.save();
      this.redraw();
    };
    return [
      {
        name: 'Notes and folders to keep at hand',
        desc: 'They stand above the bookshelf in your library.',
        draw: (row) => row.addButton((b) => b.setButtonText('Add a pin').onClick(() => {
          const items = this.app.vault.getAllLoadedFiles().filter((f) => f.path !== '/' && !pins.includes(f.path));
          new PickModal(this.app, 'Pin a note or folder', items, (f) => f.path, (f) => {
            pins.push(f.path);
            changed();
          }).open();
        })),
      },
      ...pins.map((path, i): Row => ({
        id: path,
        name: path.replace(/\.md$/, ''),
        desc: this.app.vault.getAbstractFileByPath(path) ? '' : 'Not found in this vault.',
        listed: false,
        draw: (row) => row
          .addExtraButton((b) => b.setIcon('arrow-up').setTooltip('Move up').setDisabled(i === 0).onClick(() => {
            [pins[i - 1], pins[i]] = [pins[i], pins[i - 1]];
            changed();
          }))
          .addExtraButton((b) => b.setIcon('x').setTooltip('Unpin').onClick(() => {
            pins.splice(i, 1);
            changed();
          })),
      })),
    ];
  }
}
