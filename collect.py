import json, gzip, time, urllib.parse, urllib.request, urllib.error
B = "https://inspirehep.net/api/"
def get(u):
    time.sleep(0.8)
    try:
        t = time.time()
        with urllib.request.urlopen(urllib.request.Request(B + u, headers={"User-Agent": "personal-paper-list/1.0"}), timeout=60) as r:
            d = json.load(r); return d, round(time.time() - t, 2), r.headers.get("Access-Control-Allow-Origin")
    except Exception as e: return dict(error=getattr(e, "code", 0) or repr(e), body=(e.read()[:300].decode() if hasattr(e, "read") else "")), 0, 0
out = {}
def names(d): return [((h["metadata"].get("name") or {}).get("preferred_name") or (h["metadata"].get("name") or {}).get("value"), h["metadata"].get("control_number"), (h["metadata"].get("positions") or [{}])[0].get("institution"), h["metadata"].get("arxiv_categories")) for h in d.get("hits", {}).get("hits", [])]
for q in ["rebecca le*", "name.value:le* and name.value:rebecca", "name.value:Leane*", "name.preferred_name:rebecca name.preferred_name:le*", "names.name_variants:rebecca le", "wei wang", "duncan rocha", "Le, Rebecca", "pospe*"]:
    d, t, c = get("authors?size=25&q=" + urllib.parse.quote(q) + "&fields=name,positions,arxiv_categories,control_number,ids"); out[q] = d
    print("Q", q, t, len(json.dumps(d)), d.get("error"), d.get("body"), d.get("hits", {}).get("total"), names(d)[:12], flush=True)
P = json.load(open("docs/papers.json"))["papers"]; CO = json.load(open("profile.json"))
want = sorted({a for p in CO["papers"] for a in p["authors"] if a != CO["me"]}) + ["Maxim Pospelov", "Rebecca K. Leane", "Isaac R. Wang", "Bradley J. Kavanagh", "Tongyan Lin", "Dan Hooper", "Marco Cirelli", "Josef Pradler", "John F. Beacom", "Tracy R. Slatyer", "Pedro A. N. Machado", "Kevin J. Kelly"]
last = lambda n: n.split()[-1].lower()
hit = [p for p in P if any(a in want for a in p["authors"])][:80]; print("PAPERS", len(hit), want, flush=True)
seen = {}
for k in range(0, len(hit), 40):
    d, t, c = get("literature?size=50&fields=arxiv_eprints.value,authors.full_name,authors.record,authors.curated_relation,authors.affiliations.value&q=" + urllib.parse.quote(" or ".join("arxiv:" + p["id"] for p in hit[k:k + 40]))); out["lit%d" % k] = d
    for h in d.get("hits", {}).get("hits", []):
        for a in h["metadata"].get("authors", []):
            n = " ".join(reversed([x.strip() for x in a["full_name"].split(",")][:2]))
            if n in want: seen.setdefault(n, []).append((a.get("record", {}).get("$ref", "").split("/")[-1], a.get("curated_relation"), h["metadata"]["arxiv_eprints"][0]["value"]))
rec = {}
for n in want:
    if n in seen:
        d, t, c = get("authors?size=8&q=" + urllib.parse.quote(n) + "&fields=name,positions,arxiv_categories,control_number"); rec[n] = names(d); print("WHO", n, seen[n], names(d)[:3], flush=True)
r = next((x[1] for x in rec.get("Maxim Pospelov", []) if x[0] == "Maxim Pospelov"), 1009098); s2 = next((x[1] for x in rec.get("Rebecca K. Leane", [])), 1342185)
F = "&sort=mostrecent&size=25&fields=titles.title,authors.full_name,authors.record,arxiv_eprints,earliest_date"
for q in [f"authors.record.$ref:{r}", f"authors.record.$ref:{r} or authors.record.$ref:{s2}", f"(authors.record.$ref:{r} or authors.record.$ref:{s2}) and de > 2026-11-24", f"authors.recid:{r}", f"a {r}", "a M.Pospelov.1"]:
    d, t, c = get("literature?q=" + urllib.parse.quote(q) + F); out["L " + q] = d
    print("LIT", q, t, len(json.dumps(d)), d.get("error"), d.get("body"), d.get("hits", {}).get("total"), [(h["metadata"].get("earliest_date"), (h["metadata"].get("arxiv_eprints") or [{}])[0].get("value"), h["metadata"]["titles"][0]["title"][:40]) for h in d.get("hits", {}).get("hits", [])[:4]], flush=True)
with gzip.open("probe.json.gz", "wt") as f: json.dump(out, f)
