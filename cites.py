"""Who cites you, and which papers cite the same work you do. Reads INSPIRE's public interface.

What was read is kept in cites.json.gz, which the job carries from run to run, so each paper's references are asked for
once they exist and not again. INSPIRE allows 15 requests in 5 seconds; this makes one about every 2.
"""
import datetime as dt, gzip, json, math, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://inspirehep.net/api/literature?"
AGENT = "personal-paper-list/1.0 (runs once or twice a day)"
PAUSE, BATCH, MOST = 1.5, 40, 120       # seconds, papers to a request, requests to a run
SAME = 2                                # shared references a match needs


class Inspire:
    def __init__(self):
        self.asked = 0

    def get(self, q, fields, size=250, page=1, **more):
        if self.asked >= MOST:
            raise RuntimeError("enough requests for one run")
        url = API + urllib.parse.urlencode(dict(q=q, fields=fields, size=size, page=page, **more))
        for n in range(3):
            time.sleep(PAUSE + 15 * n)
            self.asked += 1
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=90) as r:
                    return [h["metadata"] for h in json.load(r)["hits"]["hits"]]
            except Exception as e:
                print("  INSPIRE:", e, file=sys.stderr)
                if n == 2:
                    raise


def refs(m):
    return sorted({int(r["record"]["$ref"].rsplit("/", 1)[-1]) for r in m.get("references", []) if r.get("record")})


def eprint(m):
    return (m.get("arxiv_eprints") or [{}])[0].get("value", "")


