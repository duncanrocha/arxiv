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
for q in ["pospelov", "maxim posp", "authorautocomplete:maxim posp", "authorautocomplete:posp", "wang", "isaac wang", "Isaac R. Wang", "name:pospelov", "müller t", "leane", "rebecca le", "witten"]:
    for f in ["&fields=name,positions,arxiv_categories,control_number,ids", ""][:1 if q != "pospelov" else 2]:
        d, t, c = get("authors?size=8&q=" + urllib.parse.quote(q) + f); out[q + ("" if f else " FULL")] = d
        print("Q", q, t, c, len(json.dumps(d)), d.get("error"), [((h["metadata"].get("name") or {}).get("preferred_name") or (h["metadata"].get("name") or {}).get("value"), [p.get("institution") for p in (h["metadata"].get("positions") or [])[:1]], h["metadata"].get("arxiv_categories")) for h in d.get("hits", {}).get("hits", [])] if "error" not in d else d.get("body"), flush=True)
P = json.load(open("docs/papers.json"))["papers"]
by = {}
for day in ("2026-12-24", "2026-12-23", "2026-12-21", "2026-12-17", "2026-12-10", "2026-11-30"):
    ids = [p["id"] for p in P if p["date"] == day][:40]
    d, t, c = get("literature?size=50&fields=arxiv_eprints.value,authors.full_name,authors.record,authors.bai,authors.ids&q=" + urllib.parse.quote(" or ".join("arxiv:" + i for i in ids)))
    n = k = b = 0
    for h in d.get("hits", {}).get("hits", []):
        for a in h["metadata"].get("authors", [])[:30]: n += 1; k += "record" in a; b += "bai" in a
    by[day] = d; print("COVER", day, t, len(ids), len(d.get("hits", {}).get("hits", [])), "authors", n, "with record", k, "bai", b, flush=True)
out["by"] = by
with gzip.open("probe.json.gz", "wt") as f: json.dump(out, f)
