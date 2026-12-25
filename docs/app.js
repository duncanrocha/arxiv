'use strict';
{
const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (x, f, c) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
const okId = i => /^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})$/.test(i || '');
const link = (id, x) => { if (!okId(id)) return el('span', '', x); const a = el('a', '', x); a.href = 'https://arxiv.org/abs/' + id; return a; };
const box = t => { const b = el('div', 'empty'); b.append(el('p', '', t)); return b; };
const math = e => { window.renderMathInElement?.(e, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\(', right: '\\)', display: false }], throwOnError: false }); return e; };
const press = (b, on) => b.setAttribute('aria-pressed', !!on);
const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const { same, parts } = Rank;
let D = null, R = null, rows = [], at = new Map(), M = Store.marks(), names = [], topics = { boost: [], mute: [] }, tuned = false;
let only = 'all', topic = '', view = 'list', show = 'all', more = 40, now = null, past = [], dirty = new Set();
let opened = null, asked = false;             // the open paper, and whether you opened it or the page did
const wide = matchMedia('(min-width:960px)'), split = () => wide.matches && document.body.classList.contains('split');

// ---------- what you've marked, and the order that gives ----------
const mark = id => M.get(id) || { folders: [], t: {} };
let TR = null, CI = null;                       // the trends and the papers that cite you, once those tabs have been opened
const extra = new Map(), take = p => { const q = extra.get(p.id); if (!q || (p.abstract && !q.abstract)) extra.set(p.id, p); return p; };      // papers from outside the last 30 days
const citing = async () => { if (!CI) { const r = await fetch('citing.json', { cache: 'no-cache' }); if (!r.ok) throw r.status; const d = await r.json(); d.papers.forEach(p => take(p)); CI = d; } return CI; };
const known = id => { const a = at.get(id)?.p, b = Store.paper(id), c = extra.get(id); return a || (b && !b.abstract && c?.abstract ? c : b) || c; };
function refresh() {
  M = Store.marks(); names = Store.group('name').map(person); topics = { boost: Store.group('boost'), mute: Store.group('mute') };
  if (!R) return;
  const of = v => [...M.values()].filter(m => m.vote === v).map(m => known(m.id)).filter(Boolean);
  const q = { liked: of(1), disliked: of(-1), boost: topics.boost.map(t => t.name), mute: topics.mute.map(t => t.name) };
  tuned = Object.values(q).some(x => x.length);
  rows = R.rank(q); at = new Map(rows.map(r => [r.p.id, r]));
}
const onList = r => { const m = mark(r.p.id); return r.tier && !r.muted.length && !m.hidden && !m.saved; };      // saved papers live in Saved
// Runs a change, then says what it did to the list, with an undo.
function change(facts, text, papers = []) {
  const before = new Map([...at].map(([i, r]) => [i, r.order])), undo = Store.set(facts, ...papers.map(p => p.abstract ? p : { ...p, abstract: extra.get(p.id)?.abstract || '' })), ids = new Set(papers.map(p => p.id));
  let up = 0, down = 0; for (const r of rows) { const d = r.order - before.get(r.p.id); if (ids.has(r.p.id) || (!r.tier && d > -0.02)) continue; if (d > 0.02) up++; else if (d < -0.02) down++; }
  const moved = [up && `${count(up, 'paper')} moved up`, down && `${count(down, 'paper')} moved down`].filter(Boolean).join(', ');
  const back = () => { undo(); if (papers.length === 1 && opened && here !== 'one-by-one') open(papers[0].id); };
  say(text + (moved ? ` ${moved}.` : '') + (Store.works ? '' : ' This browser won’t keep it after you close the page.'), back);
  return undo;
}
let timer; function say(t, undo) {
  const m = $('toast'); clearTimeout(timer); m.hidden = false; m.replaceChildren(el('span', '', t));
  if (undo) m.append(btn('Undo', () => { undo(); say('Undone.'); }));
  m.append(btn('Close', () => { m.hidden = true; })); timer = setTimeout(() => { m.hidden = true; }, undo ? 12000 : 7000);
}

// ---------- one paper ----------
const day = d => { if (!d) return ''; const [y, m, k] = d.split('-').map(Number); return new Date(y, m - 1, k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(D && y !== +D.updated.slice(0, 4) ? { year: 'numeric' } : {}) }); };
const quote = t => '“' + t + '”';
function why(r) {
  const w = el('p'), bits = [], add = (...x) => bits.push(x); w.append(el('strong', '', 'Why it’s here: '));
  const ref = r.p.r, own = k => link(D.mine[k].id, D.mine[k].title), work = i => { const [who, year, title, id] = D.works[i], a = link(id, [who, year].filter(Boolean).join(' ')); a.title = title; return a; };
  if (ref?.to) add('cites your paper ', ...ref.to.flatMap((k, i) => i ? [' and ', own(k)] : [own(k)]));
  if (r.collab.length) add('by past co-author' + (r.collab.length > 1 ? 's ' : ' ') + r.collab.join(', '));
  const t = r.tier !== 'coauthor' && r.mine ? R.shared(r.p, r.mine, true) : [], l = r.near && r.how !== 'own' ? R.shared(r.p, r.near) : [];
  if (ref?.k !== undefined && D.mine[ref.k]) { const l = ref.w.filter(i => D.works[i]?.[0]).map(work); add(`cites ${ref.n} of the works that your paper `, own(ref.k), ' cites', ...(l.length ? [', such as ', ...l.flatMap((a, i) => i ? [i === l.length - 1 ? ' and ' : ', ', a] : [a])] : [])); }
  if (t.length && (r.how !== 'liked' || r.base >= Rank.RELATED)) r.mine === D.mine[ref?.k] ? add(`shares ${t.map(quote).join(', ')} with it too`) : add(`shares ${t.map(quote).join(', ')} with your paper `, link(r.mine.id, r.mine.title));
  if (l.length) add(`shares ${l.slice(0, bits.length ? 2 : 4).map(quote).join(', ')} with a paper you liked, `, link(r.near.id, r.near.title));
  if (r.up.length) add(`mentions ${r.up.map(quote).join(', ')}, which you boosted`);
  if (r.muted.length) add(`left out because it mentions ${r.muted.map(quote).join(', ')}, which you muted`);
  if (r.from) add('moved down because it’s close to a paper you disliked, ', link(r.from.id, r.from.title));
  bits.forEach((b, i) => { if (i) w.append('; '); w.append(...b); }); if (!bits.length) w.append('its words are close to yours');
  const s = Math.round(r.order * 100), b = Math.round(r.base * 100);
  w.append(`. Score ${s}` + (tuned && s !== b ? `, ${s > b ? 'up' : 'down'} from ${b} before your feedback.` : '.'));
  if (D.works && Object.keys(D.works).length && !ref) w.append(' INSPIRE doesn’t have its reference list yet, so this goes by words alone.');
  else if (ref && !ref.n && ref.of >= 15) w.append(` None of its ${ref.of} references are in your papers, so its score is lower.`);
  return w;
}
// ---------- topics ----------
const REST = { id: '', name: 'Everything else', color: '#d9d3c4' };
const topicOf = p => { const k = at.get(p.id)?.p.topic ?? p.topic, t = D?.topics?.find(x => x.id === k); return t ? { ...t, color: t.color || REST.color, own: !!t.color } : { ...REST, own: false }; };
const inkOn = c => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2); return 0.21 * r + 0.72 * g + 0.07 * b > 0.2 ? '#15151c' : '#ffffff'; };
const tint = (e, t) => { e.style.setProperty('--c', t.color); e.style.setProperty('--on', inkOn(t.color)); return e; };

// ---------- a paper in a list ----------
const agree = (f, a) => same(f, a) === 2 || parts(f).join(' ') === parts(a).join(' ');     // the second part is for authors listed by initials
const hot = (p, a) => { if ((at.get(p.id)?.collab || []).includes(a)) return true; const i = names.length ? p.authors.indexOf(a) : -1; return i >= 0 && names.some(f => isBy(f, p, i)); };
const known3 = p => p.authors.filter((a, i) => i < 3 || (hot(p, a) && i < 60)).slice(0, 8);
function row(p, o = {}) {
  const li = el('li', 'row'), a = el('a'), r = at.get(p.id), m = mark(p.id), t = topicOf(p), d = el('span', 'txt'), h = el('span', 'ti'), au = el('span', 'au'); li.dataset.id = p.id;
  const tile = tint(el('span', 'tile', o.tile ?? (r ? Math.round(r.order * 100) : '')), t); tile.title = t.name; tile.setAttribute('aria-hidden', 'true');
  if (o.n) h.append(el('b', '', o.n + '. ')); h.append(p.title);
  const cut = p.authors.length > 4 ? known3(p) : p.authors; cut.forEach((x, i) => { if (i) au.append(', '); au.append(hot(p, x) ? el('mark', '', x) : x); });
  const rest = p.authors.length - cut.length + (p.more || 0); if (rest) au.append(` and ${rest} more`);
  const tags = [r?.p.r?.to && here !== 'citing' && 'Cites you', p.seen && p.seen === D.updated.slice(0, 10) && 'New today', m.vote === 1 && 'Liked', m.vote === -1 && 'Disliked', m.saved && (here !== 'saved' ? (m.read ? 'Saved and read' : 'Saved') : m.read && !o.part && 'Read'), m.note && 'Has a note', o.note].filter(Boolean);
  d.append(h, au); if (o.keys && p.k?.length) { const w = el('span', 'kw'); p.k.forEach((k, i) => w.append(i ? ' ' : '', el('span', '', k))); d.append(w); } if (tags.length) d.append(el('span', 'tags', tags.join(', ')));
  a.append(tile, d, el('span', 'sr', `${t.name}${r ? ', score ' + Math.round(r.order * 100) : ''}`)); a.href = '#' + spot() + '/' + p.id;
  a.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); open(p.id, true, o.nest); });
  li.append(a); if (m.saved && here === 'saved') { const b = readBtn(p, m, true); li.append(b); } math(h); if (p.id === opened) a.setAttribute('aria-current', 'true'); return li;
}
const list = (ps, f = () => ({})) => { const u = el('ul', 'rows'); ps.forEach((p, i) => u.append(row(p, f(p, i)))); return u; };

