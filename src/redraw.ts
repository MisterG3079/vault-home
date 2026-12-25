// Keeps a page current without wasting work. Every synced or edited note fires an event, so this waits
// until things settle and until the page can be seen.

import { debounce } from 'obsidian';
import type { ItemView } from 'obsidian';

export function keepCurrent(view: ItemView, draw: () => unknown) {
  let stale = false;
  const go = () => {
    if (!stale || !view.contentEl.offsetParent) return; // it is drawn when it shows again
    stale = false;
    draw();
  };
  const later = debounce(go, 1200, true);
  const changed = () => {
    stale = true;
    later();
  };
  const { metadataCache, vault, workspace } = view.app;
  view.registerEvent(metadataCache.on('changed', changed));
  view.registerEvent(metadataCache.on('resolved', changed));
  view.registerEvent(vault.on('delete', changed));
  view.registerEvent(vault.on('rename', changed));
  view.registerEvent(workspace.on('active-leaf-change', go));
  view.registerEvent(workspace.on('layout-change', go));
}
