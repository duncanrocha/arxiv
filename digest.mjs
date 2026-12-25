// Writes docs/digest.json: the newest arXiv batch in short, ranked by the page's own code from your papers alone.
// It knows nothing of your likes, saved papers or followed names, which stay in your browser and your private repository.
// digest-state.json holds what the last digest had seen, so that a second run on the same day forgets nothing.
import fs from 'node:fs';
const file = f => new URL(f, import.meta.url), read = (f, or) => { try { return JSON.parse(fs.readFileSync(file(f), 'utf8')); } catch (e) { if (or !== undefined) return or; throw e; } };
(0, eval)(fs.readFileSync(file('docs/rank.js'), 'utf8'));
const TOP = 12, D = read('docs/papers.json'), B = read('batch.json'), C = read('docs/citing.json', { papers: [] }), was = read('digest-state.json', {});

// ---------- plain text for formulas, good enough for a message ----------
const SIGN = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', to: '→', rightarrow: '→', leftrightarrow: '↔', times: '×', cdot: '·', pm: '±', sim: '~', approx: '≈', simeq: '≃', leq: '≤', le: '≤', geq: '≥', ge: '≥', lesssim: '≲', gtrsim: '≳', neq: '≠', infty: '∞', ell: 'ℓ', hbar: 'ħ', partial: '∂', nabla: '∇', odot: '☉', dagger: '†', prime: '′', circ: '°', ldots: '…', dots: '…', otimes: '⊗', oplus: '⊕', sqrt: '√' };
const UP = Object.fromEntries([...'0123456789+-n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ'][i]])), DOWN = Object.fromEntries([...'0123456789+-'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋'][i]]));
const small = (s, map, mark) => [...s].every(c => map[c]) ? [...s].map(c => map[c]).join('') : mark + (s.length > 1 ? `(${s})` : s);
function plain(t) {
  let s = String(t || '');
  if (/[\\$]/.test(s)) {
    s = s.replace(/\\texorpdfstring\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, '$2');
    s = s.replace(/\\(?:mathrm|mathcal|mathbf|mathbb|mathit|mathsf|mathfrak|text|textit|textbf|textrm|texttt|textsc|textsf|tt|rm|cal|bf|it|boldsymbol|bm|left|right|displaystyle|operatorname|overline|bar|tilde|hat|vec|emph|big|Big)(?![A-Za-z])\s*/g, '');
    s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2').replace(/\\([A-Za-z]+)(\s?)/g, (m, w, gap) => SIGN[w] ?? SIGN[w.replace(/^var/, '')] ?? w + gap).replace(/\\[,;:! ]/g, ' ').replace(/\\([%&_#{}$])/g, '$1');
  }
  if (/\$/.test(t) || /\\[(\\A-Za-z]/.test(t)) s = s.replace(/\\[()[\]]/g, '').replace(/\$/g, '').replace(/\^\{([^{}]*)\}|\^(\S)/g, (m, a, b) => small(a ?? b, UP, '^')).replace(/_\{([^{}]*)\}|_(\S)/g, (m, a, b) => small(a ?? b, DOWN, '_')).replace(/[{}]/g, '');
  return s.replace(/~/g, ' ').replace(/--+/g, '-').replace(/\s+/g, ' ').trim();
}

// ---------- the batch ----------
const day = B.today, fresh = !!B.day && Object.values(B.kinds).some(k => Object.keys(k).length);
let batch = fresh ? { day: B.day, source: B.source, kinds: B.kinds } : null;
const ids = b => b ? [...new Set(Object.values(b.kinds).flatMap(k => Object.keys(k)))].sort() : [], earlier = was.batch || null;
if (batch && earlier && earlier.day === batch.day) for (const [c, k] of Object.entries(earlier.kinds)) batch.kinds[c] = { ...k, ...batch.kinds[c] };      // the day's first run
const repeat = batch && earlier && earlier.day !== batch.day && ids(earlier).join() === ids(batch).join();      // yesterday's list under a new date
const isNew = !!batch && batch.day === day && !repeat;
if (!batch || repeat) batch = earlier || (B.last && { ...B.last, source: 'estimate' }) || { day: '', source: '', kinds: {} };
const inBatch = new Set(ids(batch)), kindOf = id => Object.values(batch.kinds).some(k => k[id] === 'new') ? 'new' : 'cross';

// ---------- what each paper is, in words ----------
const R = new Rank.Ranker(D), rows = R.rank(), and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1), q = t => `“${t}”`, mine = k => q(plain(D.mine[k].title));
function why(r) {
  const out = [], f = r.p.r, cited = k => { const [who, year] = D.works[k] || []; return [who, year].filter(Boolean).join(' '); };
  if (f?.to) out.push('cites your paper ' + and(f.to.map(mine)));
  if (r.collab.length) out.push(`by past co-author${r.collab.length > 1 ? 's' : ''} ${and(r.collab)}`);
  if (f?.k !== undefined && D.mine[f.k]) { const w = f.w.map(cited).filter(Boolean); out.push(`cites ${f.n} of the works that your paper ${mine(f.k)} cites${w.length ? ', such as ' + and(w) : ''}`); }
  const t = r.tier !== 'coauthor' && r.mine ? R.shared(r.p, r.mine, true) : [];
  if (t.length) out.push(`shares ${and(t.map(q))} with ` + (D.mine[f?.k] === r.mine ? 'it too' : `your paper ${q(plain(r.mine.title))}`));
  return out.join('; ') || 'its words are a little like yours';
}
const topic = p => D.topics.find(t => t.id === p.topic)?.name || 'Everything else';
const brief = p => ({ id: p.id, title: plain(p.title), authors: p.authors.slice(0, 8), more_authors: Math.max(0, p.authors.length - 8) + (p.more || 0), category: p.cat, date: p.date });
const full = r => ({ ...brief(r.p), listing: inBatch.has(r.p.id) ? kindOf(r.p.id) : 'other', score: Math.round(r.order * 100), closeness: { close: 'close to your work', related: 'related to your work', coauthor: 'by a past co-author' }[r.tier] || 'not close to your work', topic: topic(r.p), keywords: r.p.k || [], past_coauthors: r.collab, reason: why(r), abstract: plain(r.p.abstract) });
const listed = rows.filter(r => inBatch.has(r.p.id));

// ---------- what is new since the last digest ----------
const same = was.day === day, before = (key, list) => new Set((same ? was[key + '_before'] : was[key]) || list);      // the very first digest has nothing to compare with
const citingNow = C.papers.filter(p => !p.self).map(p => p.id), citedBefore = before('citing', citingNow);
const outside = rows.filter(r => r.collab.length && !D.categories.includes(r.p.cat) && !inBatch.has(r.p.id)).map(r => r.p.id), outBefore = before('outside', outside), newOut = new Set(outside.filter(i => !outBefore.has(i)));

const wd = batch.day ? (new Date(batch.day + 'T12:00Z').getUTCDay() + 6) % 7 : 0, usual = B.usual?.[wd] || {}, counts = {};
for (const [c, k] of Object.entries(batch.kinds)) { const v = Object.values(k), n = x => v.filter(y => y === x).length; counts[c] = { new: n('new'), cross_listed: n('cross'), usual_new: usual[c] ? Math.round(usual[c].new) : null, usual_cross_listed: usual[c] ? Math.round(usual[c].cross) : null }; }
const sum = f => Object.values(counts).reduce((s, c) => s + (c[f] || 0), 0), now = sum('new'), norm = sum('usual_new'), weekday = batch.day ? new Date(batch.day + 'T12:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) : '';
const size = !norm ? '' : now > 1.25 * norm ? `larger than a usual ${weekday}` : now < 0.75 * norm ? `smaller than a usual ${weekday}` : `about as many as on a usual ${weekday}`;
const share = new Map(); for (const p of D.papers) if (D.categories.includes(p.cat)) share.set(topic(p), (share.get(topic(p)) || 0) + 1);
const all = [...share.values()].reduce((a, b) => a + b, 0) || 1, tops = new Map(); for (const r of listed) tops.set(topic(r.p), (tops.get(topic(r.p)) || 0) + 1);

const out = {
  about: 'The newest arXiv batch, ranked from published papers alone. Written by a daily job with ordinary code.',
  updated: D.updated, day, new_batch: isNew, batch: { day: batch.day, weekday, source: batch.source, papers: inBatch.size, ranked: listed.length, size, categories: counts },
  top: listed.slice(0, TOP).map(full),
  past_coauthors: rows.filter(r => r.collab.length && (inBatch.has(r.p.id) || newOut.has(r.p.id))).map(r => ({ ...brief(r.p), past_coauthors: r.collab, score: Math.round(r.order * 100), keywords: r.p.k || [] })),
  citing: C.papers.filter(p => !p.self && !citedBefore.has(p.id)).map(p => ({ ...brief(p), cites: p.to.map(k => plain(D.mine[k]?.title)).filter(Boolean), abstract: plain(p.abstract) })),
  citing_total: C.papers.length,
  topics: [...tops].map(([name, n]) => ({ name, papers: n, usual: Math.round(10 * (share.get(name) || 0) / all * listed.length) / 10 })).sort((a, b) => (a.name === 'Everything else') - (b.name === 'Everything else') || b.papers - a.papers || a.name.localeCompare(b.name)),
};
const put = (f, x) => { fs.writeFileSync(file(f + '.tmp'), x); fs.renameSync(file(f + '.tmp'), file(f)); };
put('docs/digest.json', JSON.stringify(out, null, 1) + '\n');
put('digest-state.json', JSON.stringify({ day, batch: isNew || !earlier ? batch : earlier, citing: [...new Set([...citedBefore, ...citingNow])], citing_before: [...citedBefore], outside: [...new Set([...outBefore, ...outside])], outside_before: [...outBefore] }) + '\n');
console.log(`Digest for ${day}: ${isNew ? 'new batch' : 'no new batch'}, ${batch.day} (${batch.source}), ${inBatch.size} papers, ${listed.length} ranked, ${out.past_coauthors.length} by co-authors, ${out.citing.length} newly citing. ${size}`);