// ---------- a paper, opened ----------
const all60 = new Set();                       // papers whose whole author list is showing
function people(p) {
  const s = el('div', 'people'), g = el('div', 'picks'), long = p.authors.length > 12 && !all60.has(p.id), show = long ? p.authors.filter((a, i) => i < 8 || hot(p, a)) : p.authors, co = at.get(p.id)?.collab || [];
  s.append(el('p', 'soft', `${p.authors.length > 1 ? 'Authors' : 'Author'}. Press a name to follow it.`)); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Follow an author');
  for (const a of show) {
    const i = p.authors.indexOf(a), on = names.filter(f => isBy(f, p, i)), b = btn('', () => {
      if (on.length) return change(Object.fromEntries(on.map(f => [f.k, null])), `Stopped following ${and([...new Set(on.map(f => f.name))])}.`);
      const me1 = { name: a, rec: p.a?.[i] || 0, inst: '' }, { n, c } = follow([me1]), k = D.papers.filter(q => level(me1, q) === 2).length; if (!n) return say(`${a} can’t be followed by name.`);
      change(c, `Following ${a}. ${count(k, 'paper')} in the last ${D.days} days, in Names.`);
    });
    b.append(el('span', 'sign', on.length ? '✓' : '+'), a); if (co.includes(a)) b.append(el('small', '', 'past co-author'));
    b.dataset.key = p.id + '|name|' + a; press(b, on.length); b.setAttribute('aria-label', (on.length ? 'Following ' : 'Follow ') + a + (co.includes(a) ? ', past co-author' : '')); g.append(b);
  }
  if (long) { const b = btn(`Show all ${p.authors.length}`, () => { all60.add(p.id); repaint(); }, 'plainly'); b.dataset.key = p.id + '|name|all'; g.append(b); }
  s.append(g); if (p.more) s.append(el('p', 'soft', `${p.more} more authors are listed on arXiv.`));
  return s;
}
function sheet(p, o = {}) {
  const r = at.get(p.id), m = mark(p.id), t = topicOf(p), h = tint(el('header', 'head'), t), top = el('p', 'kind'), ti = el(o.h || 'h2'), out = [];
  top.append(el('span', '', t.name)); if (r) top.append(el('span', '', `Score ${Math.round(r.order * 100)}`)); ti.append(link(p.id, p.title));
  const meta = el('p', '', [p.cat, p.id, p.date && 'submitted ' + day(p.date), p.seen && p.seen === D.updated.slice(0, 10) && 'new today'].filter(Boolean).join(', ')); h.append(top, ti, meta);
  const go = el('p', 'go'), a = link(p.id, 'Open on arXiv'), pdf = el('a', '', 'PDF'); go.append(a); if (okId(p.id)) { pdf.href = 'https://arxiv.org/pdf/' + p.id; go.append(pdf); } h.append(go); out.push(h); if (m.saved && o.act !== false) out.push(readBtn(p, m));
  const abs = el('p', 'abs', p.abstract || ''); out.push(abs); if (!p.abstract) { abs.textContent = 'Getting the abstract.'; abstract(p).then(t => { abs.textContent = t || 'The abstract couldn’t be loaded here. It’s on arXiv.'; math(abs); }); }
  if (r && (r.tier || r.muted.length)) { const w = why(r); w.className = 'why'; out.push(w); }
  else if (!r) out.push(el('p', 'soft', within(p, D.days) ? 'It isn’t on the list, because it’s outside the archives you read.' : `Older than ${D.days} days, so it’s no longer ranked.`));
  const cited = CI?.papers.find(c => c.id === p.id); if (cited && !r?.p.r?.to) { const w = el('p', 'why'); w.append(el('strong', '', 'Cites you: '), ...cited.to.flatMap((k, i) => [i ? '; ' : '', link(D.mine[k].id, D.mine[k].title)]), '.'); out.push(w); }
  out.push(people(p)); if (m.saved && o.act !== false) { const f = el('div', 'keep'); f.append(...shelf(p, m)); out.push(f); }
  out.push(o.act === false ? '' : alike(p)); return out.filter(Boolean).map(math);
}
const K = (p, what) => `p|${p.id}|${what}`;
function vote(p, v) {
  const on = mark(p.id).vote === v;
  if (v === 1) return change({ [K(p, 'vote')]: on ? null : 1 }, on ? 'Like removed.' : 'Liked.', [p]);
  // A disliked paper also leaves the list. It stays in the Hidden tab.
  return change({ [K(p, 'vote')]: on ? null : -1, [K(p, 'hidden')]: on ? null : 1 }, on ? 'Dislike removed.' : 'Disliked and moved to Hidden.', [p]);
}
const shelve = (p, on) => { if (on) shifted = p.id; return change({ [K(p, 'saved')]: on ? 1 : null, ...(on ? {} : { [K(p, 'read')]: null }) }, on ? 'Moved to Saved.' : 'Removed from Saved.', [p]); };
const hide = (p, on) => change({ [K(p, 'hidden')]: on ? 1 : null, ...(!on && mark(p.id).vote === -1 ? { [K(p, 'vote')]: null } : {}) }, on ? 'Moved to Hidden.' : mark(p.id).vote === -1 ? 'Brought back, and the dislike removed.' : 'Brought back.', [p]);
let shifted = null, slot = -1;                // the paper last saved, or moved between Not read and Read, and where it stood
const setRead = (p, on) => { shifted = p.id; change({ [K(p, 'read')]: on ? 1 : null }, on ? 'Moved to Read.' : 'Moved to Not read.'); };
function readBtn(p, m, inRow) {
  const b = btn('', () => {
    if (!inRow) return setRead(p, !m.read);
    const l = [...b.closest('ul').querySelectorAll('.tick')], i = l.indexOf(b), n = (l[i + 1] || l[i - 1])?.dataset.key; setRead(p, !m.read); ([...$('saved').querySelectorAll('.tick')].find(x => x.dataset.key === (view === 'list' ? n : b.dataset.key)))?.focus({ preventScroll: true });
  }, inRow ? 'tick' : 'readit');
  const s = svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' }); s.append(svg('circle', { cx: 12, cy: 12, r: 9 }), svg('path', { d: 'M8 12.3l2.7 2.7L16 9.6' })); b.append(s);
  b.dataset.key = p.id + '|read'; press(b, m.read); if (inRow) { b.title = m.read ? 'Read. Press to mark as not read' : 'Mark as read'; b.setAttribute('aria-label', 'Read: ' + p.title); } else b.append(m.read ? 'Read' : 'Mark as read', el('kbd', '', 'R'));
  return b;
}
function actions(p, m) {
  const a = el('div', 'acts'), put = (key, text, on, f, k) => { const b = btn(text, f); b.dataset.key = p.id + '|' + key; press(b, on); b.append(el('kbd', '', k)); b.setAttribute('aria-label', `${text}: ${p.title}`); a.append(b); };
  put('hide', m.hidden ? 'Bring back' : 'Hide', false, () => hide(p, !m.hidden), 'X'); a.lastChild.removeAttribute('aria-pressed');
  put('dislike', m.vote === -1 ? 'Disliked' : 'Dislike', m.vote === -1, () => vote(p, -1), 'D');
  put('save', m.saved ? 'Saved' : 'Save', m.saved, () => shelve(p, !m.saved), 'S');
  put('like', m.vote === 1 ? 'Liked' : 'Like', m.vote === 1, () => vote(p, 1), 'L');
  return a;
}
function shelf(p, m) {                       // folders and the note on a saved paper
  const f = el('div', 'picks folders'); f.setAttribute('role', 'group'); f.setAttribute('aria-label', 'Folders');
  for (const g of Store.group('folder')) { const on = m.folders.includes(g.slug), b = btn(g.name, () => change({ [K(p, 'in|' + g.slug)]: on ? null : 1 }, on ? `Taken out of ${g.name}.` : `Added to ${g.name}.`, [p])); press(b, on); b.dataset.key = p.id + '|in|' + g.slug; f.append(b); }
  const s = el('details', 'note'), t = el('textarea'); s.append(el('summary', '', m.note ? 'Note' : 'Add a note'), t); s.open = !!m.note; t.value = m.note || ''; t.rows = 3; t.maxLength = 4000; t.setAttribute('aria-label', 'Note on ' + p.title);
  let wait; const put = () => { clearTimeout(wait); const v = t.value.trim() || null; if (v !== (mark(p.id).note || null)) { quiet = true; Store.set({ [K(p, 'note')]: v }, p); quiet = false; if (!Store.works) say('This browser won’t keep the note after you close the page.'); } };
  t.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(put, 600); }); t.addEventListener('change', put);
  return [f, s];
}

// ---------- For you ----------
const T = [['close', 'Closest to your work'], ['related', 'Related to your work'], ['coauthor', 'More from past co-authors']];
const within = (p, days) => Date.parse(p.date) >= Date.parse(D.updated.slice(0, 10)) - days * 864e5;
const spread = () => { const cat = $('cat').value, span = +$('span').value; return rows.filter(r => onList(r) && within(r.p, span) && (!cat || r.p.cat === cat) && (only === 'all' || r.collab.length)); };
const kindOf = p => { const t = topicOf(p); return t.own ? t.id : '-'; }, chosen = () => spread().filter(r => !topic || kindOf(r.p) === topic);
function drawTopics() {
  const n = new Map(), all = spread(); for (const r of all) { const k = kindOf(r.p); n.set(k, (n.get(k) || 0) + 1); } if (topic && !n.has(topic)) topic = '';
  const one = (id, name, k, t) => { const b = btn(name, () => { topic = id; now = null; dirty.add('one-by-one'); drawList(); refilter(); $('topics').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }); b.append(el('span', 'num', k)); if (t) tint(b, t); press(b, topic === id); return b; };
  $('topics').replaceChildren(one('', 'All', all.length), ...(D.topics || []).filter(t => t.color && n.has(t.id)).sort((a, b) => n.get(b.id) - n.get(a.id)).map(t => one(t.id, t.name, n.get(t.id), t)), ...(n.has('-') ? [one('-', REST.name, n.get('-'), REST)] : []));
}
const queue = () => chosen().filter(r => { const m = mark(r.p.id); return !m.vote && !m.saved; });
function drawList() {
  drawTopics(); press($('f-co'), only === 'co');
  const rs = chosen(), out = [], left = queue().length; let n = 0;
  for (const [k, t] of T) { const g = rs.filter(r => r.tier === k); if (!g.length) continue; n += g.length; out.push(el('h2', '', t), list(g.map(r => r.p), () => ({ keys: true }))); }
  $('list').replaceChildren(...(n ? out : [box('Nothing left here. Try a longer period, or look in Saved and Hidden.')]));
  $('go').textContent = left ? `Review ${left} one at a time` : 'Nothing left to review'; $('go').disabled = !left;
  for (const kind of ['boost', 'mute']) $('l-' + kind).replaceChildren(...topics[kind].map(t => { const l = el('li'), b = btn('Remove', () => change({ [`${kind}|${t.slug}`]: null }, `Removed ${quote(t.name)}.`)); b.setAttribute('aria-label', `Remove ${t.name}`); l.append(el('span', '', `${t.name} (${rows.filter(r => (kind === 'boost' ? r.up : r.muted).includes(t.name)).length})`), b); return l; }));
  const k = [topics.boost.length && topics.boost.length + ' boosted', topics.mute.length && topics.mute.length + ' muted'].filter(Boolean).join(', '); $('tuned').textContent = k && ` (${k})`;
}
document.querySelectorAll('#tune form').forEach(f => f.addEventListener('submit', e => {
  e.preventDefault(); const kind = f.dataset.kind, i = $(kind), v = i.value.trim().replace(/\s+/g, ' '), s = v && Rank.words(v, true).join(' ');
  if (!s) return say('Type a word or phrase first.');
  if (Store.get(`${kind}|${s}`)) return say(`${quote(v)} is already there.`);
  const other = kind === 'boost' ? 'mute' : 'boost', hits = rows.filter(r => R.has(r.i, s)).length; i.value = '';
  change({ [`${kind}|${s}`]: v, ...(Store.get(`${other}|${s}`) ? { [`${other}|${s}`]: null } : {}) }, `${kind === 'boost' ? 'Boosted' : 'Muted'} ${quote(v)}. ${hits ? count(hits, 'recent paper mentions', 'recent papers mention') + ' it.' : 'No recent paper mentions it.'}`); i.focus();
}));

