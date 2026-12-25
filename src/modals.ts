// The dialogs.

import {
  AbstractInputSuggest, FuzzySuggestModal, Modal, Setting, TFolder,
} from 'obsidian';
import type { App } from 'obsidian';
import type VaultHome from './main';
import { saveThought } from './thoughts';

/** A box for a passing thought, for the command, the ribbon and obsidian://shelf-home links. */
export class ThoughtModal extends Modal {
  plugin: VaultHome;
  start?: string;

  constructor(plugin: VaultHome, start?: string) {
    super(plugin.app);
    this.plugin = plugin;
    this.start = start;
  }

  onOpen() {
    this.titleEl.setText('Quick thought');
    const box = this.contentEl.createEl('textarea', {
      cls: 'sh-thoughtbox', attr: { rows: 5, placeholder: 'A thought or a question', 'aria-label': 'Quick thought' },
    });
    box.value = this.start || '';
    const save = async () => {
      if (await saveThought(this.app, this.plugin.prefs, box.value)) this.close();
    };
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
    });
    new Setting(this.contentEl).addButton((b) => b.setButtonText('Save').setCta().onClick(save));
    window.setTimeout(() => box.focus(), 50);
  }

  onClose() {
    this.contentEl.empty();
  }
}

export class PickModal<T> extends FuzzySuggestModal<T> {
  items: T[];
  label: (item: T) => string;
  done: (item: T, evt: MouseEvent | KeyboardEvent) => unknown;

  constructor(app: App, hint: string, items: T[], label: (item: T) => string, done: (item: T, evt: MouseEvent | KeyboardEvent) => unknown) {
    super(app);
    this.items = items;
    this.label = label;
    this.done = done;
    this.setPlaceholder(hint);
  }

  getItems() { return this.items; }

  getItemText(item: T) { return this.label(item); }

  onChooseItem(item: T, evt: MouseEvent | KeyboardEvent) { this.done(item, evt); }
}

/** Suggests folders while you type in a settings box. */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
  input: HTMLInputElement;
  done: (path: string) => void;

  constructor(app: App, input: HTMLInputElement, done: (path: string) => void) {
    super(app, input);
    this.input = input;
    this.done = done;
  }

  getSuggestions(typed: string) {
    return this.app.vault.getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && f.path.toLowerCase().includes(typed.toLowerCase()));
  }

  renderSuggestion(folder: TFolder, el: HTMLElement) { el.setText(folder.path); }

  selectSuggestion(folder: TFolder) {
    this.input.value = folder.path;
    this.done(folder.path);
    this.close();
  }
}
