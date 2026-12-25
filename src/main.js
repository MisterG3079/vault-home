// Vault Home: a home screen for your vault.
// It writes to the vault only when you press something: a new note, a quick thought, a saved answer, an answer to a question,
// or a thought on a topic page. It goes online only when you ask the assistant a question, and then
// only to Claude's API.

import { debounce, moment, Plugin } from 'obsidian';
import { Finder } from './ask';
import { HomeView, VIEW } from './home';
import { isTopicPage } from './library';
import { ThoughtModal } from './modals';
import { DEFAULTS, HomeSettings } from './settings';
import { showTopicPages, TOPIC, TopicView } from './topic';

const OPENED = 'shelf-home-opened';

export default class VaultHome extends Plugin {
  async onload() {
    this.settings = { ...DEFAULTS, ...await this.loadData() };
    this.settings.pins = [...this.settings.pins];
    this.finder = new Finder(this.app);
    this.redraw = debounce(() => this.homes().forEach((view) => { void view.refresh(); }), 400, true);
    this.registerView(VIEW, (leaf) => new HomeView(leaf, this));
    this.registerView(TOPIC, (leaf) => new TopicView(leaf, this));
    this.register(showTopicPages(this));
    this.addRibbonIcon('library', 'Open home', () => this.show());
    this.addRibbonIcon('lightbulb', 'Quick thought', () => new ThoughtModal(this).open());
    this.addCommand({ id: 'open', name: 'Open home', callback: () => this.show() });
    this.addCommand({ id: 'thought', name: 'Quick thought', callback: () => new ThoughtModal(this).open() });
    this.addCommand({
      id: 'topic-page',
      name: 'Show this topic as a designed page',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        const leaf = this.app.workspace.getMostRecentLeaf();
        if (!isTopicPage(this.settings, file && file.path) || !leaf || leaf.view.getViewType() !== 'markdown') return false;
        if (!checking) void leaf.setViewState({ type: TOPIC, active: true, state: { file: file.path } });
        return true;
      },
    });
    // obsidian://shelf-home?thought=... fills the box in, but only you can save it.
    this.registerObsidianProtocolHandler('shelf-home', (data) => {
      if ('thought' in data) new ThoughtModal(this, data.thought === 'true' ? '' : data.thought).open();
      else void this.show();
    });
    this.addSettingTab(new HomeSettings(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.openOnStart) void this.show();
      this.registerEvent(this.app.workspace.on('layout-change', () => this.fillEmptyTabs()));
      this.registerEvent(this.app.workspace.on('file-open', (file) => {
        if (file && isTopicPage(this.settings, file.path)) this.noteOpened(file.path);
      }));
      this.registerEvent(this.app.vault.on('rename', (file, old) => { void this.movePins(file.path, old); }));
    });
  }

  homes() {
    return this.app.workspace.getLeavesOfType(VIEW).map((leaf) => leaf.view).filter((view) => view instanceof HomeView);
  }

  /** When each topic was last opened. Kept on this device only, so it never touches the vault. */
  opened() {
    return this.app.loadLocalStorage(OPENED) || {};
  }

  noteOpened(id) {
    this.app.saveLocalStorage(OPENED, { ...this.opened(), [id]: moment().format('YYYY-MM-DD') });
  }

  /** Opens home with a question typed in, ready to change or send. */
  async askAbout(name) {
    const view = await this.show();
    if (!(view instanceof HomeView)) return;
    if (!view.lib) await view.refresh();
    view.suggest(`What do my notes say about ${name}?`);
  }

  async show() {
    const { workspace } = this.app;
    const open = workspace.getLeavesOfType(VIEW)[0];
    if (open) {
      await workspace.revealLeaf(open);
      return open.view;
    }
    const empty = workspace.getLeavesOfType('empty')[0];
    const leaf = empty || workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW, active: true });
    await workspace.revealLeaf(leaf);
    return leaf.view;
  }

  fillEmptyTabs() {
    if (!this.settings.replaceNewTabs) return;
    this.app.workspace.getLeavesOfType('empty').forEach((leaf) => { void leaf.setViewState({ type: VIEW }); });
  }

  async movePins(path, old) {
    const pins = this.settings.pins.map((p) => (
      p === old ? path : p.startsWith(`${old}/`) ? path + p.slice(old.length) : p));
    if (pins.join('\n') === this.settings.pins.join('\n')) return;
    this.settings.pins = pins;
    await this.save();
  }

  async save() {
    await this.saveData(this.settings);
    this.redraw();
  }

  openSettings() {
    this.app.setting?.open();
    this.app.setting?.openTabById(this.manifest.id);
  }
}
