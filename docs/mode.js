// Light, dark, or whatever the device uses. It runs before the page draws, so the wrong one never flashes.
// Each browser keeps its own choice. It isn't part of the backup or of syncing.
'use strict';
globalThis.Mode = (() => {
  const KEY = 'paper-list-mode', all = ['auto', 'light', 'dark'], bars = { light: '#fbf7ec', dark: '#14151a' };
  const get = () => { try { const m = localStorage.getItem(KEY); return all.includes(m) ? m : 'auto'; } catch { return 'auto'; } };
  const show = m => { document.documentElement.dataset.mode = m; for (const e of document.querySelectorAll('meta[name=theme-color]')) e.content = bars[m === 'auto' ? e.dataset.for : m]; };
  const set = m => { let kept = true; try { m === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, m); } catch { kept = false; } show(m); return kept; };
  show(get()); addEventListener('storage', e => { if (e.key === KEY || e.key === null) { show(get()); dispatchEvent(new Event('mode')); } });
  return { get, set };
})();
