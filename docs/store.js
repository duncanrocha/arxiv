// Everything you do on the page, kept in this browser as one record for each fact, with the time it last changed.
// A removed fact stays as null, so two copies (another tab, a backup, later another device) merge without bringing it back.
//   p|ID|vote 1 or -1    p|ID|saved 1    p|ID|read 1    p|ID|hidden 1    p|ID|note text    p|ID|in|FOLDER 1
//   folder|SLUG name     name|SLUG name  boost|SLUG phrase                  mute|SLUG phrase
//   name|SLUG~PROFILE "name~institution", a person matched to INSPIRE         pass|PROFILE 1, not to be suggested again
'use strict';
(() => {
const KEY = 'paper-list', OLD = 'paper-list-names';
const okKey = /^(?:p\|[\w.\-\/]{4,40}\|(?:vote|saved|read|hidden|note|in\|[^|]{1,90})|(?:folder|name|boost|mute|pass)\|[^|]{1,90})$/;
const okVal = v => v === null || v === 1 || v === -1 || (typeof v === 'string' && v.length <= 5000);
const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const S = { f: {}, p: {} };
let last = 0, works = true; const ears = [], tell = remote => { for (const f of ears) f(remote); };
const slug = s => Rank.words(s, true).join(' ').slice(0, 80) || String(s).toLowerCase().replace(/\|/g, ' ').trim().slice(0, 80);

function clean(d) {                    // take in only what fits, whatever the file or browser holds
  const out = { f: {}, p: {} }, top = Date.now() + 864e5;
  for (const [k, r] of Object.entries(d?.f || {})) if (okKey.test(k) && Array.isArray(r) && okVal(r[0]) && Number.isFinite(r[1])) out.f[k] = [r[0], Math.min(r[1], top)];
  for (const [id, m] of Object.entries(d?.p || {})) if (/^[\w.\-\/]{4,40}$/.test(id) && m && typeof m === 'object') {
    const q = { title: text(m.title, 1000), authors: (Array.isArray(m.authors) ? m.authors : []).slice(0, 60).map(a => text(a, 120)), cat: text(m.cat, 30), date: /^\d{4}-\d\d-\d\d$/.test(m.date) ? m.date : '' };
    if (m.more > 0) q.more = Math.floor(m.more); if (/^[a-z]{2,20}$/.test(m.topic)) q.topic = m.topic; if (m.abstract) q.abstract = text(m.abstract, 8000);
    if (q.title) out.p[id] = q;
  }
  return out;
}
const newer = (a, b) => !b || a[1] > b[1] || (a[1] === b[1] && JSON.stringify(a[0]) > JSON.stringify(b[0]));
function merge(d) {                    // the later change wins, fact by fact, in any order
  let n = 0;
  for (const [k, r] of Object.entries(d.f)) { last = Math.max(last, r[1]); if (newer(r, S.f[k])) { if (JSON.stringify(r[0]) !== JSON.stringify(S.f[k]?.[0] ?? null)) n++; S.f[k] = r; } }
  for (const [id, m] of Object.entries(d.p)) if (!S.p[id] || (m.abstract && !S.p[id].abstract)) S.p[id] = m;
  return n;
}
const read = () => { try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return { f: {}, p: {} }; } };
// One text for one state: sorted, one fact to a line, and only the papers that still carry a mark.
function tidy(d) {
  const f = Object.keys(d.f).sort(), live = new Set(); for (const k of f) if (d.f[k][0] !== null && k.startsWith('p|')) live.add(k.split('|')[1]);
  const line = (k, v) => JSON.stringify(k) + ':' + JSON.stringify(v), paper = m => ({ title: m.title, authors: m.authors, cat: m.cat, date: m.date, ...(m.more ? { more: m.more } : {}), ...(m.topic ? { topic: m.topic } : {}), ...(m.abstract ? { abstract: m.abstract } : {}) });
  return '{"kind":"paper-list","v":1,"f":{\n' + f.map(k => line(k, d.f[k])).join(',\n') + '\n},"p":{\n' + [...live].sort().filter(id => d.p[id]).map(id => line(id, paper(d.p[id]))).join(',\n') + '\n}}\n';
}
function save() {
  merge(read());                       // another tab may have written since
  try { localStorage.setItem(KEY, tidy(S)); works = true; } catch { works = false; }
  return works;
}
const get = k => S.f[k]?.[0] ?? null;
// Changes several facts at once and gives back a function that undoes them.
function set(changes, ...papers) {
  const before = {}; last = Math.max(Date.now(), last + 1);
  for (const p of papers) { const full = [changes[`p|${p.id}|vote`], changes[`p|${p.id}|saved`]].some(Boolean) || S.p[p.id]?.abstract, m = { title: p.title, authors: p.authors.slice(0, 30), cat: p.cat, date: p.date };
    const more = p.authors.length - m.authors.length + (p.more || 0); if (more) m.more = more; if (p.topic) m.topic = p.topic; if (full && p.abstract) m.abstract = p.abstract; if (!S.p[p.id] || m.abstract) S.p[p.id] = m; }
  for (const [k, v] of Object.entries(changes)) { before[k] = get(k); S.f[k] = [v, last]; }
  save(); tell(false);
  return () => { set(before); };
}
function group(kind) { return Object.entries(S.f).filter(([k, r]) => r[0] !== null && k.startsWith(kind + '|')).map(([k, r]) => ({ slug: k.slice(kind.length + 1), name: r[0], t: r[1] })).sort((a, b) => a.name.localeCompare(b.name)); }
function marks() {                     // everything about each paper, together
  const m = new Map();
  for (const [k, [v, t]] of Object.entries(S.f)) { if (v === null || !k.startsWith('p|')) continue; const [, id, what, folder] = k.split('|'); let x = m.get(id); if (!x) m.set(id, x = { id, folders: [], t: {} }); if (what === 'in') { if (get('folder|' + folder)) x.folders.push(folder); } else { x[what] = v; x.t[what] = t; } }
  return m;
}
const dump = () => { merge(read()); return tidy(S); };

merge(read());
if (!S.f['folder|to read']) S.f['folder|to read'] = ['To read', 1];
try { const v = JSON.parse(localStorage.getItem(OLD) || '[]'); if (Array.isArray(v)) for (const n of v) if (typeof n === 'string' && n.trim()) { const k = 'name|' + Rank.parts(n).join(' '); if (!S.f[k] && okKey.test(k)) S.f[k] = [n, 1]; } } catch { works = false; }
save();
addEventListener('storage', e => { if (e.key === KEY && merge(read())) tell(true); });
globalThis.Store = { get, set, group, marks, slug, dump, paper: id => S.p[id] && { id, ...S.p[id] }, load: (d, remote = false) => { const n = merge(clean(d)); save(); if (n) tell(remote); return n; }, tidy: d => tidy(clean(d)), onChange: f => { ears.push(f); }, get works() { return works; } };
})();
