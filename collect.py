import json, gzip, time, urllib.parse, urllib.request, datetime as dt
A = "https://inspirehep.net/api/literature?"
def get(**k):
    for n in range(4):
        time.sleep(1.5)
        try:
            t = time.time()
            with urllib.request.urlopen(urllib.request.Request(A + urllib.parse.urlencode(k), headers={"User-Agent": "personal-paper-list/1.0"}), timeout=120) as r:
                b = r.read(); print(k.get("q", "")[:90], k.get("page"), len(b), round(time.time() - t, 1), r.headers.get("Access-Control-Allow-Origin"), flush=True); return json.loads(b)
        except Exception as e:
            print("trouble", e, flush=True); time.sleep(20 * (n + 1))
    return {"hits": {"total": -1, "hits": []}}
out = {}
F = "titles.title,authors.full_name,arxiv_eprints,earliest_date,preprint_date,legacy_creation_date,number_of_references,references.record,references.reference.arxiv_eprint,citation_count,control_number,abstracts.value"
out["mine"] = get(q="a Duncan.Rocha.1", size=50, fields=F)
out["citing"] = []
p = 1
while True:
    r = get(q="refersto:author:Duncan.Rocha.1", size=100, page=p, sort="mostrecent", fields=F); out["citing"] += r["hits"]["hits"]
    if len(r["hits"]["hits"]) < 100: break
    p += 1
# the last 40 days of listings, a day at a time: how soon do references appear?
out["recent"] = {}
day = dt.date(2026, 12, 24)
for k in range(0, 40):
    d = day - dt.timedelta(days=k)
    for arch in ("hep-ph", "hep-th"):
        r = get(q=f"arxiv_eprints.categories:{arch} and de {d}", size=250, fields="arxiv_eprints,number_of_references,references.record,references.reference.arxiv_eprint,control_number,preprint_date"); out["recent"][f"{d} {arch}"] = r["hits"]
with gzip.open("inspire.json.gz", "wt") as f: json.dump(out, f)
