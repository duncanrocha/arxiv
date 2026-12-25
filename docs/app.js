'use strict';
{
const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const okId = i => /^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})$/.test(i || '');
const link = (id, x) => { if (!okId(id)) return el('span', '', x); const a = el('a', '', x); a.href = 'https://arxiv.org/abs/' + id; return a; };
const box = t => { const b = el('div', 'empty'); b.append(el('p', '', t)); return b; };
const math = e => window.renderMathInElement?.(e, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\(', right: '\\)', display: false }], throwOnError: false });
let D = null, only = 'all', names = [], store = true;

// ---------- names ----------
const KEY = 'paper-list-names';
try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) names = v.filter(n => typeof n === 'string'); } catch { store = false; }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(names)); store = true; } catch { store = false; } return store; };
const parts = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/ø/gi, 'o').replace(/ł/gi, 'l').toLowerCase()
  .replace(/^([^,]+),\s*(.+)$/, '$2 $1').replace(/[.\-\u2010-\u2015]/g, ' ').replace(/[^\p{L}\p{N}' ]/gu, '').split(/\s+/).filter(Boolean);
// 2: the names agree. 1: they could agree (an initial, or a surname alone). 0: different.
function same(a, b) {
  const x = parts(a), y = parts(b);
  if (!x.length || !y.length || x.at(-1) !== y.at(-1)) return 0;
  if (x.length < 2 || y.length < 2) return 1;
  if (x[0] === y[0] && x[0].length > 1) { const m = x.slice(1, -1), k = y.slice(1, -1); return m.length && k.length && m[0][0] !== k[0][0] ? 0 : 2; }
  return (x[0].length === 1 || y[0].length === 1) && x[0][0] === y[0][0] ? 1 : 0;
}
const best = (n, p) => p.authors.reduce((m, a) => Math.max(m, same(n, a)), 0);

// ---------- one paper ----------
const day = d => { const [y, m, k] = d.split('-').map(Number); return new Date(y, m - 1, k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
function paper(p, n) {
  const li = el(n ? 'li' : 'div', 'paper' + (n ? '' : ' plain')); if (n) li.append(el('b', 'n', n));
  const d = el('div'), h = el('h3'), au = el('p', 'au'), co = p.collab || [];
  h.append(link(p.id, p.title));
  const cut = p.authors.length > 12 ? p.authors.filter((a, i) => i < 8 || co.includes(a) || names.some(f => same(f, a) === 2)) : p.authors;
  cut.forEach((a, i) => { if (i) au.append(', '); au.append(co.includes(a) || names.some(f => same(f, a) === 2) ? el('mark', '', a) : a); });
  const rest = p.authors.length - cut.length + (p.more || 0); if (rest) au.append(` and ${rest} more`);
  const meta = el('p', 'au', [p.cat, p.id, 'submitted ' + day(p.date)].join(', '));
  if (p.seen && p.seen === D.updated.slice(0, 10)) meta.append(', ', el('span', 'new', 'new today'));
  d.append(h, au, meta);
  if (p.tier) {
    const w = el('p'), near = D.mine.find(m => m.id ? p.near.includes(m.id) : p.near.includes(m.title));
    w.append(el('strong', '', 'Why it’s here: '));
    const bits = [];
    if (co.length) bits.push('by past co-author' + (co.length > 1 ? 's ' : ' ') + co.join(', '));
    if (p.tier !== 'coauthor' && p.terms.length) bits.push('shares ' + p.terms.map(t => '“' + t + '”').join(', ') + ' with your paper ');
    w.append(bits.join('; '));
    if (p.tier !== 'coauthor' && p.terms.length && near) w.append(link(near.id, near.title));
    w.append(`. Score ${Math.round(p.order * 100)}.`);
    d.append(w);
  }
  if (p.abstract) { const s = el('details'); s.append(el('summary', '', 'Abstract'), el('p', '', p.abstract)); d.append(s); }
  li.append(d); math(li); return li;
}

// ---------- the two views ----------
const T = [['close', 'Closest to your work'], ['related', 'Related to your work'], ['coauthor', 'More from past co-authors']];
const within = (p, days) => Date.parse(p.date) >= Date.parse(D.updated.slice(0, 10)) - days * 864e5;
function drawList() {
  $('f-all').setAttribute('aria-pressed', only === 'all'); $('f-co').setAttribute('aria-pressed', only === 'co');
  const cat = $('cat').value, span = +$('span').value;
  const ps = D.papers.filter(p => p.tier && within(p, span) && (!cat || p.cat === cat) && (only === 'all' || p.collab.length));
  const out = []; let n = 0;
  for (const [k, t] of T) {
    const g = ps.filter(p => p.tier === k).sort((a, b) => b.order - a.order); if (!g.length) continue;
    const ol = el('ol'); g.forEach(p => ol.append(paper(p, ++n))); out.push(el('h2', '', t), ol);
  }
  $('list').replaceChildren(...(n ? out : [box('No papers match these filters. Try a longer period.')]));
}
function drawNames() {
  $('t2').textContent = 'Names I follow' + (names.length ? ` (${names.length})` : ''); $('copy').hidden = $('save').hidden = !names.length;
  if (!names.length) return $('names').replaceChildren(box('Add a name above and their recent papers show up here. Past co-authors are already covered in your list.'));
  $('names').replaceChildren(...names.map(f => {
    const s = el('section', 'who'), h = el('div', 'head'), a = el('a', '', 'Search all of arXiv'), b = el('button', '', 'Remove');
    a.href = 'https://arxiv.org/search/?searchtype=author&order=-announced_date_first&query=' + encodeURIComponent('"' + f.replace(/"/g, '') + '"');
    b.setAttribute('aria-label', 'Remove ' + f);
    b.onclick = () => { const i = names.indexOf(f); names.splice(i, 1); keep(); draw(); say(`Removed ${f}.`, () => { names.splice(i, 0, f); keep(); draw(); say(`Following ${f} again.`); }); };
    h.append(el('h2', '', f), a, b); s.append(h);
    const ps = D.papers.map(p => [p, best(f, p)]).filter(x => x[1]).sort((x, y) => y[1] - x[1] || y[0].date.localeCompare(x[0].date));
    if (!ps.length) s.append(el('p', '', `No ${D.categories.join(' or ')} papers in the last ${D.days} days.`));
    for (const [p, m] of ps.slice(0, 20)) { const e = paper(p); if (m === 1) e.firstChild.append(el('p', 'soft', 'Matched by surname or initial only, so it could be someone else.')); s.append(e); }
    return s;
  }));
}
const draw = () => { if (D) { drawList(); drawNames(); } };
const say = (t, undo) => { const m = $('msg'); m.textContent = t; if (undo) { const b = el('button', '', 'Undo'); b.type = 'button'; b.onclick = undo; m.append(' ', b); } };
function follow(n) {
  n = n.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!parts(n).length) return 'Type a name first.';
  if (names.some(f => parts(f).join(' ') === parts(n).join(' '))) return `You already follow ${n}.`;
  names.push(n); names.sort((a, b) => a.localeCompare(b));
  return keep() ? `Following ${n}.` : `Following ${n} for now, but this browser won’t keep it after you close the page.`;
}
$('add').addEventListener('submit', e => { e.preventDefault(); const t = follow($('who').value); say(t); if (t.startsWith('Following')) $('who').value = ''; draw(); $('who').focus(); });
$('copy').onclick = async () => {
  const u = location.href.split('#')[0] + '#add-names=' + encodeURIComponent(names.join('|'));
  try { await navigator.clipboard.writeText(u); say('Link copied.'); } catch { say('Copy this link: ' + u); }
};
$('save').onclick = () => {
  const a = el('a'), u = URL.createObjectURL(new Blob([names.join('\n') + '\n'], { type: 'text/plain' }));
  a.href = u; a.download = 'names-i-follow.txt'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  say(`Exported ${names.length} name${names.length === 1 ? '' : 's'} to names-i-follow.txt.`);
};
$('load').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  let list; try { if (f.size > 1e5) throw 0; list = (await f.text()).replace(/^\uFEFF/, '').split(/\r?\n/).map(x => x.trim()).filter(Boolean); } catch { list = null; }
  $('file').value = '';
  if (!list || list.length > 500 || list.some(x => x.length > 80)) return say('That file doesn’t look like a list of names, so nothing was imported. It needs one name on each line.');
  const before = names.length; list.forEach(follow); draw();
  const n = names.length - before, more = list.length - n;
  say(`Imported ${n} name${n === 1 ? '' : 's'}.` + (more ? ` ${more} ${more === 1 ? 'was' : 'were'} already on your list or blank.` : '') + (store ? '' : ' This browser won’t keep them after you close the page.'));
};
$('f-all').onclick = () => { only = 'all'; drawList(); }; $('f-co').onclick = () => { only = 'co'; drawList(); };
$('cat').onchange = $('span').onchange = () => drawList();
function route() {
  if (location.hash.startsWith('#add-names=')) {
    let got = []; try { got = decodeURIComponent(location.hash.slice(11)).split('|').filter(Boolean).slice(0, 200); } catch {}
    history.replaceState(null, '', '#names');
    const b = el('button', 'main', `Add ${got.length} name${got.length === 1 ? '' : 's'}`); b.type = 'button';
    b.onclick = () => { got.forEach(follow); say('Names added.'); draw(); };
    if (got.length) { $('msg').textContent = 'This link holds: ' + got.join(', ') + '. '; $('msg').append(b); }
  }
  const n = location.hash === '#names'; $('v1').hidden = n; $('v2').hidden = !n; 
  for (const [i, on] of [['t1', !n], ['t2', n]]) on ? $(i).setAttribute('aria-current', 'page') : $(i).removeAttribute('aria-current');
}
addEventListener('hashchange', route); route();

fetch('data.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(d => {
  D = d;
  const t = new Date(d.updated), old = (Date.now() - t) / 864e5;
  $('stamp').textContent = 'Updated ' + t.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  if (old > 4) { $('warn').hidden = false; $('warn').textContent = `This list hasn’t updated for ${Math.floor(old)} days. The daily job on GitHub may have stopped: open the repository’s Actions tab and run it by hand.`; }
  else if (d.source === 'feed') { $('warn').hidden = false; $('warn').textContent = 'arXiv’s search was down at the last update, so this used its daily feed. The next run fills any gaps.'; }
  for (const c of [...new Set(d.papers.filter(p => p.tier).map(p => p.cat))].sort()) $('cat').append(new Option(c, c));
  $('mine').replaceChildren(...d.mine.map(p => { const l = el('li'); l.append(link(p.id, p.title)); math(l); return l; }));
  $('cos').replaceChildren(...d.coauthors.map(c => el('li', '', c)));
  draw();
}).catch(() => { $('stamp').textContent = 'Your list couldn’t be loaded'; $('list').replaceChildren(box('Reload the page to try again.')); });
}
