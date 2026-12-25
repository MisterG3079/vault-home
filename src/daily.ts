// Today's daily note. It follows the core Daily notes plugin, so there is nothing to set up twice.

import { Notice } from 'obsidian';
import type { App, WorkspaceLeaf } from 'obsidian';
import { notePath, tidyPath } from './library';
import { moment } from './moment';

const core = (app: App) => app.internalPlugins?.getEnabledPluginById?.('daily-notes');

/** Where today's note is, or would be. */
export function dailyPath(app: App) {
  const { folder = '', format = '' } = core(app)?.options || {};
  const base = tidyPath(folder);
  return notePath(`${base ? `${base}/` : ''}${moment().format(format || 'YYYY-MM-DD')}`);
}

/** Opens today's note. The core plugin makes a new one, so its template is used. */
export async function openDaily(app: App, leaf: WorkspaceLeaf) {
  const path = dailyPath(app);
  const file = app.vault.getFileByPath(path);
  if (file) {
    await leaf.openFile(file);
    return;
  }
  if (core(app)) {
    app.workspace.setActiveLeaf(leaf, { focus: true });
    app.commands.executeCommandById('daily-notes');
    return;
  }
  try {
    await leaf.openFile(await app.vault.create(path, ''));
  } catch (e) {
    console.error('Vault Home', e);
    new Notice(`Today’s note could not be made: ${(e as Error).message}`);
  }
}
