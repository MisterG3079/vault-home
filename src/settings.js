// The settings tab.

import {
  PluginSettingTab, SecretComponent, Setting,
} from 'obsidian';
import { MODEL, MODELS } from './ask';
import { SHELVES } from './library';
import { FolderSuggest, PickModal } from './modals';

export const DEFAULTS = {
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

export class HomeSettings extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  toggle(name, desc, key, after) {
    const { plugin } = this;
    return new Setting(this.containerEl).setName(name).setDesc(desc).addToggle((t) => t
      .setValue(plugin.prefs[key])
      .onChange(async (v) => {
        plugin.prefs[key] = v;
        await plugin.save();
        if (after) after();
      }));
  }

  /** A text box. An empty box goes back to `empty`. */
  text(name, desc, key, { empty = '', folder = false } = {}) {
    const { plugin } = this;
    const set = (v) => {
      plugin.prefs[key] = v.trim() || empty;
      plugin.save();
    };
    return new Setting(this.containerEl).setName(name).setDesc(desc).addText((t) => {
      t.setPlaceholder(DEFAULTS[key]).setValue(plugin.prefs[key]).onChange(set);
      if (folder) new FolderSuggest(this.app, t.inputEl, set);
    });
  }

  display() {
    const { containerEl: el, plugin } = this;
    const { prefs: settings } = plugin;
    el.empty();
    this.toggle('Open home when Obsidian starts', '', 'openOnStart');
    this.toggle('Show home in new tabs', 'Turn this off if another plugin fills your new tabs.', 'replaceNewTabs');

    new Setting(el).setName('Bookshelf').setHeading();
    new Setting(el).setName('Make books from').setDesc({
      tags: 'Each tag is a book. A tag like #history/rome stands on the History shelf.',
      folders: 'Each folder with notes in it is a book.',
      notes: 'Each note in your topics folder is a book. It holds the notes that link to it or have a tag of the same name.',
    }[settings.shelf]).addDropdown((d) => d
      .addOptions(SHELVES)
      .setValue(settings.shelf)
      .onChange(async (v) => {
        settings.shelf = v;
        await plugin.save();
        this.display();
      }));
    if (settings.shelf === 'notes') {
      this.text('Topics folder', 'Folders inside it become shelves.', 'topicsFolder', { empty: DEFAULTS.topicsFolder, folder: true });
      this.toggle('Show topics as designed pages', 'Off shows the plain notes. The files are the same either way.', 'topicPages');
    }
    this.text('Folders to leave out', 'Notes in these folders don’t count. Separate them with commas.', 'leaveOut');
    this.text('Books to hide', 'Names of tags, folders or topics, separated by commas.', 'hiddenTopics');

    new Setting(el).setName('Notes it uses').setHeading();
    this.text('Study list', 'Home shows one item a day from the list in this note.', 'ideasNote', { empty: DEFAULTS.ideasNote });
    this.text('Quick thoughts', 'Thoughts are added to this note. It is made when you save the first one.', 'thoughtsNote', { empty: DEFAULTS.thoughtsNote });
    this.text('Log', 'If Claude keeps your vault up to date with scheduled tasks, its questions and changes are read from this note.', 'logNote', { empty: DEFAULTS.logNote });

    new Setting(el).setName('Assistant').setHeading();
    this.toggle('Show the assistant', 'It answers questions from your notes, using Claude.', 'assistantTab', () => this.display());
    if (settings.assistantTab) this.assistant(el);

    new Setting(el).setName('Pinned').setHeading().addButton((b) => b.setButtonText('Add a pin').onClick(() => {
      const items = this.app.vault.getAllLoadedFiles().filter((f) => f.path !== '/' && !settings.pins.includes(f.path));
      new PickModal(this.app, 'Pin a note or folder', items, (f) => f.path, (f) => {
        settings.pins.push(f.path);
        plugin.save();
        this.display();
      }).open();
    }));
    settings.pins.forEach((path, i) => {
      const row = new Setting(el).setName(path.replace(/\.md$/, ''));
      if (!this.app.vault.getAbstractFileByPath(path)) row.setDesc('Not found in this vault.');
      row.addExtraButton((b) => b.setIcon('arrow-up').setTooltip('Move up').setDisabled(i === 0).onClick(() => {
        [settings.pins[i - 1], settings.pins[i]] = [settings.pins[i], settings.pins[i - 1]];
        plugin.save();
        this.display();
      }));
      row.addExtraButton((b) => b.setIcon('x').setTooltip('Unpin').onClick(() => {
        settings.pins.splice(i, 1);
        plugin.save();
        this.display();
      }));
    });
  }

  assistant(el) {
    const { prefs: settings } = this.plugin;
    new Setting(el).setName('Claude API key')
      .setDesc('Kept in Obsidian’s secret storage on this device, not in your vault. Anthropic charges your account for each question. '
        + 'Your question, the matching passages, and your topic names are sent to Anthropic when you ask.')
      .addComponent((box) => new SecretComponent(this.app, box)
        .setValue(settings.keyName)
        .onChange((name) => { settings.keyName = name || ''; this.plugin.save(); }));
    new Setting(el).setName('Model').setDesc('Smarter models cost more per question.').addDropdown((d) => {
      Object.entries(MODELS).forEach(([id, m]) => d.addOption(id, m.label));
      d.setValue(MODELS[settings.model] ? settings.model : MODEL).onChange((v) => { settings.model = v; this.plugin.save(); });
    });
    this.text('Name', 'What to call the assistant.', 'assistant', { empty: DEFAULTS.assistant });
    this.text('Folder for saved answers', 'Answers you save go here, apart from your own notes.', 'answersFolder', { empty: DEFAULTS.answersFolder, folder: true });
  }
}
