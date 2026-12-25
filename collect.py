import json, datetime as dt, time, sys, cites, update as u
t = time.time(); ask = cites.Inspire(); cites.PAUSE = 1.0
P = json.load(open("docs/papers.json"))["papers"]
kept, trouble = cites.read(ask, u.load("config.json")["inspire_author"], P, dt.date(2026, 12, 25))
print("DONE", ask.asked, round(time.time() - t), len(kept["refs"]), len(kept["who"]), trouble, sum(len(w) for w in kept["who"].values()))
