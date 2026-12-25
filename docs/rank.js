// Ranking: plain word overlap (TF-IDF cosine similarity) with your papers and the ones you like. No AI service is used.
'use strict';
(() => {
const STOP = new Set(`a about machine learning additional searching motivating above across after against all allow allowing almost along also although among an analysis and any approach approximately are arise around as associated at based be because become been before being below best between beyond both but by calculate calculation can case cases certain compare compared comparison complementary compute conclude consider considered considering consistent contribution contributions could corresponding current currently data demonstrate depend dependence derive derived describe described description detail determine develop different discuss discussion do does due during each effect effects either employ enable enhance enhanced especially estimate even evaluate examine existing expected explore exploring extend extended far few find finding first five focus following for form found four framework from full function further furthermore future general generally give given gives good great had has have having here high higher highlight how however identify if impact implication implications important improve in include included includes including increase indicate induced interesting interestingly into introduce investigate investigated involving is it its itself just key know known large larger later lead leading leads less level like limited low lower made main make many may method methods might model models more moreover most motivate motivated much must nature near new no non nor not novel now number observable observables observed obtain obtained obtaining of often on one only open or order other our out over own paper particular particularly per perform performed phenomenology physics play point possible possibility potential potentially predict predicted prediction predictions presence present presented previous previously prior process processes produce produced production promising propose proposed provide provided provides providing purpose quantity range reach realistic recent recently region regions related relation relative relevant require required respect respectively respective result resulting results reveal review role same scale scales scenario scenarios second see sensitive set several short should show showing shown shows significant significantly similar simple simply simultaneously since single situation small smaller so some specific standard state states strategy strong strongly structure studied studies study subsequently such sufficiently suggest suggests suitable system systems take taken technique techniques than that the their them then theoretical theory there thereby therefore these they this those though three through throughout thus to together toward towards two type typical under understand understanding unique unlike until up upcoming upon use used useful using value values various very via viable was way we well were what when where whereas whether which while who whose wide will with within without work would yet yield yields you your arxiv abstract parameter parameters space mass masses energy coupling couplings interaction interactions big down rely start starting real acquire target targets body final pair pairs field fields light close variety addition help helps experiment experiments experimental particle particles search searches constraint constraints limit limits bound bounds probe probes probing sensitivity detection detector detectors signal signals background backgrounds gev mev tev kev times sim rm cal mathrm mathcal text left right frac sqrt`.split(/\s+/));
const SHORT = { dm: 'dark matter', wimp: 'wimp', alp: 'axion', alps: 'axion', axions: 'axion', eft: 'effective field theory', smeft: 'effective field theory',
  gw: 'gravitational wave', gws: 'gravitational wave', pbh: 'primordial black hole', pbhs: 'primordial black hole', 'μ': 'muon', flavour: 'flavor', flavours: 'flavor', hl: '', ml: 'machine learning' };
const CLOSE = 0.80, RELATED = 0.50, BONUS = 0.25, LIKE = 0.9, PULL = 0.35, PUSH = 0.45, BOOST = 0.35;
const REFS = 4.5, REFMOST = 0.5, CITED = 0.25;     // shared references, the most they can add, and citing you

const plain = s => s.replace(/[ıøØłŁđĐ]/g, c => 'ioOlLdD'['ıøØłŁđĐ'.indexOf(c)]).normalize('NFD').replace(/\p{Mn}/gu, '');
const single = v => v.endsWith('ies') && v.length > 4 ? v.slice(0, -3) + 'y'
  : v.endsWith('s') && !/(ss|us|is)$/.test(v) && v.length > 3 && v !== 'higgs' ? v.slice(0, -1) : v;
// Every word of a text, in order. Words that carry no topic come out as null unless all is set.
function words(text, all) {
  let t = text.normalize('NFKC').replace(/\\(?:mathrm|mathcal|mathbf|text|rm|cal|bf|it|boldsymbol|mathbb)(?![\p{L}\p{N}_])/gu, ' ').replace(/\\([A-Za-z]+)/g, ' $1 ');
  t = plain(t.replace(/[_^{}$~]/g, ' ')).toLowerCase();
  const out = [];
  for (const m of t.match(/[a-zμ]+(?:'s)?/g) || []) {
    const w = m.replace("'s", '');
    for (const v of (Object.hasOwn(SHORT, w) ? SHORT[w] : w).split(' ')) {
      if (all) { if (v) out.push(single(v)); continue; }
      if (v.length < 3 || STOP.has(v)) { out.push(null); continue; }
      const u = single(v); out.push(STOP.has(u) ? null : u);
    }
  }
  return out;
}
function terms(p) {
  const c = new Map(), add = (t, n) => c.set(t, (c.get(t) || 0) + n);
  for (const [text, weight] of [[p.title, 3], [p.abstract || '', 1]]) {
    const w = words(text);
    w.forEach((x, i) => { if (!x) return; add(x, weight); const y = w[i + 1]; if (y && y !== x) add(x + ' ' + y, weight); });
  }
  return c;
}
const cosine = (a, b) => { if (a.size > b.size) [a, b] = [b, a]; let s = 0; for (const [t, x] of a) { const y = b.get(t); if (y) s += x * y; } return s; };

const split = n => { const m = /^([^,]+),(.*)$/.exec(n); return plain(m ? m[2] + ' ' + m[1] : String(n)).toLowerCase().replace(/[.\-\u2010-\u2015]/g, ' ').replace(/[^\p{L}\p{N}_' ]/gu, '').split(/\s+/).filter(Boolean); };
const memo = new Map(), parts = n => { let p = memo.get(n); if (!p) { if (memo.size > 60000) memo.clear(); memo.set(n, p = split(n)); } return [...p]; };
// 2: the names agree. 1: they could agree (an initial, or a surname alone). 0: different.
function same(a, b) {
  const x = parts(a), y = parts(b);
  if (!x.length || !y.length || x.at(-1) !== y.at(-1)) return 0;
  if (x.length < 2 || y.length < 2) return 1;
  if (x[0] === y[0] && x[0].length > 1) { const m = x.slice(1, -1), k = y.slice(1, -1); return m.length && k.length && m[0][0] !== k[0][0] ? 0 : 2; }
  return (x[0].length === 1 || y[0].length === 1) && x[0][0] === y[0][0] ? 1 : 0;
}

class Ranker {
  constructor(data) {
    this.papers = data.papers; this.mine = data.mine;
    this.at = new Map(data.papers.map((p, i) => [p.id, i]));
    const ct = data.papers.map(terms), cm = data.mine.map(terms), n = ct.length + cm.length, df = new Map(), yours = new Map();
    for (const c of ct) for (const t of c.keys()) df.set(t, (df.get(t) || 0) + 1);
    for (const c of cm) for (const t of c.keys()) { df.set(t, (df.get(t) || 0) + 1); yours.set(t, (yours.get(t) || 0) + 1); }
    // Rare words count for more, and so do words that run through several of your papers.
    this.idf = new Map([...df].map(([t, k]) => [t, Math.log((n + 1) / (k + 0.5)) * (1 + 0.25 * Math.log(yours.get(t) || 1))]));
    this.unseen = Math.log((n + 1) / 0.5);
    this.vec = ct.map(c => this.weigh(c)); this.own = cm.map(c => this.weigh(c));
    this.post = new Map();                     // term -> the papers that use it
    this.vec.forEach((v, i) => { for (const [t, x] of v) { let l = this.post.get(t); if (!l) this.post.set(t, l = []); l.push(i, x); } });
    const own = this.own.map((a, i) => Ranker.blend(this.own.filter((_, j) => j !== i).map(b => cosine(a, b)))).sort((a, b) => a - b);
    this.yard = own[own.length >> 1] || 0.1;   // how alike your own papers typically are
    this.ownSims = this.own.map(v => this.against(v));
    this.cache = new Map(); this.flat = new Map();
    this.collab = data.papers.map(p => data.areas.some(a => p.cat.startsWith(a)) ? p.authors.filter(a => data.coauthors.some(c => same(c, a) === 2)) : []);
  }
  static blend(s) { let a = 0, b = 0, c = 0; for (const x of s) if (x > a) { c = b; b = a; a = x; } else if (x > b) { c = b; b = x; } else if (x > c) c = x; return 0.7 * a + 0.2 * b + 0.1 * c; }
  weigh(c) {
    const v = new Map(); let size = 0;
    for (const [t, n] of c) { const x = (1 + Math.log(n)) * (this.idf.get(t) ?? this.unseen) * (t.includes(' ') ? 1.3 : 1); v.set(t, x); size += x * x; }
    size = Math.sqrt(size) || 1; for (const [t, x] of v) v.set(t, x / size); return v;
  }
  vector(p) { const i = this.at.get(p.id); return i === undefined ? this.weigh(terms(p)) : this.vec[i]; }
  against(v) { const s = new Float64Array(this.papers.length); for (const [t, x] of v) { const l = this.post.get(t); if (l) for (let i = 0; i < l.length; i += 2) s[l[i]] += x * l[i + 1]; } return s; }
  ref(p) { let r = this.cache.get(p.id); if (!r) { const v = this.vector(p); this.cache.set(p.id, r = { p, v, s: this.against(v) }); } return r; }
  has(i, phrase) { let f = this.flat.get(i); if (f === undefined) { const p = this.papers[i]; this.flat.set(i, f = ' ' + words(p.title, true).join(' ') + ' | ' + words(p.abstract, true).join(' ') + ' '); } return f.includes(' ' + phrase + ' '); }
  // What a paper's reference list adds to its score or takes away. Without one yet, words alone decide.
  byRefs(p, s) {
    const r = p.r; if (!r) return 0; let x = s;
    if (!r.n && r.of >= 15) x *= 0.6; else if (r.b < 0.004 && r.of >= 10) x *= 0.8;      // similar words, but another literature
    if (r.n >= 2) x += Math.min(REFMOST, REFS * r.b);
    if (r.to) x = Math.max(x, RELATED) + CITED;
    return x - s;
  }
  // liked, disliked: papers. boost, mute: phrases. Gives one row for each paper, in order.
  rank({ liked = [], disliked = [], boost = [], mute = [] } = {}) {
    const L = liked.map(p => this.ref(p)), D = disliked.map(p => this.ref(p)), n = this.papers.length, S = new Array(this.own.length), rows = new Array(n);
    const B = boost.map(t => [t, words(t, true).join(' ')]).filter(x => x[1]), M = mute.map(t => [t, words(t, true).join(' ')]).filter(x => x[1]);
    const base = new Float64Array(n), refs = new Float64Array(n);
    for (let i = 0; i < n; i++) { for (let k = 0; k < S.length; k++) S[k] = this.ownSims[k][i]; base[i] = Ranker.blend(S) / this.yard; const x = this.byRefs(this.papers[i], base[i]); base[i] += x; refs[i] = x; }
    // What the listed papers share with a marked one anyway, so that a like or dislike moves its own kind and not the whole field.
    const listed = []; for (let i = 0; i < n; i++) if (base[i] >= RELATED) listed.push(i);
    const usual = l => l.map(d => listed.reduce((s, i) => s + d.s[i], 0) / (listed.length || 1)), uL = usual(L), uD = usual(D);
    // How far a paper is moved by the marked one it resembles most.
    const tug = (marked, u, i, id) => { let x = 0, from = null; marked.forEach((d, k) => { const y = d.s[i] - u[k]; if (d.p.id !== id && y > x) { x = y; from = d.p; } }); return [x / this.yard, from]; };
    for (let i = 0; i < n; i++) {
      const p = this.papers[i], collab = this.collab[i], bonus = collab.length ? BONUS : 0;
      let s = base[i], best = -1, near = null, mine = null, how = 'own';
      for (let k = 0; k < S.length; k++) if ((S[k] = this.ownSims[k][i]) > best) { best = S[k]; mine = near = this.mine[k]; }
      if (L.length) {
        const all = S.slice(); for (const l of L) if (l.p.id !== p.id) { const x = LIKE * l.s[i]; all.push(x); if (x > best) { best = x; near = l.p; how = 'liked'; } }
        s = Math.max(0, Ranker.blend(all) / this.yard + refs[i]);
      }
      const [pull, fan] = tug(L, uL, i, p.id); let [push, from] = tug(D, uD, i, p.id); push *= PUSH; if (push < 0.03) from = null;
      if (how === 'own' && PULL * pull >= 0.05) { near = fan; how = 'both'; }
      const up = B.filter(t => this.has(i, t[1])).map(t => t[0]), muted = M.filter(t => this.has(i, t[1])).map(t => t[0]);
      s = Math.max(0, s + PULL * pull - push) + BOOST * Math.min(2, up.length);
      const order = s + bonus;
      rows[i] = { p, i, order, base: base[i] + bonus, collab, near, mine, how, up, muted, from, tier: s >= CLOSE ? 'close' : s >= RELATED ? 'related' : collab.length ? 'coauthor' : '' };
    }
    return rows.sort((a, b) => b.order - a.order || (a.p.id < b.p.id ? -1 : 1));
  }
  // The strongest words that two papers share
  shared(p, q, own) {
    const v = this.vector(p), u = own ? this.own[this.mine.indexOf(q)] : this.vector(q), hit = [];
    for (const [t, x] of v) { const y = u.get(t); if (y) hit.push([t, x * y]); }
    return Ranker.pick(hit.sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]), 4);
  }
  static pick(list, n) { const out = [], used = new Set(); for (const t of list) { const w = t.split(' '); if (w.some(x => used.has(x))) continue; w.forEach(x => used.add(x)); out.push(t); if (out.length === n) break; } return out; }
  // Papers that belong together, by average similarity
  groups(ps) {
    const V = ps.map(p => this.vector(p)), n = ps.length, sim = V.map((a, i) => V.map((b, j) => i === j ? 1 : cosine(a, b)));
    let C = ps.map((_, i) => [i]);
    const link = (a, b) => { let s = 0; for (const i of a) for (const j of b) s += sim[i][j]; return s / (a.length * b.length); };
    for (;;) {
      let best = 0.9 * this.yard, at = null;
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const s = link(C[i], C[j]); if (s > best) { best = s; at = [i, j]; } }
      if (!at) break; C[at[0]] = C[at[0]].concat(C[at[1]]); C.splice(at[1], 1);
    }
    const all = new Map(); for (const v of V) for (const t of v.keys()) all.set(t, (all.get(t) || 0) + 1);
    return C.filter(c => c.length > 1).sort((a, b) => b.length - a.length).map(c => {
      const sum = new Map(), seen = new Map();
      for (const i of c) for (const [t, x] of V[i]) { sum.set(t, (sum.get(t) || 0) + x); seen.set(t, (seen.get(t) || 0) + 1); }
      // Words the other papers use too say little about this group.
      const top = [...sum].filter(([t]) => seen.get(t) >= Math.max(2, c.length / 3)).map(([t, x]) => [t, x * seen.get(t) * Math.max(0.05, 1.1 - (all.get(t) - seen.get(t)) / Math.max(1, n - c.length) * 2)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      const pairs = top.filter(t => t.includes(' '));
      const whole = t => { const [x, y] = t.split(' '), k = seen.get(t) * 0.9;      // "matter annihilation" is part of "dark matter annihilation"
        const pre = pairs.find(u => u !== t && u.endsWith(' ' + x) && c.filter(i => V[i].has(t) && V[i].has(u)).length >= k); return !pre ? t : pre.startsWith(y + ' ') ? pre : pre.split(' ')[0] + ' ' + t; };
      let name = Ranker.pick(pairs.slice(0, 12).map(whole), 2); if (!name.length) name = Ranker.pick(top.filter(t => t.length > 4), 2);
      return { papers: c.map(i => ps[i]), terms: name };
    });
  }
  // Places on a map. Each paper is tied to the few it resembles most; ties pull, and everything else pushes apart.
  layout(vs) {
    const n = vs.length; if (n < 2) return { places: vs.map(() => [0, 0]), ties: [] };
    const sim = vs.map((a, i) => vs.map((b, j) => i === j ? 0 : cosine(a, b))), ties = new Map();
    sim.forEach((row, i) => row.map((x, j) => [x, j]).sort((a, b) => b[0] - a[0]).slice(0, 2).forEach(([x, j], k) => { if (x > (k ? 0.9 : 0.4) * this.yard) ties.set(Math.min(i, j) + ' ' + Math.max(i, j), [i, j, x]); }));
    const d = vs.map((a, i) => vs.map((b, j) => i === j ? 0 : Math.sqrt(Math.max(0.02, 1 - Math.min(1, sim[i][j] / 0.5)))));
    const sq = d.map(r => r.map(x => x * x)), rm = sq.map(r => r.reduce((a, b) => a + b) / n), gm = rm.reduce((a, b) => a + b) / n;
    const B = sq.map((r, i) => r.map((x, j) => -0.5 * (x - rm[i] - rm[j] + gm))), axes = [];
    for (let k = 0; k < 2; k++) {
      let v = Array.from({ length: n }, (_, i) => Math.sin((i + 1) * (k ? 2.7 : 1.3)));
      for (let it = 0; it < 80; it++) {
        const w = B.map(r => r.reduce((s, x, j) => s + x * v[j], 0));
        for (const a of axes) { const q = a.reduce((s, x, i) => s + x * w[i], 0); a.forEach((x, i) => { w[i] -= q * x; }); }
        const m = Math.hypot(...w) || 1; v = w.map(x => x / m);
      }
      axes.push(v);
    }
    const lam = axes.map(v => Math.sqrt(Math.max(1e-3, v.reduce((s, x, i) => s + x * B[i].reduce((t, y, j) => t + y * v[j], 0), 0))));
    let P = vs.map((_, i) => [axes[0][i] * lam[0], axes[1][i] * lam[1]]);
    const E = [...ties.values()], most = Math.max(...E.map(e => e[2]), 1e-6), big = Math.sqrt(n), far = Math.max(...P.map(a => Math.hypot(...a))) || 1;
    P = P.map(([x, y]) => [x / far * big, y / far * big]);
    for (let it = 0, steps = 400; it < steps; it++) {
      const F = P.map(([x, y]) => [-0.12 * x, -0.12 * y]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const x = P[i][0] - P[j][0], y = P[i][1] - P[j][1], q = 1 / (x * x + y * y + 1e-4); F[i][0] += x * q; F[i][1] += y * q; F[j][0] -= x * q; F[j][1] -= y * q; }
      for (const [i, j, w] of E) { const x = P[i][0] - P[j][0], y = P[i][1] - P[j][1], q = Math.hypot(x, y) * (0.4 + 1.2 * w / most); F[i][0] -= x * q; F[i][1] -= y * q; F[j][0] += x * q; F[j][1] += y * q; }
      const cap = 0.25 * big * (1 - it / steps) ** 1.5; P = P.map((a, i) => { const f = Math.hypot(...F[i]) || 1, m = Math.min(cap, 0.2 * f) / f; return [a[0] + F[i][0] * m, a[1] + F[i][1] * m]; });
    }
    return { places: P, ties: E };
  }
}
globalThis.Rank = { Ranker, same, parts, words, terms, cosine, CLOSE, RELATED };
})();
