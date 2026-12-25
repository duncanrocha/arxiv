// Keeps your feedback the same on every device, through one file in a private GitHub repository of yours.
// The key stays in this browser. It is sent to api.github.com and nowhere else, and it is never in a backup.
'use strict';
(() => {
const KEY = 'paper-list-sync', API = 'https://api.github.com/repos/', FILE = 'feedback.json', NAME = 'arxiv-feedback';
const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname)?.[1] || 'duncanrocha';
const S = { state: 'off', text: '', at: 0, repo: `${owner}/${NAME}` };
let conf = null, sha = null, seen = null, checked = false, busy = null, again = false, dirty = false, timer, ears = [], pause = 0;

class Stop extends Error { constructor(text, kind = 'fix') { super(text); this.kind = kind; } }      // fix: needs you. wait: passes by itself.
const show = (state, text = '') => { S.state = state; S.text = text; S.repo = conf?.repo || S.repo; S.added = conf?.added || ''; ears.forEach(f => f(S)); };
const readConf = () => { try { const c = JSON.parse(localStorage.getItem(KEY)); return c && typeof c.key === 'string' && typeof c.repo === 'string' ? c : null; } catch { return null; } };

async function call(c, path, opt = {}, accept = 'application/vnd.github.object+json') {
  let r; try { r = await fetch(API + c.repo + path, { ...opt, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: accept, Authorization: 'Bearer ' + c.key } }); }
  catch { throw new Stop('GitHub can’t be reached. Your changes are kept here and sync once it can.', 'wait'); }
  if (r.ok) return r;
  if (r.status === 401) throw new Stop('GitHub refused the key. It may have expired or been deleted, so make a new one and paste it below.');
  if (r.status === 429 || (r.status === 403 && (r.headers.get('retry-after') || r.headers.get('x-ratelimit-remaining') === '0'))) { pause = Date.now() + 1000 * Math.min(3600, Number(r.headers.get('retry-after')) || 600); throw new Stop('GitHub asked for a pause. Your changes are kept here and sync later.', 'wait'); }
  if (r.status >= 500) throw new Stop('GitHub had a problem. Your changes are kept here and sync later.', 'wait');
  return r;
}
const lost = c => new Stop(`The key can’t open ${c.repo}. Check the repository’s name, and that you gave the key access to it.`);
async function check(c) {                 // the repository must be there, and private
  const r = await call(c, ''); if (!r.ok) throw lost(c);
  if ((await r.json()).private !== true) throw new Stop(`${c.repo} is public, so nothing was sent. Make it private in its settings on GitHub.`);
}
const plain = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), x => x.charCodeAt(0)));
const coded = t => { const b = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
async function pull(c) {                  // what the repository holds now
  const r = await call(c, '/contents/' + FILE);
  if (r.status === 404) { await check(c); return { sha: null, text: null }; }
  if (r.status === 403) throw new Stop('The key can’t read the repository’s files. Give it the permission Contents: Read and write.');
  if (!r.ok) throw new Stop('GitHub had a problem. Your changes are kept here and sync later.', 'wait');
  const d = await r.json(); if (d.sha === sha && seen !== null) return { sha, text: seen };
  let text; if (d.encoding === 'base64' && (d.content || !d.size)) text = plain(d.content);
  else { const b = await call(c, '/git/blobs/' + d.sha, {}, 'application/vnd.github.raw+json'); if (!b.ok) throw new Stop('GitHub had a problem. Your changes are kept here and sync later.', 'wait'); text = await b.text(); }
  return { sha: d.sha, text };
}
async function round(c) {                 // take in what others wrote, then write back what is new
  if (!checked) { await check(c); checked = true; }
  let got = 0;
  for (let n = 0; n < 6; n++) {
    const there = await pull(c); let same = '';
    if (there.text !== null) {
      let d; try { d = JSON.parse(there.text); } catch {} if (d?.kind !== 'paper-list') throw new Stop(`${FILE} in ${c.repo} isn’t readable, so nothing was changed. GitHub keeps its earlier versions.`);
      got += Store.load(d, true); same = Store.tidy(d);
    }
    sha = there.sha; seen = there.text; dirty = false;
    const mine = Store.dump(); if (mine === same) return got;
    const r = await call(c, '/contents/' + FILE, { method: 'PUT', body: JSON.stringify({ message: 'Update feedback', content: coded(mine), ...(sha ? { sha } : {}) }) });
    if (r.ok) { sha = (await r.json()).content.sha; seen = mine; return got; }
    if (r.status === 403 || r.status === 404) { checked = false; await check(c); throw new Stop('The key can read the repository but not write to it. Give it the permission Contents: Read and write.'); }
    sha = seen = null; if (r.status !== 409 && r.status !== 422) throw new Stop('GitHub had a problem. Your changes are kept here and sync later.', 'wait');
    await new Promise(f => setTimeout(f, 200 + Math.random() * 600 * (n + 1)));      // another device wrote first: read again and merge
  }
  dirty = true; throw new Stop('Another device is writing at the same time. This one tries again shortly.', 'wait');
}
async function now() {
  if (!conf) return; if (busy) { again = true; return busy; } if (Date.now() < pause) return;
  clearTimeout(timer); const c = conf; show('busy');
  busy = (async () => { try { await round(c); if (conf === c) { S.at = Date.now(); show('on'); } } catch (e) { dirty = true; if (!(e instanceof Stop)) console.error(e); if (conf === c) show(e.kind === 'fix' ? 'fix' : 'wait', e instanceof Stop ? e.message : 'Syncing hit a problem. Your changes are kept here.'); } })();
  await busy; busy = null; if (again || dirty) { again = false; if (S.state === 'on') later(500); else if (S.state === 'wait') later(60000); }
}
const later = ms => { clearTimeout(timer); timer = setTimeout(now, ms); };
async function connect(repo, key) {       // tries the key first, and keeps it only if it works
  repo = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, ''); key = key.trim(); if (!repo.includes('/')) repo = `${owner}/${repo}`;
  if (!/^[\w-]+\/[\w.-]+$/.test(repo)) return { bad: 'Type the repository’s name, like ' + NAME + '.' };
  if (/^gh[a-z]_/.test(key)) return { bad: 'That’s a different kind of key, and it may open all your repositories. Make a fine-grained one, which starts with github_pat_.' };
  if (!/^github_pat_\w{20,}$/.test(key)) return { bad: 'That doesn’t look like the whole key. It starts with github_pat_.' };
  if (busy) await busy; const old = [conf, sha, seen, checked], c = { repo, key, added: new Date().toISOString().slice(0, 10) }; sha = seen = null; checked = false; pause = 0;
  try { const got = await round(c); conf = c; let kept = true; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { kept = false; } navigator.storage?.persist?.().catch(() => {}); S.at = Date.now(); show('on'); return { got, kept }; }
  catch (e) { [conf, sha, seen, checked] = old; if (!(e instanceof Stop)) console.error(e); return { bad: e instanceof Stop ? e.message : 'Something went wrong, so the key wasn’t kept.' }; }
}
function forget() { clearTimeout(timer); conf = sha = seen = null; checked = dirty = again = false; try { localStorage.removeItem(KEY); } catch {} show('off'); }

Store.onChange(remote => { if (!conf || remote) return; dirty = true; if (!busy) later(S.state === 'fix' ? 60000 : 3000); });
document.addEventListener('visibilitychange', () => { if (!conf) return; if (document.hidden ? dirty : Date.now() - S.at > 20000) now(); });
addEventListener('online', () => now());
addEventListener('storage', e => { if (e.key !== KEY) return; const c = readConf(); if (c?.key === conf?.key && c?.repo === conf?.repo) return; sha = seen = null; checked = false; conf = c; c ? now() : show('off'); });
setInterval(() => { if (conf && !document.hidden && S.state !== 'fix') now(); }, 300000);
globalThis.Sync = { connect, forget, now, state: S, name: NAME, owner, onState: f => { ears.push(f); f(S); }, start() { conf = readConf(); if (conf) now(); else show('off'); } };
})();
