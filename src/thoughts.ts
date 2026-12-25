// Quick thoughts, kept in a plain note.

import { Notice, TFile } from 'obsidian';
import type { App } from 'obsidian';
import { notePath, plural } from './library';
import { moment } from './moment';
import type { Prefs } from './types';

const pathOf = (settings: Prefs) => notePath(settings.thoughtsNote) || 'Quick thoughts.md';

/** Changes a note, or starts it with the given opening lines. Says so if that fails. */
async function change(app: App, path: string, opening: string, edit: (text: string) => string) {
  try {
    const file = app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) {
      await app.vault.process(file, edit);
    } else {
      const folder = path.slice(0, Math.max(0, path.lastIndexOf('/')));
      if (folder && !app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
      await app.vault.create(path, edit(opening));
    }
    return true;
  } catch (e) {
    console.error('Vault Home', e);
    new Notice(`That could not be saved: ${(e as Error).message}`);
    return false;
  }
}

const atEnd = (text: string, line: string) => `${text.trim() ? `${text.trimEnd()}\n` : ''}${line}\n`;

/** Adds the thought as an open task, so ticking it off is up to you. */
export async function saveThought(app: App, settings: Prefs, text: string) {
  const lines = text.trim().split('\n').map((l) => l.trimEnd()).filter(Boolean);
  if (!lines.length) return false;
  const entry = [`- [ ] ${moment().format('YYYY-MM-DD HH:mm')}: ${lines[0]}`, ...lines.slice(1).map((l) => `    ${l}`)].join('\n');
  const saved = await change(app, pathOf(settings), '',
    (now) => (!now.trim() || /^- \[.\] /m.test(now) ? atEnd(now, entry) : `${now.trimEnd()}\n\n${entry}\n`));
  if (saved) new Notice('Thought saved.');
  return saved;
}

/** The thoughts note, and how many of its thoughts are not ticked off. */
export async function openThoughts(app: App, settings: Prefs): Promise<{ file: TFile | null; label: string }> {
  const file = app.vault.getAbstractFileByPath(pathOf(settings));
  if (!(file instanceof TFile)) return { file: null, label: '' };
  const count = ((await app.vault.cachedRead(file)).match(/^- \[ \] /gm) || []).length;
  return { file, label: count ? `${plural(count, 'quick thought')} to go through` : '' };
}