// ---------- one at a time ----------
function drawOne() {
  const q = queue(); if (now && !q.some(r => r.p.id === now) ) now = null; now ||= q[0]?.p.id || null;
  $('left').textContent = q.length ? count(q.length, 'paper') + ' left' : ''; $('back').disabled = !past.length;
  for (const b of $('keys').children) if (b.dataset.do !== 'undo') b.disabled = !now;
  $('one').dataset.id = now || ''; $('one').replaceChildren(...now ? sheet(at.get(now).p, { act: false }) : [box('You’ve been through all of these. A longer period on the list brings up more.')]);
}
function act(what) {
  if (what === 'undo') { const u = past.pop(); if (!u) return; now = u.id; u.undo(); say('Undone.'); return; }
  const p = now && at.get(now)?.p; if (!p) return; now = null;
  const f = { [K(p, 'hidden')]: 1 }, t = { skip: 'Skipped.', like: 'Liked.', save: 'Saved.', dislike: 'Disliked.' }[what];
  if (what === 'like') f[K(p, 'vote')] = 1; if (what === 'dislike') f[K(p, 'vote')] = -1; if (what === 'save') f[K(p, 'saved')] = 1;
  past.push({ id: p.id, undo: change(f, t, [p]) }); $('back').disabled = false; $('toast').querySelector('button')?.remove();   // Undo is on the page already
  scroller().scrollTo(0, 0);
}
$('keys').addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.do); });
addEventListener('keydown', e => {
  if ($('v5').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const w = { x: 'skip', l: 'like', s: 'save', d: 'dislike', u: 'undo' }[e.key.toLowerCase()]; if (w) { e.preventDefault(); act(w); }
});
$('go').onclick = () => { now = null; location.hash = '#one-by-one'; };

// ---------- Saved ----------
const saved = () => [...M.values()].filter(m => m.saved && known(m.id)).sort((a, b) => b.t.saved - a.t.saved || (a.id < b.id ? 1 : -1));
const picked = () => { const f = $('folder').value; return saved().filter(m => !f || (f === '-' ? !m.folders.length : m.folders.includes(f.slice(1)))); };
const folded = new Set();                     // the parts of Saved you've closed
function drawSaved() {
  const all = saved(), sel = $('folder'), was = sel.value, fs = Store.group('folder');
  sel.replaceChildren(new Option(`All saved (${all.length})`, ''), ...fs.map(f => new Option(`${f.name} (${all.filter(m => m.folders.includes(f.slug)).length})`, '/' + f.slug)), new Option(`Not in a folder (${all.filter(m => !m.folders.length).length})`, '-'));
  sel.value = [...sel.options].some(o => o.value === was) ? was : '';
  for (const v of ['list', 'groups', 'map']) press($('s-' + v), view === v);
  $('s-folder').hidden = view !== 'list'; $('s-tools').hidden = view !== 'list' || (!all.length && fs.length < 2); $('rename').hidden = $('drop').hidden = !sel.value.startsWith('/');
  const ps = picked(); $('bib').disabled = $('bib-copy').disabled = !ps.length;
  if (view === 'map') return drawMap(all);
  if (!all.length) return $('saved').replaceChildren(box('Press Save on any paper and it moves here from For you.'));
  if (view === 'groups') return drawGroups(all);
  if (!ps.length) return $('saved').replaceChildren(box('Nothing in this folder yet. Press its name on any saved paper to add it.'));
  const part = (key, title, l, none) => {
    const d = el('details', 'part'); d.open = !folded.has(key); d.append(el('summary', '', `${title} (${l.length})`), l.length ? list(l.map(m => known(m.id)), () => ({ part: true })) : el('p', 'soft lead', none));
    d.addEventListener('toggle', () => { if (d.open === !folded.has(key)) return; d.open ? folded.delete(key) : folded.add(key); if (!asked) settle(); else drawPane(); }); return d;
  };
  $('saved').replaceChildren(part('new', 'Not read', ps.filter(m => !m.read), 'You’ve read everything here.'), part('read', 'Read', ps.filter(m => m.read).sort((a, b) => b.t.read - a.t.read), 'Press the check beside a paper once you’ve read it.'));
}
for (const v of ['list', 'groups', 'map']) $('s-' + v).onclick = () => { view = v; history.pushState(null, '', v === 'list' ? '#saved' : '#' + v); dirty.add('saved'); route(); };
$('folder').onchange = () => { drawSaved(); refilter(); };
function folder(name) {                       // a name that isn't taken gets a new folder
  name = name.trim().replace(/\s+/g, ' ').slice(0, 60); if (!name) return { bad: 'Type a name for the folder first.' };
  if (Store.group('folder').some(f => f.name.toLowerCase() === name.toLowerCase())) return { bad: `You already have a folder called ${name}.` };
  let s = Store.slug(name), n = 2; const base = s; while (Store.get('folder|' + s)) s = `${base} ${n++}`; return { name, slug: s };
}
$('mk').addEventListener('submit', e => { e.preventDefault(); const f = folder($('mk-name').value); if (f.bad) return say(f.bad); $('mk-name').value = ''; change({ ['folder|' + f.slug]: f.name }, `Added the folder ${f.name}.`); });
$('rename').onclick = () => { const s = $('folder').value.slice(1), was = Store.get('folder|' + s), v = prompt('New name for this folder', was)?.trim().slice(0, 60); if (!v || v === was) return; if (Store.group('folder').some(f => f.slug !== s && f.name.toLowerCase() === v.toLowerCase())) return say(`You already have a folder called ${v}.`); change({ ['folder|' + s]: v }, `Renamed to ${v}.`); };
$('drop').onclick = () => { const s = $('folder').value.slice(1), n = Store.get('folder|' + s), f = { ['folder|' + s]: null }; for (const m of M.values()) if (m.folders.includes(s)) f[`p|${m.id}|in|${s}`] = null; change(f, `Deleted the folder ${n}. Its papers are still saved.`); };
function drawGroups(all) {
  const ps = all.map(m => known(m.id)), gs = R.groups(ps), used = new Set(gs.flatMap(g => g.papers.map(p => p.id))), out = [];
  if (!gs.length) return $('saved').replaceChildren(box('None of your saved papers are close enough to form a group yet. Save a few more on the same topic.'));
  for (const g of gs) {
    const title = g.terms.map((t, i) => i ? t : t[0].toUpperCase() + t.slice(1)).join(', ') || 'Group', s = el('section', 'who'), h = el('div', 'head');
    h.append(el('h2', '', title), btn(`Make a folder of these ${g.papers.length}`, () => { const f = folder(title.slice(0, 60)); if (f.bad) return say(f.bad); const c = { ['folder|' + f.slug]: f.name }; for (const p of g.papers) c[K(p, 'in|' + f.slug)] = 1; change(c, `Made the folder ${f.name}. You can rename it in the list.`, g.papers); }));
    s.append(h, list(g.papers)); out.push(s);
  }
  const rest = ps.filter(p => !used.has(p.id)); if (rest.length) { const s = el('section', 'who'); s.append(el('h2', '', 'Not close to any other'), list(rest)); out.push(s); }
  $('saved').replaceChildren(el('p', 'soft lead', 'Papers are grouped by the words they share.'), ...out);
}

// ---------- map ----------
const svg = (t, a = {}, x) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (x != null) e.textContent = x; return e; };
function drawMap(all) {
  const mine = R.mine.filter(m => m.title !== m.abstract), sv = all.map(m => known(m.id)), li = [...M.values()].filter(m => m.vote === 1 && !m.saved).map(m => known(m.id)).filter(Boolean);
  if (!sv.length && !li.length) return $('saved').replaceChildren(box('Save or like some papers and they show up here, placed next to the ones they resemble.'));
  const pts = [...sv.map(p => ({ p, kind: 'save' })), ...li.map(p => ({ p, kind: 'like' })), ...mine.map(p => ({ p, kind: 'own' }))];
  const W = Math.max(300, $('v2').clientWidth || 880), H = W < 560 ? Math.round(W * 1.15) : Math.min(560, Math.round(W * 0.62)), pad = 30;
  const lay = R.layout(pts.map(q => q.kind === 'own' ? R.own[R.mine.indexOf(q.p)] : R.vector(q.p))); let P = lay.places; if (H > W) P = P.map(([x, y]) => [y, x]);
  const lo = k => Math.min(...P.map(a => a[k])), hi = k => Math.max(...P.map(a => a[k])), fx = (W - 2 * pad - (W < 560 ? 0 : 110)) / ((hi(0) - lo(0)) || 1), fy = (H - 2 * pad - 14) / ((hi(1) - lo(1)) || 1), zx = Math.min(fx, fy * 1.7), zy = Math.min(fy, fx * 1.7), cx = (lo(0) + hi(0)) / 2, cy = (lo(1) + hi(1)) / 2;
  P = P.map(([x, y]) => [W / 2 + (x - cx) * zx, H / 2 + 7 + (y - cy) * zy]);
  for (let k = 0; k < 60; k++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {     // keep the dots from covering each other
    let dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], r = Math.hypot(dx, dy); if (r >= 30) continue; if (!r) { dx = 1; dy = j % 3 - 1; r = Math.hypot(dx, dy); } const m = (30 - r) / 2 / r;
    P[i] = [P[i][0] - dx * m, P[i][1] - dy * m]; P[j] = [P[j][0] + dx * m, P[j][1] + dy * m]; }
  P = P.map(([x, y]) => [Math.min(W - 14, Math.max(14, x)), Math.min(H - 14, Math.max(28, y))]);
  const wrap = el('div', 'map'), g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': 'Map of your papers. Similar papers sit close together. The numbered list follows.' }), tip = el('div', 'tip'); tip.hidden = true;
  const where = new Map(pts.map((q, i) => [q.p.id || q.p, P[i]])), taken = P.map(([x, y]) => [x - 13, y - 13, x + 13, y + 13]);
  const labels = []; for (const c of R.groups([...sv, ...li])) {
    const t = c.terms.slice(0, 2).join(', '); if (!t) continue; const q = c.papers.map(p => where.get(p.id)), w = t.length * 8 + 6, mx = q.reduce((s, a) => s + a[0], 0) / q.length;
    const my = q.reduce((s, a) => s + a[1], 0) / q.length, at = []; for (let d = 0; d < 130; d += 13) for (const e of [0, -30, 30, -70, 70]) at.push([mx + e, my - d], [mx + e, my + d]);
    for (const [x0, y] of at) { const x = Math.min(W - w / 2 - 4, Math.max(w / 2 + 4, x0)), b = [x - w / 2, y - 13, x + w / 2, y + 4]; if (b[1] < 0 || b[3] > H || taken.some(k => b[0] < k[2] && b[2] > k[0] && b[1] < k[3] && b[3] > k[1])) continue; taken.push(b); labels.push(svg('text', { x, y, class: 'topic', 'text-anchor': 'middle' }, t)); break; }
  }
  const greek = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Lambda: 'Λ', times: '×', to: '→' };
  const short = t => { t = t.replace(/\\([A-Za-z]+)/g, (m, w) => greek[w] || ' ').replace(/\\[()]|[${}_^]/g, '').replace(/\s+/g, ' '); if (t.length <= 26) return t; const c = t.slice(0, 26), k = c.lastIndexOf(' '); return c.slice(0, k > 12 ? k : 26) + '…'; };
  if (W >= 560) pts.forEach((q, i) => {                       // short titles, where there is room
    const t = short(q.p.title), w = t.length * 6.5 + 4, [x, y] = P[i];
    for (const [a, b, c] of [['start', x + 16, y + 4], ['end', x - 16, y + 4], ['middle', x, y + 26], ['middle', x, y - 17]]) { const l = a === 'start' ? b : a === 'end' ? b - w : b - w / 2, k = [l, c - 11, l + w, c + 4]; if (k[0] < 4 || k[2] > W - 4 || k[1] < 4 || k[3] > H - 2 || taken.some((m, j) => j !== i && k[0] < m[2] && k[2] > m[0] && k[1] < m[3] && k[3] > m[1])) continue; taken.push(k); labels.push(svg('text', { x: b, y: c, class: 'name', 'text-anchor': a }, t)); break; }
  });
  for (const [i, j] of lay.ties) g.append(svg('line', { x1: P[i][0], y1: P[i][1], x2: P[j][0], y2: P[j][1], class: 'tie' }));
  const key = el('ul', 'rows key'); let n = 0;
  pts.forEach((q, i) => {
    const [x, y] = P[i], e = svg('g', { class: 'dot ' + q.kind, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, tabindex: 0, role: 'button', 'aria-label': `${q.kind === 'own' ? 'Your paper' : q.kind === 'save' ? 'Saved' : 'Liked'}: ${q.p.title}` });
    e.append(svg('circle', { r: 20, class: 'hit' }), q.kind === 'own' ? svg('path', { d: 'M0-9 9 0 0 9-9 0Z' }) : svg('circle', { r: 12 })); let line;
    if (q.kind !== 'own') { e.append(svg('text', { y: 4.5, 'text-anchor': 'middle' }, ++n)); line = row(q.p, { n }); key.append(line); }
    const on = () => { tip.hidden = false; tip.replaceChildren(math(el('strong', '', q.p.title)), el('span', '', q.kind === 'own' ? 'Your paper' : (q.p.authors[0] || '') + (q.p.authors.length > 1 ? ' and others' : ''))); const k = g.clientWidth / W || 1, w = Math.min(280, W - 16); tip.style.width = w + 'px'; tip.style.left = Math.min(W * k - w - 4, Math.max(4, x * k - w / 2)) + 'px'; const above = y > H / 2; tip.style.top = above ? '' : (y + 20) * k + 'px'; tip.style.bottom = above ? (H - y + 20) * k + 'px' : ''; }, off = () => { tip.hidden = true; };
    e.addEventListener('pointerenter', on); e.addEventListener('pointerleave', off); e.addEventListener('focus', on); e.addEventListener('blur', off);
    const go = () => { if (line) open(q.p.id, true); else on(); }; e.addEventListener('click', go); e.addEventListener('keydown', k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); go(); } });
    g.append(e);
  });
  g.append(...labels);
  const legend = el('p', 'soft legend'), sw = (k, t) => { const s = svg('svg', { width: 20, height: 20, viewBox: '-10 -10 20 20', class: 'dot ' + k, 'aria-hidden': 'true' }); s.append(k === 'own' ? svg('path', { d: 'M0-8 8 0 0 8-8 0Z' }) : svg('circle', { r: 8 })); const x = el('span'); x.append(s, t); return x; };
  if (sv.length) legend.append(sw('save', 'Saved')); if (li.length) legend.append(sw('like', 'Liked, not saved')); legend.append(sw('own', 'Your own papers'));
  wrap.append(g, tip); $('saved').replaceChildren(el('p', 'soft lead', 'Lines join the papers that share the most. Press a number to open that paper.'), legend, wrap, key);
}
let width = innerWidth; addEventListener('resize', () => { if (D && innerWidth !== width) { width = innerWidth; if (view === 'map') { dirty.add('saved'); paint(); } if (here === 'trends') { dirty.add('trends'); paint(); } } });

