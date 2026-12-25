// Writes docs/older.json: the listings of the last 15 months or more, as short word lists, for "More like this".
// It isn't kept in the repository. The page loads it only when you ask for papers like another one.
import fs from 'node:fs'; import zlib from 'node:zlib';
(0, eval)(fs.readFileSync(new URL('docs/rank.js', import.meta.url), 'utf8'));
const read = f => fs.readFileSync(new URL(f, import.meta.url)), KEEP = 12;
let filed = {}; try { filed = JSON.parse(read('filed.json')); } catch { /* they show with no topic */ }
const all = Object.values(JSON.parse(zlib.gunzipSync(read('listings.json.gz'))).papers), page = JSON.parse(read('docs/papers.json')), now = new Set(page.papers.map(p => p.id)), names = page.topics.map(t => t.id);
const counts = all.map(p => Rank.terms(p)), df = new Map(); for (const c of counts) for (const t of c.keys()) df.set(t, (df.get(t) || 0) + 1);
const idf = t => Math.log((all.length + 1) / (df.get(t) + 0.5)), at = new Map(), terms = [], papers = [];
all.forEach((p, i) => {
  if (now.has(p.id)) return;
  let v = [...counts[i]].map(([t, n]) => [t, (1 + Math.log(n)) * idf(t) * (t.includes(' ') ? 1.3 : 1)]); const size = Math.hypot(...v.map(x => x[1])) || 1;
  v = v.filter(x => df.get(x[0]) > 2).sort((a, b) => b[1] - a[1]).slice(0, KEEP);
  const w = v.flatMap(([t, x]) => { if (!at.has(t)) { at.set(t, terms.length); terms.push(t); } return [at.get(t), Math.round(1000 * x / size)]; });
  papers.push([p.id, p.title, p.authors.slice(0, 4).join('; '), Math.max(0, p.authors.length - 4), p.cat, p.date, names.indexOf(filed[p.id]), w]);
});
fs.writeFileSync(new URL('docs/older.json', import.meta.url), JSON.stringify({ made: page.updated, terms, idf: terms.map(t => Math.round(100 * idf(t))), papers }));
console.log(papers.length, 'older papers,', terms.length, 'words');
