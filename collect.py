import json, time, datetime as dt, cites
P = json.load(open("docs/papers.json"))["papers"]
for run in (1, 2):
    a, t = cites.Inspire(), time.time()
    k, bad = cites.read(a, "Duncan.Rocha.1", P, dt.date(2026, 12, 25))
    print("run", run, "requests", a.asked, "seconds", round(time.time() - t), "refs", len(k["refs"]), "of", len(P), "works", len(k["works"]), "citing", len(k["citing"]), "mine", len(k["mine"]), bad, flush=True)