// ---------- BibTeX ----------
function bibtex(ps) {
  const used = new Set(), ascii = s => s.normalize('NFD').replace(/[^\x20-\x7e]/g, ''), tex = s => s.replace(/(\$[^$]*\$)|(?<!\\)([&%#])/g, (m, a, b) => a || '\\' + b);
  const small = new Set('a an the on in of for to from and with at by new is are as'.split(' '));
  return ps.map(p => {
    const id = p.id.replace(/^.*\//, ''), year = p.date?.slice(0, 4) || (+id.slice(0, 2) > 90 ? '19' : '20') + id.slice(0, 2), sur = ascii(p.authors[0] || 'anon').toLowerCase().split(/[\s-]+/).at(-1).replace(/[^a-z]/g, '') || 'anon';
    const word = (ascii(p.title.replace(/\$[^$]*\$/g, ' ')).toLowerCase().match(/[a-z]{2,}/g) || []).find(w => !small.has(w)) || ''; let key = sur + year + word, n = 98; const base = key; while (used.has(key)) key = base + String.fromCharCode(n++); used.add(key);
    return `@misc{${key},\n  title = {{${tex(p.title)}}},\n  author = {${p.authors.map(tex).join(' and ')}${p.more ? ' and others' : ''}},\n  year = {${year}},\n  eprint = {${p.id}},\n  archivePrefix = {arXiv},\n  primaryClass = {${p.cat}},\n  url = {https://arxiv.org/abs/${p.id}}\n}\n`;
  }).join('\n');
}
function download(name, body, type) { const a = el('a'), u = URL.createObjectURL(new Blob([body], { type })); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
const cite = () => picked().map(m => known(m.id));
$('bib').onclick = () => { const ps = cite(), f = $('folder').value.startsWith('/') ? $('folder').value.slice(1).replace(/[^a-z0-9]+/g, '-') : 'saved-papers'; download(f + '.bib', bibtex(ps), 'text/plain'); say(`Downloaded ${count(ps.length, 'reference')} to ${f}.bib.`); };
$('bib-copy').onclick = async () => { const ps = cite(); try { await navigator.clipboard.writeText(bibtex(ps)); say(`Copied ${count(ps.length, 'reference')}.`); } catch { say('This browser didn’t allow copying. Download the file instead.'); } };

// ---------- names ----------
// A name you follow is kept as name|SLUG with the name as its value, or, once you pick the person INSPIRE knows, as name|SLUG~PROFILE with "name~institution".
const person = ({ slug, name }) => { const [n, inst = ''] = name.split('~'), m = /~(\d{1,9})$/.exec(slug); return { k: 'name|' + slug, name: n.trim(), inst, rec: m ? +m[1] : 0 }; };
const isBy = (f, p, i) => f.rec && p.a?.[i] ? p.a[i] === f.rec : agree(f.name, p.authors[i]);
const best = (n, p) => p.authors.reduce((m, a) => Math.max(m, same(n, a)), 0);
const level = (f, p) => p.authors.some((_, i) => isBy(f, p, i)) ? 2 : f.rec ? 0 : best(f.name, p);      // 2: theirs. 1: could be. 0: not
const flat = n => parts(n).join(' ');
function follow(list) {                       // adds people, given as names or as { name, rec, inst }. Gives back how many were new
  const c = {}, got = [];
  for (let x of list) {
    if (typeof x === 'string') { const [name, rec, inst] = x.split('~'); x = { name, rec: /^\d{1,9}$/.test(rec) ? +rec : 0, inst }; }
    const name = x.name.replace(/[~|]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 80), slug = flat(name).slice(0, 75), k = 'name|' + slug + (x.rec ? '~' + x.rec : '');
    if (!slug || Store.get(k) || c[k] || names.some(f => x.rec ? f.rec === x.rec : flat(f.name) === slug)) continue;
    for (const f of names) if (x.rec && !f.rec && agree(f.name, name)) c[f.k] = null;        // the same person, now with a profile
    c[k] = name + (x.rec && x.inst ? '~' + x.inst.replace(/[~|]/g, ' ').slice(0, 80) : ''); got.push(name);
  }
  return { n: got.length, c, got };
}

// Finding a person: first among the authors of the last 30 days and your co-authors, then on INSPIRE.
let folk = null; const askedFor = new Map();
function everyone() {
  if (folk) return folk; folk = new Map();
  const add = (name, rec, x) => { const k = rec || flat(name); if (!k) return; const q = folk.get(k); if (q) { q.n += x.n || 0; q.co = q.co || x.co; } else folk.set(k, { name, rec, inst: '', cats: [], n: x.n || 0, co: x.co || 0 }); };
  for (const [n, rec, k] of D.co || []) add(n, rec, { co: k }); for (const p of D.papers) p.authors.forEach((a, i) => { if (!/collaboration/i.test(a)) add(a, p.a?.[i] || 0, { n: 1 }); });
  return folk;
}
const fits = (typed, name) => { const h = parts(name); return parts(typed).every(x => { const i = h.findIndex(y => y.startsWith(x)); if (i >= 0) h[i] = ''; return i >= 0; }); };
async function onInspire(typed) {
  const k = flat(typed); if (askedFor.has(k)) return askedFor.get(k);
  const words = typed.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), hs = (await ask('authors?size=25&fields=name,positions,arxiv_categories,control_number&q=' + encodeURIComponent(words + '*'))).hits.hits;
  const l = hs.map(h => h.metadata).filter(m => m?.control_number).map(m => ({ name: tidyText(m.name?.preferred_name || turn(m.name?.value || '')), rec: +m.control_number, inst: tidyText((m.positions?.find(x => x.current) || m.positions?.[0])?.institution).replace(/ \(main\)$/, '').replace(/^Unlisted.*/, ''), cats: m.arxiv_categories || [], n: 0, co: 0 })).filter(x => x.name);
  askedFor.set(k, l); return l;
}
function people4(typed, far = []) {           // the closest people to what was typed, best first
  const all = new Map(); for (const [k, x] of everyone()) if (fits(typed, x.name)) all.set(k, { ...x });
  for (const x of far) if (fits(typed, x.name)) { const q = all.get(x.rec); if (q) { q.inst = x.inst; q.cats = x.cats; q.name = x.name; } else all.set(x.rec, { ...x }); }
  const known1 = new Set([...all.values()].filter(x => x.rec).map(x => flat(x.name)));
  const good = x => (flat(x.name) === flat(typed) ? 5 : 0) + (x.co ? 4 : 0) + (x.n ? 3 + Math.min(1, x.n / 8) : 0) + (x.cats.some(c => c.startsWith('hep')) ? 2 : 0) + (x.inst ? 1 : 0);
  const l = [...all.values()].filter(x => x.rec || !known1.has(flat(x.name))).map(x => [good(x), x]).sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)), some = l.filter(x => x[0] > 0);
  return (some.length > 2 ? some : l).slice(0, 8).map(x => x[1]);
}
const about = x => [x.inst, x.cats?.length && x.cats.slice(0, 3).join(', '), x.co && 'past co-author', x.n && count(x.n, 'new paper')].filter(Boolean).join(', ');
let options = [], mark1 = -1, wait1, turn1 = 0;
function offer(l, note = '') {
  options = l; mark1 = -1; const u = $('found'), i = $('who');
  u.replaceChildren(...l.map((x, k) => { const li = el('li', 'opt'), on = names.some(f => x.rec ? f.rec === x.rec : flat(f.name) === flat(x.name)); li.id = 'opt' + k; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false'); li.append(el('b', '', x.name), el('span', 'soft', [on && 'following', about(x) || (x.rec ? 'no details on INSPIRE' : '')].filter(Boolean).join(', '))); li.onpointerdown = e => e.preventDefault(); li.onclick = () => pickOne(x); return li; }));
  u.hidden = !l.length; i.setAttribute('aria-expanded', !!l.length); i.removeAttribute('aria-activedescendant'); $('msg').textContent = note;
}
function pickOne(x) {
  const { n, c } = follow([x]); if (!n) { offer([]); return say(`You already follow ${x.name}.`); }
  $('who').value = ''; turn1++; offer([]); whom = 'name|' + flat(x.name).slice(0, 75) + (x.rec ? '~' + x.rec : ''); change(c, `Following ${x.name}${x.inst ? ', ' + x.inst : ''}.`); $('who').focus();
}
async function lookUp(typed) {                // shows what's known here at once, and INSPIRE's answer when it comes
  const t = ++turn1; if (flat(typed).length < 3) { offer([]); return []; }
  offer(people4(typed), askedFor.has(flat(typed)) ? '' : 'Looking on INSPIRE.');
  try { const far = await onInspire(typed); if (t !== turn1) return []; offer(people4(typed, far), ''); if (!options.length) $('msg').textContent = 'INSPIRE doesn’t know that name. Press Follow to add it as typed.'; }
  catch { if (t !== turn1) return []; $('msg').textContent = 'INSPIRE can’t be reached just now. You can still pick a name here, or press Follow to add it as typed.'; }
  return options;
}
$('who').addEventListener('input', () => { clearTimeout(wait1); asTyped = ''; const v = $('who').value; turn1++; if (!D || flat(v).length < 3) return offer([]); offer(people4(v), $('msg').textContent); wait1 = setTimeout(() => lookUp(v), 350); });
$('who').addEventListener('keydown', e => {
  if (e.key === 'Escape' && options.length) { e.stopPropagation(); return offer([]); }
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !options.length) return; e.preventDefault();
  mark1 = (mark1 + (e.key === 'ArrowDown' ? 1 : -1) + options.length + (mark1 < 0 && e.key === 'ArrowUp' ? 1 : 0)) % options.length;
  [...$('found').children].forEach((li, k) => { li.setAttribute('aria-selected', k === mark1); if (k === mark1) li.scrollIntoView({ block: 'nearest' }); }); $('who').setAttribute('aria-activedescendant', 'opt' + mark1);
});
let asTyped = '';                             // pressed Follow once already, with several people of that name on show
$('add').addEventListener('submit', async e => {
  e.preventDefault(); const v = $('who').value.trim().replace(/\s+/g, ' '); clearTimeout(wait1); if (!parts(v).length) return say('Type a name first.');
  if (mark1 >= 0 && options[mark1]) return pickOne(options[mark1]);
  if (asTyped !== v && D && flat(v).length > 2) {
    const l = (await lookUp(v)).filter(x => x.rec && agree(x.name, v)); if ($('who').value.trim().replace(/\s+/g, ' ') !== v) return;
    if (l.length === 1) return pickOne(l[0]);
    if (l.length) { asTyped = v; $('msg').textContent = `${l.length} people have that name. Pick one, or press Follow again to follow them all by name.`; return; }
  }
  asTyped = ''; pickOne({ name: v, rec: 0, inst: '' });
});

// Papers INSPIRE lists for the people you picked, so work outside your categories shows too.
const farOf = new Map(), earlier = new Map(); let reaching = false, unreached = false;
const fromInspire = m => { const e = m.arxiv_eprints[0], l = (m.authors || []).map(x => [turn(x.full_name), +(x.record?.$ref.split('/').at(-1) || 0)]), s = l.filter((x, i) => i < 20 || names.some(f => f.rec && f.rec === x[1])); return { id: e.value, title: tidyText(m.titles?.at(-1)?.title), authors: s.map(x => x[0]), a: s.map(x => x[1]), ...(l.length > s.length ? { more: l.length - s.length } : {}), cat: e.categories?.[0] || '', date: /^\d{4}-\d\d-\d\d$/.test(m.earliest_date) ? m.earliest_date : '', abstract: tidyText(m.abstracts?.[0]?.value), topic: '' }; };
const papersBy = async (q, size) => (await ask(`literature?sort=mostrecent&size=${size}&fields=titles.title,authors.full_name,authors.record,arxiv_eprints,earliest_date,abstracts.value&q=${encodeURIComponent(q)}`)).hits.hits.map(h => h.metadata).filter(m => okId(m.arxiv_eprints?.[0]?.value)).map(m => take(fromInspire(m)));
const redo = () => { dirty.add('names'); if (here === 'names') { const s = scroller().scrollTop; paint(); scroller().scrollTop = s; } };
async function reach() {
  const want = names.filter(f => f.rec && !farOf.has(f.rec)).map(f => f.rec); if (reaching || !want.length) return; reaching = true; unreached = false;
  for (let i = 0; i < want.length; i += 20) {
    const some = want.slice(i, i + 20);
    try { const ps = await papersBy(`(${some.map(r => 'authors.recid:' + r).join(' or ')}) and de >= ${plus(D.updated.slice(0, 10), -D.days)}`, 100); for (const r of some) farOf.set(r, ps.filter(p => p.a.includes(r))); }
    catch { unreached = true; for (const r of some) farOf.set(r, []); }
  }
  reaching = false; redo();
}
async function before(f) { if (!f.rec || earlier.has(f.rec)) return; earlier.set(f.rec, null); try { earlier.set(f.rec, await papersBy('authors.recid:' + f.rec, 15)); } catch { earlier.set(f.rec, 'no'); } redo(); }

// People worth following: your co-authors, and the authors of papers you liked or saved.
let openS = false, moreS = false;
function worth() {
  const s = new Map(), add = (name, rec, x, why) => { const k = rec || flat(name); let q = s.get(k); if (!q) s.set(k, q = { name, rec, inst: '', x: 0, liked: 0, saved: 0, co: 0 }); q.x += x; if (why) q[why]++; };
  for (const [n, rec, k] of D.co || []) { add(n, rec, 2 + k / 2); s.get(rec || flat(n)).co = k; }
  for (const m of M.values()) { const p = known(m.id); if (!p || !(m.vote === 1 || (m.saved && m.vote !== -1)) || p.authors.length + (p.more || 0) > 12) continue; p.authors.forEach((a, i) => { const w = 1 / (1 + p.authors.length / 6); add(a, p.a?.[i] || 0, (m.vote === 1 ? 2.5 : 1.5) * w, m.vote === 1 ? 'liked' : 'saved'); }); }
  const live = everyone(); return [...s.values()].filter(x => !agree(x.name, D.me || '-') && !names.some(f => x.rec && f.rec ? f.rec === x.rec : agree(f.name, x.name)) && !Store.get('pass|' + (x.rec || flat(x.name).slice(0, 80))) && flat(x.name).includes(' '))
    .map(x => ({ ...x, n: live.get(x.rec || flat(x.name))?.n || 0 })).sort((a, b) => b.x + b.n / 4 - a.x - a.n / 4 || a.name.localeCompare(b.name));
}
function suggest() {
  const l = worth(); if (!l.length) return null;
  const d = el('details', 'fold'), show = moreS ? l.slice(0, 30) : l.slice(0, 5); d.open = openS || !names.length; d.append(el('summary', '', 'People you might follow')); d.ontoggle = () => { openS = d.open; };
  const u = el('ul', 'folk'); for (const x of show) {
    const li = el('li'), t = el('span', 'txt'), why = [x.co && `wrote ${count(x.co, 'paper')} with you`, x.liked && `on ${count(x.liked, 'paper')} you liked`, x.saved && `on ${count(x.saved, 'paper')} you saved`, x.n && `${x.n} new in the last ${D.days} days`].filter(Boolean).join(', ');
    t.append(el('b', '', x.name), el('span', 'soft', why[0].toUpperCase() + why.slice(1)));
    const a = btn('Follow', () => { const { c } = follow([x]); openS = true; change(c, `Following ${x.name}.`); }), b = btn('Not now', () => { openS = true; change({ ['pass|' + (x.rec || flat(x.name).slice(0, 80))]: 1 }, `${x.name} won’t be suggested again.`); }, 'plain');
    a.setAttribute('aria-label', 'Follow ' + x.name); b.setAttribute('aria-label', 'Don’t suggest ' + x.name); li.append(t, b, a); u.append(li);
  }
  d.append(u); if (l.length > show.length && !moreS) { const b = btn(`Show ${Math.min(25, l.length - 5)} more`, () => { moreS = openS = true; drawNames(); }, 'plain'); d.append(b); } return d;
}

let whom = '', openQ = false;               // whose papers are showing, or everyone's
function drawNames() {
  $('copy').hidden = !names.length; const out = [], tips = suggest(); if (!names.some(f => f.k === whom)) whom = '';
  if (!names.length) return $('names').replaceChildren(box('Add a name above, or press an author’s name on any open paper, and their new papers show up here.'), ...(tips ? [tips] : []));
  const cut = plus(D.updated.slice(0, 10), -7), theirs = new Map(), all = new Map(); let away = 0;
  for (const f of names) {
    const got = []; for (const p of [...D.papers, ...(farOf.get(f.rec) || []).filter(p => !at.has(p.id))]) { const v = level(f, p); if (!v) continue; if (mark(p.id).hidden) { if (v === 2 && (!whom || whom === f.k)) away++; continue; } if (v === 2) got.push(p); if (!whom || whom === f.k) { let q = all.get(p.id); if (!q) all.set(p.id, q = { p, sure: [], maybe: [] }); (v === 2 ? q.sure : q.maybe).push(f.name); } }
    theirs.set(f.k, got);
  }
  const chip = f => { const l = theirs.get(f.k), b = btn('', () => { whom = whom === f.k ? '' : f.k; drawNames(); refilter(); [...$('names').querySelectorAll('.whom button')].find(x => x.dataset.key === f.k)?.focus(); }); b.append(f.name); if (l.length) b.append(el('span', 'num', l.length)); b.dataset.key = f.k; press(b, whom === f.k); b.setAttribute('aria-label', `${f.name}, ${count(l.length, 'new paper')}`); return b; };
  const last = f => theirs.get(f.k).reduce((m, p) => p.date > m ? p.date : m, ''), busy = names.filter(f => theirs.get(f.k).length).sort((a, b) => last(b).localeCompare(last(a)) || a.name.localeCompare(b.name)), quiet = names.filter(f => !theirs.get(f.k).length);
  const row1 = el('div', 'picks whom'); row1.setAttribute('role', 'group'); row1.setAttribute('aria-label', 'Whose papers to show'); const every = btn('Everyone', () => { whom = ''; drawNames(); refilter(); }); every.dataset.key = 'all'; press(every, !whom); if (busy.length) row1.append(every, ...busy.map(chip)); if (busy.length) out.push(row1);
  if (quiet.length) { const d = el('details', 'fold'), g = el('div', 'picks whom'); d.open = openQ || quiet.some(f => f.k === whom); d.ontoggle = () => { openQ = d.open; }; d.append(el('summary', '', `Nothing in the last ${D.days} days from ${busy.length ? count(quiet.length, 'other') : quiet.length === 1 ? quiet[0].name : quiet.length + ' names'}`)); g.append(...quiet.map(chip)); d.append(g); out.push(d); }
  if (tips) out.push(tips);
  const f = names.find(x => x.k === whom), order = l => l.sort((a, b) => b.p.date.localeCompare(a.p.date) || b.p.id.localeCompare(a.p.id)), rows1 = l => { const by = new Map(l.map(x => [x.p.id, x])); return list(l.map(x => x.p), p => { const x = by.get(p.id); return { note: [day(p.date), !f && 'by ' + and([...new Set(x.sure.length ? x.sure : x.maybe)])].filter(Boolean).join(', ') }; }); };
  if (f) {
    const s = el('div', 'card'), g = el('p', 'go'), a = el('a', '', f.rec ? 'INSPIRE profile' : 'Search all of arXiv'); a.href = f.rec ? 'https://inspirehep.net/authors/' + f.rec : 'https://arxiv.org/search/?searchtype=author&order=-announced_date_first&query=' + encodeURIComponent('"' + f.name.replace(/"/g, '') + '"');
    s.append(el('h2', '', f.name), el('p', 'soft', f.rec ? f.inst || 'Matched to their INSPIRE profile' : 'Matched by name only, so papers by someone with the same name can show up.')); g.append(a);
    if (!f.rec) g.append(btn('Find the right person', () => { $('who').value = f.name; $('who').focus(); lookUp(f.name); scroller().scrollTo(0, 0); }, 'plain'));
    const b = btn('Stop following', () => change({ [f.k]: null }, `Stopped following ${f.name}.`), 'plain'); b.setAttribute('aria-label', 'Stop following ' + f.name); g.append(b); s.append(g); out.push(s);
  }
  const sure = order([...all.values()].filter(x => x.sure.length)), may = order([...all.values()].filter(x => !x.sure.length)), fresh = sure.filter(x => x.p.date >= cut), rest = sure.filter(x => x.p.date < cut);
  if (fresh.length) out.push(el('h2', '', `Last 7 days (${fresh.length})`), rows1(fresh)); if (rest.length) out.push(el('h2', '', `${fresh.length ? 'Earlier in the last' : 'Last'} ${D.days} days (${rest.length})`), rows1(rest));
  if (!sure.length) out.push(box(`Nothing in the last ${D.days} days${f ? ` from ${f.name}` : ''}.`));
  if (away) out.push(el('p', 'soft lead', `${count(away, 'more is', 'more are')} in Hidden.`));
  if (unreached) out.push(el('p', 'soft lead', 'INSPIRE can’t be reached just now, so papers outside your categories may be missing.'));
  if (may.length) { const d = el('details', 'fold wide'); d.append(el('summary', '', `Could be someone else (${may.length})`), el('p', 'soft lead', 'These match by surname or initial only.'), rows1(may.slice(0, 40))); d.ontoggle = settle; out.push(d); }
  if (f?.rec) { const l = earlier.get(f.rec), old = Array.isArray(l) ? l.filter(p => !all.has(p.id) && !mark(p.id).hidden) : []; if (old.length) out.push(el('h2', '', 'Before that'), list(old, p => ({ note: day(p.date) }))); else if (l === null) out.push(el('p', 'soft lead', 'Getting earlier papers from INSPIRE.')); before(f); }
  $('names').replaceChildren(...out); reach();
}
$('copy').onclick = async () => { const u = location.href.split('#')[0] + '#add-names=' + encodeURIComponent(names.map(f => f.name + (f.rec ? '~' + f.rec + (f.inst ? '~' + f.inst : '') : '')).join('|')); try { await navigator.clipboard.writeText(u); say('Link copied.'); } catch { $('msg').textContent = 'Copy this link: ' + u; } };

// ---------- Hidden ----------
function drawHidden() {
  document.querySelectorAll('[data-show]').forEach(b => press(b, b.dataset.show === show));
  const q = $('find').value.trim().toLowerCase(), hit = p => !q || (p.title + ' ' + p.authors.join(' ')).toLowerCase().includes(q);
  const all = show === 'mute' ? rows.filter(r => r.tier && r.muted.length).map(r => r.p) : [...M.values()].filter(m => m.hidden && (show === 'all' || m.vote === -1) && known(m.id)).sort((a, b) => b.t.hidden - a.t.hidden || (a.id < b.id ? 1 : -1)).map(m => known(m.id));
  const ps = all.filter(hit), out = ps.length ? [list(ps.slice(0, more), p => ({ note: at.has(p.id) ? '' : `Older than ${D.days} days, so it won’t return to the list` }))] : [];
  if (ps.length > more) out.push(btn(`Show ${Math.min(40, ps.length - more)} more`, () => { more += 40; drawHidden(); }));
  $('hidden').replaceChildren(...(out.length ? out : [box(all.length ? 'No hidden paper matches that.' : show === 'mute' ? 'No recent paper is left out by a muted topic. You can mute topics on the For you tab.' : show === 'dislike' ? 'You haven’t disliked anything.' : 'Nothing hidden. Papers you skip, hide or dislike wait here, and you can bring any of them back.')]));
}
document.querySelectorAll('[data-show]').forEach(b => { b.onclick = () => { show = b.dataset.show; more = 40; drawHidden(); refilter(); }; });
$('find').oninput = () => { more = 40; drawHidden(); refilter(); };

// ---------- more like this ----------
const HEP = 'https://inspirehep.net/api/', ask = async u => { const r = await fetch(HEP + u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw r.status; return r.json(); };
const tidyText = s => (s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), turn = n => n.includes(',') ? n.split(',').map(x => x.trim()).reverse().join(' ') : n;
async function abstract(p) {
  if (p.abstract) return p.abstract; const q = extra.get(p.id); if (q?.abstract) return q.abstract; if (!okId(p.id)) return '';
  try { const m = (await ask(`arxiv/${p.id}?fields=abstracts.value`)).metadata, t = tidyText(m.abstracts?.[0]?.value); if (t) extra.set(p.id, { ...p, abstract: t }); return t; } catch { return ''; }
}
const fromOld = ([id, title, au, more, cat, date, k]) => take({ id, title, authors: au.split('; '), ...(more ? { more } : {}), cat, date, topic: D.topics[k]?.id || '' });
let OLD = null; const near = new Map();      // the index of older papers; what was found for each paper
async function older() {
  if (OLD) return OLD; const r = await fetch('older.json', { cache: 'no-cache' }); if (!r.ok) throw r.status; const d = await r.json(), at1 = new Map(d.terms.map((t, i) => [t, i]));
  const post = new Map(); d.papers.forEach((p, i) => { for (let k = 0; k < p[7].length; k += 2) { let l = post.get(p[7][k]); if (!l) post.set(p[7][k], l = []); l.push(i, p[7][k + 1]); } });
  return OLD = { ...d, at: at1, post };
}
const best6 = (s, get, min = 0.3) => [...s].map((x, i) => [x / R.yard, i]).filter(x => x[0] >= min).sort((a, b) => b[0] - a[0]).slice(0, 24).map(([x, i]) => [x, get(i)]).filter(x => x[1]).slice(0, 6);
async function find(p) {                      // three searches, each shown as soon as it answers
  const out = [[`Last ${D.days} days`, 'wait'], ['Earlier, from the listings kept here', 'wait'], ['Works it cites, closest first', 'wait']], skip = new Set([p.id]); near.set(p.id, out);
  const show = (i, l) => { out[i][1] = l; if (near.get(p.id) === out) document.querySelectorAll('.alike').forEach(s => { if (s.dataset.id === p.id) s.replaceWith(math(alike(p))); }); };
  const full = { ...p, abstract: await abstract(p) }, v = R.vector(full);
  show(0, best6(R.against(v), i => skip.has(D.papers[i].id) ? null : D.papers[i]));
  older().then(o => {
    const s = new Float64Array(o.papers.length), w = []; let size = 0;
    for (const [t, n] of Rank.terms(full)) { const k = o.at.get(t), x = (1 + Math.log(n)) * (k === undefined ? 9 : o.idf[k] / 100) * (t.includes(' ') ? 1.3 : 1); size += x * x; if (k !== undefined) w.push([k, x]); }
    size = Math.sqrt(size) || 1; for (const [k, x] of w) { const l = o.post.get(k); if (l) for (let i = 0; i < l.length; i += 2) s[l[i]] += x / size * l[i + 1] / 1000; }
    show(1, best6(s, i => { return skip.has(o.papers[i][0]) ? null : fromOld(o.papers[i]); }));
  }).catch(() => show(1, null));
  (async () => {                               // the oldest ones come from what it cites
    const refs = [...new Set(((await ask(`arxiv/${p.id}?fields=references.record`)).metadata.references || []).map(x => x.record?.$ref.split('/').at(-1)).filter(Boolean))].slice(0, 240), set = [];
    for (let i = 0; i < refs.length; i += 60) set.push(ask(`literature?size=60&fields=titles.title,authors.full_name,authors.record,arxiv_eprints,earliest_date,abstracts.value&q=${encodeURIComponent(refs.slice(i, i + 60).map(x => 'recid:' + x).join(' or '))}`));
    const ps = (await Promise.all(set)).flatMap(x => x.hits.hits).map(h => h.metadata).filter(m => okId(m.arxiv_eprints?.[0]?.value)).map(fromInspire);
    show(2, refs.length ? best6(ps.map(q => Rank.cosine(v, R.vector(q))), i => skip.has(ps[i].id) ? null : take(ps[i]), 0.15) : 'none');
  })().catch(() => show(2, null));
}
function alike(p) {
  const s = el('div', 'alike'), done = near.get(p.id); s.dataset.id = p.id;
  const go = t => { const b = btn(t, () => { find(p).catch(e => { console.error(e); near.delete(p.id); say('That didn’t work. Try again in a moment.'); }); $('sheet').querySelector('.alike').replaceWith(alike(p)); $('sheet').scrollTop = $('sheet').querySelector('.alike').offsetTop - 8; }); b.dataset.key = p.id + '|alike'; return b; };
  if (!done) { s.append(go('More like this')); return s; }
  s.append(el('h3', '', 'More like this'), el('p', 'soft', 'The number is how close a paper’s words are to this one’s.'));
  for (const [t, l] of done) {
    s.append(el('h4', '', t)); const no = l === 'wait' ? 'Looking.' : l === null ? 'This couldn’t be loaded just now.' : l === 'none' ? 'INSPIRE doesn’t have its reference list yet.' : !l.length ? 'Nothing close enough.' : '';
    if (no) s.append(el('p', 'soft', no)); else { const u = el('ul', 'rows'); for (const [x, q] of l) u.append(row(known(q.id) || q, { tile: Math.round(100 * x), nest: true, note: q.date ? day(q.date) : '' })); s.append(u); }
  }
  if (done.some(x => x[1] === null) && !done.some(x => x[1] === 'wait')) s.append(go('Try again'));
  return s;
}

// ---------- who cites you ----------
let citedOne = '';
function drawCiting() {
  if (!CI) {
    $('citing').replaceChildren(box('Loading the papers that cite you.'));
    citing().then(() => { dirty.add('citing'); if (here === 'citing') paint(); }).catch(() => { $('citing').replaceChildren(box('These couldn’t be loaded. Reload the page to try again.')); });
    return;
  }
  const sel = $('cited'), n = k => CI.papers.filter(p => p.to.includes(k)).length, own = D.mine.map((m, k) => [k, n(k), m.title]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), short = t => { t = t.replace(/\\([A-Za-z]+)/g, '$1').replace(/[${}_^\\]/g, ''); return t.length > 70 ? t.slice(0, 67).replace(/ \S*$/, '') + '…' : t; };
  sel.replaceChildren(new Option(`Any of your papers (${CI.papers.length})`, ''), ...own.map(([k, c, t]) => new Option(`${short(t)} (${c})`, k))); sel.value = citedOne;
  const ps = CI.papers.filter(p => !citedOne || p.to.includes(+citedOne)), cut = plus(D.updated.slice(0, 10), -30), year = plus(D.updated.slice(0, 10), -365), out = [], note = p => ({ note: [p.date && day(p.date), p.self && 'you’re an author', !citedOne && 'cites ' + and(p.to.map(k => short(D.mine[k].title)))].filter(Boolean).join(', ') });
  for (const [t, f] of [['Last 30 days', p => p.date >= cut], ['Last 12 months', p => p.date < cut && p.date >= year], ['Earlier', p => p.date < year]]) { const l = ps.filter(f); if (l.length) out.push(el('h2', '', `${t} (${l.length})`), list(l, note)); else if (t === 'Last 30 days') out.push(el('h2', '', t), box('No new papers cite this yet.')); }
  const more = el('p', 'soft lead'), a = el('a', '', 'all of them on INSPIRE'); a.href = 'https://inspirehep.net/literature?sort=mostrecent&q=' + encodeURIComponent('refersto:author:' + D.inspire); more.append(CI.elsewhere ? `${count(CI.elsewhere, 'more isn’t', 'more aren’t')} on the arXiv. See ` : 'See ', a, '.'); out.push(more);
  $('citing').replaceChildren(...out);
}
$('cited').onchange = () => { citedOne = $('cited').value; drawCiting(); refilter(); };

// ---------- Trends ----------
let field = 'hep-ph'; const unfolded = new Set();
const days = (a, b) => `${day(a)} to ${day(b)}`, pct = (a, n) => { const x = 100 * a / n; return (x < 10 ? x.toFixed(1) : Math.round(x)) + '%'; }, plus = (d, n) => { const t = new Date(d + 'T12:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1), way = z => z > 0 ? 'up' : 'down';
function bars(vals, weeks, o = {}) {           // one bar a week; the weeks being compared are the dark ones
  const W = o.w || 168, H = o.h || 34, base = o.axis ? H - 22 : H, left = o.axis ? 34 : 0, top = Math.max(...vals, 1), k = (W - left) / vals.length, tall = base - (o.axis ? 12 : 1);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bars' + (o.axis ? ' big' : ''), role: 'img', 'aria-label': o.label });
  if (o.axis) { const s = [50, 100, 200, 250, 500, 1000].find(x => top / x <= 3) || 2000; for (let y = 0; y <= top; y += s) { const v = base - y / top * tall; g.append(svg('line', { x1: left, x2: W, y1: v, y2: v, class: 'grid' }), svg('text', { x: left - 7, y: v + 4, 'text-anchor': 'end' }, y)); } }
  let was = -99; vals.forEach((v, i) => {
    const x = left + i * k, h = v / top * tall, gap = Math.min(2, k * 0.25), w = k - gap, q = Math.min(3, w / 2, h); if (h > 0) g.append(svg('path', { d: `M${(x + gap / 2).toFixed(2)} ${base}v${(-h + q).toFixed(2)}q0 ${-q} ${q} ${-q}h${(w - 2 * q).toFixed(2)}q${q} 0 ${q} ${q}v${(h - q).toFixed(2)}z`, class: i >= vals.length - (o.last || 4) ? 'on' : '' }));
    if (o.axis && weeks[i].slice(8) <= '07' && x - was > 46 && W - x > 24) { was = x; g.append(svg('text', { x: x + w / 2, y: H - 5, 'text-anchor': 'middle' }, new Date(weeks[i] + 'T12:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }))); }
  });
  return g;
}
function chart(vals, weeks, label) {           // the big one, with the number under the pointer
  const wrap = el('div', 'chart'), tip = el('div', 'tip'), W = Math.max(300, Math.min(960, ($('v6').clientWidth || 900) - 32)), g = bars(vals, weeks, { w: W, h: 210, axis: true, label }); tip.hidden = true;
  const at = e => { const r = g.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, i = Math.floor((x - 34) / ((W - 34) / vals.length)); if (i < 0 || i >= vals.length) { tip.hidden = true; return; } tip.hidden = false; tip.replaceChildren(el('strong', '', count(vals[i], 'paper')), el('span', '', days(weeks[i], plus(weeks[i], 6)))); tip.style.left = Math.min(r.width - 170, Math.max(0, (e.clientX - r.left) - 80)) + 'px'; tip.style.bottom = '100%'; };
  g.addEventListener('pointermove', at); g.addEventListener('pointerdown', at); g.addEventListener('pointerleave', () => { tip.hidden = true; }); wrap.append(g, tip); return wrap;
}
function fold(key, head, body) {               // a line that opens to show its papers
  const d = el('details', 'move'), s = el('summary'); s.append(...head); d.append(s); let full = false;
  const fill = () => { if (!full) { full = true; d.append(...body()); } }; d.open = unfolded.has(key); if (d.open) fill();
  d.addEventListener('toggle', () => { if (d.open) { unfolded.add(key); fill(); } else unfolded.delete(key); }); return d;
}
const shownIn = ids => { const ps = ids.map(known).filter(Boolean).sort((a, b) => (at.get(b.id)?.order || 0) - (at.get(a.id)?.order || 0)); return ps.length ? [list(ps)] : []; };
const peak = (m, weeks) => { const k = Math.max(...m.week); return `Its busiest week began ${day(weeks[m.week.indexOf(k)])}, with ${count(k, 'paper')}.`; };
function drawTrends() {
  if (!TR) {
    $('trends').replaceChildren(box('Loading the trends.'));
    fetch('trends.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(d => { TR = d; for (const id in d.papers) take({ id, ...d.papers[id] }); dirty.add('trends'); if (here === 'trends') paint(); }).catch(() => { $('trends').replaceChildren(box('The trends couldn’t be loaded. Reload the page to try again.')); });
    return;
  }
  const L = TR.lists[field], M4 = L.spans.month, name = new Map(D.topics.map(t => [t.id, t.name])), out = [], h = t => el('h2', '', t), sure = m => Math.abs(m.z) >= 4.5;
  for (const f of ['hep-ph', 'hep-th']) press($('f-' + f), field === f);
  out.push(el('p', 'soft lead', `${days(TR.first, TR.last)}, compared with the ${M4.before && 13} weeks before. The current week isn’t counted until arXiv has announced all of it.`));
  // in short
  const say1 = [], v = L.now / 4, u = L.before / 13, ch = Math.round(100 * (v / u - 1)), yr = L.year ? Math.round(100 * (L.now / L.year - 1)) : null;
  say1.push(`${Math.round(v)} papers a week, ${Math.abs(ch) < 5 ? 'about the same as' : `${Math.abs(ch)}% ${ch > 0 ? 'more' : 'fewer'} than`} in the 13 weeks before${yr === null ? '' : ` and ${Math.abs(yr)}% ${yr >= 0 ? 'more' : 'fewer'} than a year ago`}.`);
  for (const m of M4.moves.filter(sure).slice(0, 3)) say1.push(`${m.phrase} is ${m.z > 0 ? 'rising' : 'fading'}: ${pct(m.now, L.now)} of papers mention it, ${way(m.z)} from ${pct(m.before, L.before)}. ${peak(m, L.weeks)}`);
  const T1 = L.topics.filter(t => t.id && Math.abs(t.z) >= 3), upT = T1.filter(t => t.z > 0), dn = T1.filter(t => t.z < 0), f1 = t => `${name.get(t.id)} (${pct(t.now, L.now)}, from ${pct(t.before, L.before)})`;
  if (upT.length) say1.push(`A larger share than before: ${and(upT.map(f1))}.`); if (dn.length) say1.push(`A smaller share than before: ${and(dn.map(f1))}.`);
  if (!T1.length) say1.push('No topic’s share moved by more than its usual ups and downs.');
  if (!M4.moves.some(m => sure(m) && m.z > 0)) say1.push('No new phrase is clearly taking off.');
  const ul = el('ul', 'short'); ul.append(...say1.map(t => el('li', '', t))); out.push(ul);
  // each week
  out.push(h('Papers each week'), chart(L.papers, L.weeks, `Papers a week on ${field} since ${day(L.weeks[0])}, from ${Math.min(...L.papers)} to ${Math.max(...L.papers)}. The last four weeks are darker.`));
  // topics
  out.push(h('Topics'), el('p', 'soft lead', 'The share of papers on each topic, with its papers a week over the last year. Open one for recent papers.'));
  const tl = el('div', 'moves'); for (const t of [...L.topics].sort((a, b) => !a.id - !b.id || (Math.abs(b.z) >= 3) - (Math.abs(a.z) >= 3) || b.now - a.now)) {
    const c = topicOf({ id: '', topic: t.id }), big = Math.abs(t.z) >= 3, x = el('span', 'txt'), tile = tint(el('span', 'tile', pct(t.now, L.now)), c), [a, n, b, m, q] = t.quarter;
    x.append(el('span', 'ti', t.id ? name.get(t.id) : 'No clear topic'), el('span', big ? 'tags' : 'au', big ? `${t.z > 0 ? 'Rising' : 'Fading'}, ${way(t.z)} from ${pct(t.before, L.before)}` : `Steady, ${pct(t.before, L.before)} before`));
    tl.append(fold(field + '|' + t.id, [tile, x, bars(t.week, L.weeks, { label: '' })], () => [el('p', 'soft', `${count(t.now, 'paper')} in the last four weeks and ${t.before} in the 13 before.${m ? ` Over the last 13 weeks it held ${pct(a, n)}, against ${pct(b, m)} in the 39 weeks before${Math.abs(q) >= 3 ? ', a lasting shift' : ''}.` : ''}`), ...shownIn(t.papers)]));
  } out.push(tl);
  // phrases
  for (const [k, title] of [['month', 'Phrases on the move'], ['quarter', 'Slower shifts']]) {
    const S = L.spans[k]; if (!S) continue; out.push(h(title));
    out.push(el('p', 'soft lead', (k === 'month' ? 'The last four weeks against the 13 before.' : `The last 13 weeks, since ${day(S.since)}, against the 39 before.`) + (S.moves.length ? ` Dealing the same papers out at random gives about ${S.chance < 0.95 ? S.chance : Math.round(S.chance)} of these, so doubt the ones marked weak.` : '')));
    if (!S.moves.length) { out.push(box('No phrase moved by more than chance would give.')); continue; }
    const ml = el('div', 'moves'); for (const m of S.moves) {
      const x = el('span', 'txt'), tile = el('span', 'tile arrow', m.z > 0 ? '↑' : '↓'); tile.setAttribute('aria-hidden', 'true');
      x.append(el('span', 'ti', m.phrase), el('span', sure(m) ? 'tags' : 'au', `${m.z > 0 ? 'Rising' : 'Fading'}${sure(m) ? '' : ', weak'}: ${pct(m.now, S.now)} of papers, from ${pct(m.before, S.before)}`));
      ml.append(fold(`${field}|${k}|${m.phrase}`, [tile, x, bars(m.week, L.weeks, { label: '', last: k === 'month' ? 4 : 13 })], () => [el('p', 'soft', `${count(m.now, 'paper')} against ${m.before} before. ${peak(m, L.weeks)}${m.also.length ? ` Often in the same papers: ${and(m.also)}.` : ''}`), ...shownIn(m.papers)]));
    } out.push(ml);
  }
  out.push(h('Used most now'), el('p', 'soft lead', 'Phrases in the most papers over the last four weeks.')); const b = el('ul', 'most'); b.append(...L.busy.map(x => { const l = el('li', '', x.phrase); l.append(el('span', 'num', pct(x.now, L.now))); return l; })); out.push(b);
  const how = el('details', 'how'); how.append(el('summary', '', 'How this is counted'), el('p', '', 'Every paper listed on the archive counts, cross-lists included, by the day it was submitted. Everything is a share of the papers in its period, so a quiet week over a holiday doesn’t look like a trend. A phrase needs at least 10 papers, a share at least 1.6 times larger or smaller, and a change bigger than chance usually gives. Each paper has one topic, picked by the words it uses, so the topics are rough.')); out.push(how);
  $('trends').replaceChildren(...out);
}
for (const f of ['hep-ph', 'hep-th']) $('f-' + f).onclick = () => { field = f; drawTrends(); };

// ---------- drawing ----------
const V = { 'for-you': ['v1', 't1', drawList], saved: ['v2', 't2', drawSaved], names: ['v3', 't3', drawNames], hidden: ['v4', 't4', drawHidden], 'one-by-one': ['v5', 't1', drawOne], citing: ['v8', 't8', drawCiting], trends: ['v6', 't6', drawTrends], settings: ['v7', 't7', () => {}] };
let here = 'for-you', quiet = false;
// ---------- links that mark a paper: #save/ID, #like/ID, #hide/ID and #read/ID ----------
// Each one opens the paper and marks it once. The address then becomes the paper's own, so that a reload or Back
// marks nothing, and a link never takes a mark off. #for-you/ID only opens it.
const MARKS = { save: ['saved', 'Moved to Saved.', 'already saved'], like: ['vote', 'Liked.', 'already liked'], hide: ['hidden', 'Moved to Hidden.', 'already hidden'], read: ['read', 'Marked as read.', 'already marked as read'] };
let wanted = null;                             // what a link asked for, until the papers are here
const bare = i => { let s = i; try { s = decodeURIComponent(i); } catch {} return s.trim().replace(/^arxiv:/i, '').replace(/v\d{1,3}$/, ''); };
async function carry() {
  if (!wanted || !D) return; const { what, id } = wanted; wanted = null;
  if (!okId(id)) { history.replaceState(null, '', '#for-you'); return say('That link doesn’t hold an arXiv number, so nothing was changed.'); }
  if (!known(id)) { say('Looking for that paper.'); try { await citing(); } catch {} if (!known(id)) try { const x = (await older()).papers.find(x => x[0] === id); if (x) fromOld(x); } catch {} }
  const p = known(id); if (!p) { if (location.hash.endsWith('/' + id)) { asked = false; opened = null; history.replaceState(null, '', '#for-you'); settle(); } return say(`${id} isn’t among the papers this page knows, so nothing was changed.`); }
  if (what) {
    const m = mark(id), [key, done, already] = MARKS[what], facts = {};
    if (what === 'like' ? m.vote !== 1 : !m[key]) facts[K(p, key)] = 1;
    if (what === 'read' && !m.saved) facts[K(p, 'saved')] = 1;
    if (what === 'like' && m.vote === -1 && m.hidden) facts[K(p, 'hidden')] = null;      // a dislike had put it there
    if (facts[K(p, 'saved')]) shifted = id;
    if (Object.keys(facts).length) change(facts, what === 'read' && !m.saved ? 'Saved and marked as read.' : done, [p]); else say(`This paper is ${already}.`);
  } else if ($('toast').textContent.startsWith('Looking')) $('toast').hidden = true;
  asked = true; opened = id; if (location.hash.slice(1).split('/')[0] in MARKS || location.hash.endsWith('/' + id)) history.replaceState(null, '', '#for-you/' + id); settle();
}

const spot = () => here === 'saved' && view !== 'list' ? view : here, scroller = () => wide.matches ? $('col') : document.scrollingElement || document.documentElement;
const ids = () => [...new Set([...$(V[here][0]).querySelectorAll('.row')].filter(x => x.closest('details')?.open !== false).map(x => x.dataset.id))];
function paint() { if (D && dirty.delete(here)) V[here][2](); settle(); }

// ---------- the open paper ----------
// Opens a paper beside the list, or over it on a small screen and on the pages without a list.
function open(id, push, nest) {
  const u = '#' + spot() + '/' + id, was = document.body.classList.contains('over'); asked = true; opened = id;
  if (nest || (push && !split() && !was)) history.pushState({ over: 1 }, '', u); else history.replaceState(history.state, '', u);
  drawPane(true); if (!split()) $('shut').focus({ preventScroll: true });
}
const refilter = () => { asked = false; if (here !== 'one-by-one') history.replaceState(history.state, '', '#' + spot()); settle(); };
function shut() { if (history.state?.over) history.back(); else { history.replaceState(null, '', '#' + spot()); asked = false; opened = null; settle(); } }
function settle() {                            // on a wide screen some paper is always open
  if (!D) return; if (split() && !(opened && (asked || ids().includes(opened)) && known(opened))) { opened = ids()[0] || null; asked = false; } else if (!split() && !asked) opened = null;
  drawPane();
}
let shown = null;
function drawPane(fresh) {
  const p = opened && D && here !== 'one-by-one' ? known(opened) : null, pane = $('pane'), f = document.activeElement?.closest?.('#pane') ? document.activeElement.dataset.key : null, top = $('sheet').scrollTop, same1 = shown === p?.id; shown = p?.id || null;
  const over = !!p && !split(); document.body.classList.toggle('over', over); $('shut').hidden = !over && !history.state?.over; pane.hidden = !p && !split(); $('col').inert = $('top').inert = over;
  document.querySelectorAll('.row a[aria-current]').forEach(a => a.removeAttribute('aria-current')); if (!p) { $('sheet').replaceChildren(); $('do').replaceChildren(); $('pos').textContent = ''; $('prev').disabled = $('next').disabled = true; return; }
  document.querySelectorAll(`.row[data-id="${p.id}"] a`).forEach(a => a.setAttribute('aria-current', 'true'));
  const l = ids(), i = l.indexOf(p.id); $('pos').textContent = i < 0 ? '' : `${i + 1} of ${l.length}`; const j = i < 0 && p.id === shifted ? slot : -1; $('prev').disabled = i < 1 && j < 1; $('next').disabled = i < 0 ? j < 0 || j >= l.length : i === l.length - 1;
  $('sheet').replaceChildren(...sheet(p)); $('do').replaceChildren(actions(p, mark(p.id))); $('sheet').scrollTop = same1 ? top : 0;
  if (f) { const k = f.slice(f.indexOf('|')); [...pane.querySelectorAll('[data-key]')].find(b => b.dataset.key === p.id + k)?.focus({ preventScroll: true }); }
  if (fresh && split()) { const x = $(V[here][0]).querySelector('.row a[aria-current]'); x?.scrollIntoView({ block: 'nearest' }); }
}
const repaint = () => { if (here === 'one-by-one') { const k = document.activeElement?.dataset?.key; drawOne(); refocus(k); } else drawPane(); };
const refocus = k => { if (k) [...$('one').querySelectorAll('[data-key]')].find(b => b.dataset.key === k)?.focus({ preventScroll: true }); };
const step = d => { const l = ids(), i = l.indexOf(opened), n = i >= 0 ? l[i + d] : opened === shifted && slot >= 0 ? l[d > 0 ? slot : slot - 1] : null; if (n) open(n); };
$('shut').onclick = shut; $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('shade').onclick = shut;
wide.addEventListener('change', () => settle());
addEventListener('keydown', e => {
  if (!opened || here === 'one-by-one' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase(), w = { x: 'hide', l: 'like', s: 'save', d: 'dislike', r: 'read' }[k];
  if (k === 'escape' && document.body.classList.contains('over')) shut(); else if (w) $('pane').querySelector(`[data-key$="|${w}"]`)?.click(); else if (k === 'j') step(1); else if (k === 'k') step(-1); else return; e.preventDefault();
});

// Redraws after a change. The list stays where it was, and when the open paper leaves it the next one opens.
let waiting = false; addEventListener('focusout', () => setTimeout(() => { if (waiting && document.activeElement?.tagName !== 'TEXTAREA') draw(true); }));
function draw(remote) {
  if (remote && document.activeElement?.tagName === 'TEXTAREA') { waiting = true; return; }      // don't pull a note away while it's being typed
  if (quiet) { M = Store.marks(); for (const k in V) if (k !== here) dirty.add(k); return; }
  waiting = false;
  const was = ids(), i = was.indexOf(opened), box0 = scroller(), sec = $(V[here][0]), edge = wide.matches ? box0.getBoundingClientRect().top : 0, key = document.activeElement?.closest?.('#one') && document.activeElement.dataset.key;
  const line = [...sec.querySelectorAll('.row')].find(c => c.getBoundingClientRect().bottom > edge + 60), at0 = line && was.indexOf(line.dataset.id), top = line?.getBoundingClientRect().top;
  refresh(); for (const k in V) dirty.add(k); if (!D) return; tabs(); dirty.delete(here); V[here][2]();
  const got = ids(), has = new Set(got); if (i >= 0 && !has.has(opened) && opened === shifted && (here === 'saved' || here === 'for-you') && mark(opened).saved) { slot = i; asked = true; }
  else if (i >= 0 && !has.has(opened) && !remote) { const n = was.slice(i).find(x => has.has(x)) || was.slice(0, i).reverse().find(x => has.has(x)); if (n) { opened = n; if (asked) history.replaceState(history.state, '', '#' + spot() + '/' + n); } else { opened = null; if (asked && !split()) { shut(); asked = false; } } }
  settle(); refocus(key);
  const keep = line && was.slice(at0).find(x => has.has(x) && x !== shifted), c = keep && [...sec.querySelectorAll('.row')].find(x => x.dataset.id === keep); if (c) box0.scrollBy(0, c.getBoundingClientRect().top - top);
}
const tabs = () => { const n = (i, k) => { const at = $(i).querySelector('.lab'); let s = at.querySelector('.num'); if (!s) at.append(s = el('span', 'num')); s.textContent = k ? ` ${k}` : ''; }; n('t2', saved().length); n('t3', names.length); n('t4', [...M.values()].filter(m => m.hidden).length); };
Store.onChange(draw);
$('f-co').onclick = () => { only = only === 'co' ? 'all' : 'co'; drawList(); refilter(); dirty.add('one-by-one'); };
$('cat').onchange = $('span').onchange = () => { drawList(); refilter(); dirty.add('one-by-one'); now = null; };
function route() {
  if (location.hash.startsWith('#add-names=')) {
    let got = []; try { got = decodeURIComponent(location.hash.slice(11)).split('|').filter(Boolean).slice(0, 200); } catch {}
    history.replaceState(null, '', '#names');
    if (got.length) $('msg').replaceChildren('This link holds: ' + got.map(x => x.split('~')[0]).join(', ') + '. ', btn(`Add ${count(got.length, 'name')}`, () => { $('msg').textContent = ''; const { n, c } = follow(got); n ? change(c, `Added ${count(n, 'name')}.`) : say('You already follow all of these.'); }, 'main'));
  }
  let h = location.hash.slice(1); const cut = h.indexOf('/'), id = cut > 0 ? h.slice(cut + 1) : ''; if (cut > 0) h = h.slice(0, cut); const sync = h === 'sync'; if (sync) h = 'settings';
  if (Object.hasOwn(MARKS, h)) { wanted = { what: h, id: bare(id) }; h = 'for-you'; } else if (h === 'for-you' && id && !(D && known(id))) wanted = { what: '', id: bare(id) }; else wanted = null;
  if (h === 'saved' || h === 'groups' || h === 'map') { const v = h === 'saved' ? 'list' : h; if (v !== view) dirty.add('saved'); view = v; h = 'saved'; } here = V[h] ? h : 'for-you'; if (here === 'one-by-one') past = [];
  for (const k in V) { $(V[k][0]).hidden = k !== here; $(V[k][1]).removeAttribute('aria-current'); } $(V[here][1]).setAttribute('aria-current', 'page');
  document.body.classList.toggle('split', !['one-by-one', 'settings', 'trends'].includes(here) && !(here === 'saved' && view === 'map')); document.body.dataset.view = here; $('topics').hidden = here !== 'for-you';
  asked = okId(id) && !wanted?.what; if (asked) opened = id; else if (!split()) opened = null; if (here === 'one-by-one') dirty.add(here); paint(); if (sync) { $('sync').open = true; $('sync').scrollIntoView(); } carry();
}
let last = ''; const place = () => location.hash.slice(1).split('/')[0]; addEventListener('hashchange', () => { const p = place(), moved = p !== last; route(); last = place(); if (moved && p !== 'sync') scroller().scrollTo(0, 0); });

// ---------- light or dark ----------
const looks = () => document.querySelectorAll('#look [data-mode]').forEach(b => press(b, b.dataset.mode === Mode.get()));
document.querySelectorAll('#look [data-mode]').forEach(b => { b.onclick = () => { const m = b.dataset.mode; if (!Mode.set(m)) say('This browser won’t keep that after you close the page.'); document.querySelectorAll('#look [data-mode]').forEach(x => press(x, x === b)); }; });
looks(); addEventListener('mode', looks);

// ---------- backup ----------
$('save').onclick = () => { download('paper-list-backup.json', Store.dump(), 'application/json'); say('Exported everything to paper-list-backup.json.'); };
$('load').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return; let t = ''; try { if (f.size < 2e7) t = (await f.text()).replace(/^\uFEFF/, ''); } catch {} $('file').value = '';
  const tail = () => Store.works ? '' : ' This browser won’t keep it after you close the page.', no = 'That file isn’t a backup from this page, so nothing was imported.';
  if (/^\s*\{/.test(t)) { let d; try { d = JSON.parse(t); } catch {} if (d?.kind !== 'paper-list') return say(no); const n = Store.load(d); return say((n ? `Imported ${count(n, 'change')}.` : 'Everything in that file is already here.') + tail()); }
  const list = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean); if (!list.length || list.length > 500 || list.some(x => x.length > 80 || /[{}<>[\]]/.test(x))) return say(no);   // a list of names from the older page
  const { n, c } = follow(list); if (n) change(c, `Imported ${count(n, 'name')}.`); else say('You already follow all of those names.');
};

// ---------- sync ----------
const site = 'https://github.com/'; $('mk-repo').href = site + 'new?name=' + Sync.name + '&visibility=private&description=' + encodeURIComponent('Feedback from my paper list');
const kind = ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Linux'].find(k => navigator.userAgent.includes(k)) || 'device', stampNow = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');      // GitHub wants a different name for each key
$('mk-key').href = site + 'settings/personal-access-tokens/new?name=' + encodeURIComponent(`Paper list ${kind} ${stampNow}`) + '&description=' + encodeURIComponent('Lets my paper list sync, on one device') + '&expires_in=366&contents=write';
const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); let fixing = false;
Sync.onState(s => {
  const off = s.state === 'off', bad = s.state === 'fix', head = $('synced');
  head.hidden = false; head.firstElementChild.textContent = off ? 'Not syncing: this browser has no key.' : bad ? 'Not syncing.' : s.state === 'wait' ? 'Sync is waiting.' : s.state === 'busy' ? 'Syncing' : `Synced at ${clock(s.at)}`;
  head.lastElementChild.textContent = off ? 'Set up' : bad ? 'Fix it' : 'Details';
  $('trouble').hidden = !bad; if (bad) $('trouble').textContent = 'Your feedback isn’t syncing. ' + s.text + ' Everything you’ve done is still kept on this device.';
  $('sync-on').hidden = off; $('sync-set').hidden = !off && !bad && !fixing; if (!$('sync-repo').value || document.activeElement !== $('sync-repo')) $('sync-repo').value = s.repo;
  $('sync-text').textContent = off ? '' : s.state === 'busy' ? `Syncing with ${s.repo}.` : s.state === 'on' ? `This device syncs with ${s.repo}. Last synced at ${clock(s.at)}.${s.added ? ` Key added ${day(s.added)}.` : ''}` : s.text;
});
$('sync-form').addEventListener('submit', async e => {
  e.preventDefault(); const b = e.submitter || $('sync-form').querySelector('button'); b.disabled = true; $('sync-msg').textContent = 'Checking the key with GitHub.';
  const r = await Sync.connect($('sync-repo').value, $('sync-key').value); b.disabled = false; if (r.bad) { $('sync-msg').textContent = r.bad; return; }
  $('sync-key').value = ''; $('sync-msg').textContent = ''; fixing = false; $('sync-set').hidden = true;
  say('Syncing is on. ' + (r.got ? `${count(r.got, 'change')} came from your other devices.` : 'Your feedback is in the repository.') + (r.kept ? '' : ' This browser won’t keep the key after you close the page.'));
});
$('sync-now').onclick = () => Sync.now(); $('sync-change').onclick = () => { fixing = !fixing; $('sync-set').hidden = !fixing && Sync.state.state !== 'fix'; if (fixing) $('sync-key').focus(); };
$('sync-off').onclick = () => { fixing = false; Sync.forget(); say('The key is gone from this device, and your feedback is still here. To make the key useless everywhere, delete it on GitHub too.'); };
refresh(); route(); last = place(); Sync.start();
fetch('papers.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(async d => {
  $('stamp').textContent = `Ranking ${count(d.papers.length, 'paper')}`; await new Promise(r => setTimeout(r, 30));
  R = new Rank.Ranker(d); D = d; refresh();
  const t = new Date(d.updated), old = (Date.now() - t) / 864e5;
  $('stamp').textContent = 'Updated ' + t.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  if (old > 4) { $('warn').hidden = false; $('warn').textContent = `This list hasn’t updated for ${Math.floor(old)} days. The daily job on GitHub may have stopped: open the repository’s Actions tab and run it by hand.`; }
  else if (d.source === 'feed') { $('warn').hidden = false; $('warn').textContent = 'arXiv’s search was down at the last update, so this used its daily feed. The next run fills any gaps.'; }
  for (const c of [...new Set(rows.filter(r => r.tier).map(r => r.p.cat))].sort()) $('cat').append(new Option(c, c));
  $('mine').replaceChildren(...d.mine.filter(p => p.title !== p.abstract).map(p => { const l = el('li'); l.append(link(p.id, p.title)); return math(l); }));
  $('cos').replaceChildren(...d.coauthors.map(c => el('li', '', c)));
  for (const k in V) dirty.add(k); tabs(); paint(); carry(); if (location.hash === '#sync') $('sync').scrollIntoView();
}).catch(e => { console.error(e); $('stamp').textContent = 'Your list couldn’t be loaded'; $('list').replaceChildren(box('Reload the page to try again.')); });
}