def clean(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


def flip(n):
    return " ".join(reversed([x.strip() for x in n.split(",", 1)])) if "," in n else n


def who(m):
    """The authors as INSPIRE lists them, each with the number of their INSPIRE profile."""
    return [[flip(a.get("full_name", "")), int((a.get("record") or {}).get("$ref", "/0").rsplit("/", 1)[-1])] for a in m.get("authors", [])[:80]]


def profiles(authors, listed, same):
    """The profile number of each author on arXiv, in the same order, or 0."""
    return [listed[i][1] if i < len(listed) and same(listed[i][0], a) else next((r for n, r in listed if same(n, a) == 2), 0) for i, a in enumerate(authors)]


def read(ask, author, papers, today):
    """Brings the kept copy up to date. Whatever fails keeps its earlier state."""
    file = os.path.join(HERE, "cites.json.gz")
    try:
        with gzip.open(file, "rt", encoding="utf-8") as f:
            kept = json.load(f)
    except (OSError, ValueError):
        kept = dict(refs={}, works={}, mine=[], citing=[])
    kept.setdefault("who", {})
    trouble = []

    def part(do):
        try:
            do()
        except Exception as e:
            trouble.append(repr(e))

    def mine():
        got = ask.get("a " + author, "control_number,titles.title,arxiv_eprints.value,references.record,authors.full_name,authors.record", 100)
        if got:
            kept["mine"] = [dict(rec=m["control_number"], id=eprint(m), title=clean(m["titles"][-1]["title"]), refs=refs(m), who=who(m)) for m in got]

    def citing():
        got, page = [], 1
        while True:
            new = ask.get("refersto:author:" + author, "control_number,titles.title,authors.full_name,arxiv_eprints,abstracts.value,earliest_date,references.record", 100, page, sort="mostrecent")
            got += new
            page += 1
            if len(new) < 100:
                break
        if got:
            kept["citing"] = [dict(rec=m["control_number"], id=eprint(m), cat=((m.get("arxiv_eprints") or [{}])[0].get("categories") or [""])[0], title=clean(m["titles"][-1]["title"]),
                                   authors=[flip(a["full_name"]) for a in m.get("authors", [])], date=m.get("earliest_date", ""), abstract=clean((m.get("abstracts") or [{}])[0].get("value")), refs=refs(m)) for m in got]

    def listed():
        live = {p["id"] for p in papers}
        for k in ("refs", "who"):
            kept[k] = {i: r for i, r in kept[k].items() if i in live}
        want = sorted(live - (set(kept["refs"]) & set(kept["who"])), reverse=True)          # newest first
        for k in range(0, len(want), BATCH):
            for m in ask.get(" or ".join("arxiv:" + i for i in want[k:k + BATCH]), "arxiv_eprints.value,references.record,authors.full_name,authors.record", BATCH + 10):
                r, w = refs(m), who(m)
                for e in m.get("arxiv_eprints", []):
                    if e["value"] in live and r:
                        kept["refs"][e["value"]] = r
                    if e["value"] in live and w:
                        kept["who"][e["value"]] = w

    def works():
        need = sorted({x for m in kept["mine"] for x in m["refs"]} - {int(k) for k, w in kept["works"].items() if w["read"] > (today - dt.timedelta(days=60)).isoformat()})
        for k in range(0, len(need), BATCH):
            for m in ask.get(" or ".join(f"recid:{i}" for i in need[k:k + BATCH]), "control_number,titles.title,authors.full_name,collaborations.value,arxiv_eprints.value,citation_count,earliest_date", BATCH + 10):
                who = (m.get("collaborations") or [{}])[0].get("value") or (m.get("authors") or [{}])[0].get("full_name", "").split(",")[0]
                kept["works"][str(m["control_number"])] = dict(title=clean(m["titles"][-1]["title"]), who=who, many=len(m.get("authors", [])) > 1 and not m.get("collaborations"), id=eprint(m), count=m.get("citation_count", 0),
                                                               year=m.get("earliest_date", "")[:4], read=today.isoformat())

    for do in (mine, citing, listed, works):
        part(do)
    with gzip.open(file + ".tmp", "wt", encoding="utf-8") as f:
        json.dump(kept, f, ensure_ascii=False)
    os.replace(file + ".tmp", file)
    return kept, trouble


def match(kept, order):
    """How much each new paper's reference list has in common with those of your papers. order: your papers as the page lists them.

    A reference that many recent papers share counts for little, and so does one with thousands of citations.
    """
    mine = [next((m for m in kept["mine"] if (o["id"] and m["id"] == o["id"]) or same_title(m["title"], o["title"])), None) for o in order]
    lists = kept["refs"]
    df = {}
    for r in lists.values():
        for x in r:
            df[x] = df.get(x, 0) + 1

    def weight(x):
        count = kept["works"].get(str(x), {}).get("count", 0)
        return math.log((len(lists) + 1) / (df.get(x, 0) + 1.5)) / (1 + math.log10(1 + count / 300))

    def vector(r):
        v = {x: max(0.0, weight(x)) for x in r}
        size = math.sqrt(sum(w * w for w in v.values())) or 1
        return {x: w / size for x, w in v.items()}

    own = [vector(m["refs"]) if m else {} for m in mine]
    recs = {m["rec"]: k for k, m in enumerate(mine) if m}
    out, used = {}, set()
    for i, r in lists.items():
        v = vector(r)
        s = [sum(w * o[x] for x, w in v.items() if x in o) for o in own]
        top = sorted(s, reverse=True) + [0, 0, 0]
        k = s.index(max(s)) if s else 0
        both = sorted((x for x in v if s and x in own[k]), key=lambda x: -v[x] * own[k][x])
        q = dict(b=round(0.7 * top[0] + 0.2 * top[1] + 0.1 * top[2], 4), n=len(both), of=len(r))
        if len(both) >= SAME:
            q.update(k=k, w=both[:3])
            used.update(both[:3])
        to = sorted({recs[x] for x in r if x in recs})
        if to:
            q["to"] = to
        out[i] = q
    names = {str(x): [w["who"] + (" et al." if w["many"] and w["who"] else ""), w["year"], w["title"], w["id"]] for x in used if (w := kept["works"].get(str(x)))}
    return out, names


def same_title(a, b):
    f = lambda s: re.sub(r"[^a-z]", "", re.sub(r"\\[a-z]+|\$", "", s.lower()))
    return f(a)[:60] == f(b)[:60]


def page(kept, order, me, same, topic):
    """docs/citing.json: every paper that cites yours, newest first."""
    recs = {m["rec"]: next((k for k, o in enumerate(order) if (o["id"] and m["id"] == o["id"]) or same_title(m["title"], o["title"])), -1) for m in kept["mine"]}
    rows, off = [], 0
    for c in sorted(kept["citing"], key=lambda c: (c["date"], c["rec"]), reverse=True):
        to = sorted({recs[x] for x in c["refs"] if recs.get(x, -1) >= 0})
        if not c["id"]:
            off += 1
            continue
        rows.append(dict(id=c["id"], title=c["title"], authors=c["authors"][:20], **({"more": len(c["authors"]) - 20} if len(c["authors"]) > 20 else {}), cat=c["cat"],
                         date=c["date"] if len(c["date"]) == 10 else c["date"][:7] + "-01" if len(c["date"]) >= 7 else "", to=to, self=any(same(me, a) for a in c["authors"]), topic=topic(c), abstract=c["abstract"]))
    return dict(papers=rows, elsewhere=off)
