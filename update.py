#!/usr/bin/env python3
"""Fetch new arXiv papers and write docs/papers.json. The page itself ranks them (docs/rank.js).

No AI service is used. Only the Python standard library is needed.
"""
import datetime as dt, html, json, os, re, sys, time, unicodedata
import urllib.error, urllib.parse, urllib.request, xml.etree.ElementTree as ET
import topics

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://export.arxiv.org/api/query"
RSS = "https://rss.arxiv.org/rss/"
INSPIRE = "https://inspirehep.net/api/literature"
AGENT = "personal-paper-list/1.0 (runs once or twice a day)"
PAUSE = 5          # arXiv asks for at least 3 seconds between requests
PAGE = 500
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom",
      "o": "http://a9.com/-/spec/opensearch/1.1/", "dc": "http://purl.org/dc/elements/1.1/"}


def path(*p):
    return os.path.join(HERE, *p)


def load(name, default=None):
    try:
        with open(path(*name.split("/")), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(name, data, **kw):
    tmp = path(*name.split("/")) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, **kw)
    os.replace(tmp, tmp[:-4])


def get(url, tries=5):
    """Read a page, waiting longer after each refusal."""
    for n in range(tries):
        time.sleep(PAUSE)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=90) as r:
                return r.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            wait = 30 * 2 ** n
            if getattr(e, "code", None) in (400, 404):
                raise
            after = (getattr(e, "headers", None) or {}).get("Retry-After", "")
            if str(after).isdigit():
                wait = max(wait, min(int(after), 600))
            print(f"  {e}; try {n + 1} of {tries}", file=sys.stderr)
            if n + 1 == tries:
                raise
            time.sleep(wait)


# ---------- reading papers ----------
def squash(s):
    return re.sub(r"\s+", " ", s or "").strip()


def bare_id(s):
    return re.sub(r"v\d+$", "", s.split("/abs/")[-1].split("oai:arXiv.org:")[-1].strip())


def parse_atom(raw):
    root = ET.fromstring(raw)
    out = []
    for e in root.findall("a:entry", NS):
        i = e.findtext("a:id", "", NS)
        if "/abs/" not in i:
            continue
        prim = e.find("x:primary_category", NS)
        out.append(dict(id=bare_id(i), title=squash(e.findtext("a:title", "", NS)),
                        abstract=squash(e.findtext("a:summary", "", NS)),
                        authors=[squash(a.findtext("a:name", "", NS)) for a in e.findall("a:author", NS)],
                        cat=prim.get("term") if prim is not None else "",
                        date=e.findtext("a:published", "", NS)[:10]))
    return out, int(root.findtext("o:totalResults", "0", NS) or 0)


def search(query):
    out, start, empty = {}, 0, 0
    while True:
        q = urllib.parse.urlencode(dict(search_query=query, start=start, max_results=PAGE,
                                        sortBy="submittedDate", sortOrder="descending"))
        got, total = parse_atom(get(API + "?" + q))
        if not got and start < total and empty < 3:   # arXiv sometimes sends an empty page
            empty += 1
            time.sleep(20)
            continue
        if not got and start < total:
            raise RuntimeError(f"arXiv sent {start} of {total} papers and then stopped")
        out.update((p["id"], p) for p in got)
        start += PAGE
        if start >= total or not got:
            return list(out.values())


def parse_rss(raw):
    out = []
    for it in ET.fromstring(raw).iter("item"):
        kind = it.findtext("x:announce_type", "", NS)
        if kind.startswith("replace"):
            continue
        d = it.findtext("description", "")
        m = re.search(r"Abstract:\s*(.*)", d, re.S)
        try:
            day = dt.datetime.strptime(it.findtext("pubDate", "")[:16].strip(), "%a, %d %b %Y").date().isoformat()
        except ValueError:
            day = dt.date.today().isoformat()
        out.append(dict(id=bare_id(it.findtext("guid", "") or it.findtext("link", "")), title=squash(it.findtext("title")),
                        abstract=squash(m.group(1) if m else d), cat=it.findtext("category", ""), date=day,
                        authors=[squash(a) for a in it.findtext("dc:creator", "", NS).split(",") if a.strip()]))
    return out


def fetch(cfg, people, today):
    since = today - dt.timedelta(days=cfg["days"])
    window = f"submittedDate:[{since:%Y%m%d}0000 TO {today:%Y%m%d}2359]"
    papers = {p["id"]: p for p in search("(" + " OR ".join("cat:" + c for c in cfg["categories"]) + ") AND " + window)}
    if not papers:
        raise RuntimeError("arXiv sent no papers")
    try:   # co-authors who post outside these categories
        ascii_names = [strip_accents(n) for n in people]
        for k in range(0, len(ascii_names), 12):
            q = " OR ".join(f'au:"{n}"' for n in ascii_names[k:k + 12])
            for p in search(f"({q}) AND {window}"):
                if who(people, p):
                    papers.setdefault(p["id"], p)
    except Exception as e:
        print("Co-author search skipped:", e, file=sys.stderr)
    return list(papers.values())


# ---------- your papers ----------
def refresh_profile(cfg, prof):
    """Ask INSPIRE for new papers of yours. Any problem leaves the saved profile as it is."""
    try:
        q = urllib.parse.urlencode(dict(q="a " + cfg["inspire_author"], size=250,
                                        fields="titles.title,abstracts.value,arxiv_eprints.value,authors.full_name"))
        hits = json.loads(get(INSPIRE + "?" + q, tries=2))["hits"]["hits"]
        known = {p["id"] for p in prof["papers"] if p["id"]}
        for m in (h["metadata"] for h in hits):
            i = (m.get("arxiv_eprints") or [{}])[0].get("value", "")
            names = [flip(a["full_name"]) for a in m.get("authors", [])]
            if i and i not in known and m.get("abstracts") and any(same(prof["me"], n) == 2 for n in names):
                clean = lambda s: squash(html.unescape(re.sub(r"<[^>]+>", "", s)))
                prof["papers"].append(dict(id=i, title=clean(m["titles"][-1]["title"]),
                                           authors=names, abstract=clean(m["abstracts"][-1]["value"])))
                print("New paper of yours:", i)
    except Exception as e:
        print("INSPIRE check skipped:", e, file=sys.stderr)
    return prof


def flip(n):
    return " ".join(reversed([x.strip() for x in n.split(",", 1)])) if "," in n else n


def strip_accents(s):
    s = s.translate(str.maketrans("ıøØłŁđĐ", "ioOlLdD"))
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


def name_parts(n):
    n = re.sub(r"[.\-\u2010-\u2015]", " ", strip_accents(flip(n)).lower())
    return re.sub(r"[^\w' ]", "", n).split()


def same(a, b):
    """2: the names agree. 1: they could agree, but one has only an initial. 0: different."""
    x, y = name_parts(a), name_parts(b)
    if len(x) < 2 or len(y) < 2 or x[-1] != y[-1]:
        return 0
    if x[0] == y[0] and len(x[0]) > 1:
        mx, my = x[1:-1], y[1:-1]     # middle names must not clash
        return 0 if mx and my and mx[0][0] != my[0][0] else 2
    return 1 if (len(x[0]) == 1 or len(y[0]) == 1) and x[0][0] == y[0][0] else 0


AREAS = ("hep-", "astro-ph", "gr-qc", "nucl-", "physics.ins-det")


def coauthors(prof):
    seen = []
    for p in prof["papers"]:
        if len(p["authors"]) > 30:      # a big collaboration is not a list of co-authors
            continue
        for a in p["authors"]:
            if not same(a, prof["me"]) and not any(same(a, b) == 2 for b in seen):
                seen.append(a)
    return seen + [n for n in prof.get("extra", []) if n not in seen]


# ---------- writing the site's data ----------
def save_papers(papers, prof, cfg, old, source, now):
    """docs/papers.json: everything the page needs to rank by itself. One paper to a line keeps the git history small."""
    first = {p["id"]: p.get("seen", "") for p in (old or {}).get("papers", [])}
    today = now.date().isoformat()
    rows, book = [], topics.load()
    for p in sorted(papers, key=lambda p: p["id"]):
        if any(same(prof["me"], a) == 2 for a in p["authors"]):      # not your own
            continue
        q = dict(id=p["id"], title=p["title"], authors=p["authors"][:60], cat=p["cat"], date=p["date"],
                 seen=first.get(p["id"], today) if first else "", topic=topics.sort(p, book), abstract=p["abstract"])
        if len(p["authors"]) > 60:
            late = [a for a in p["authors"][60:] if any(same(n, a) == 2 for n in coauthors(prof))]
            q["authors"] += late
            q["more"] = len(p["authors"]) - 60 - len(late)
        rows.append(q)
    head = dict(updated=now.isoformat(timespec="minutes"), source=source, days=cfg["days"], categories=cfg["categories"],
                areas=cfg.get("coauthor_areas") or list(AREAS), coauthors=coauthors(prof),
                topics=[dict(id=t["id"], name=t["name"], color=t.get("color", "")) for t in book["topics"]],
                mine=[dict(id=p["id"], title=p["title"], abstract=p["abstract"]) for p in prof["papers"]]
                + [dict(id="", title=t, abstract=t) for t in cfg.get("extra_topics", [])])
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(path("docs", "papers.json.tmp"), "w", encoding="utf-8") as f:
        f.write(dump(head)[:-1] + ',"papers":[\n' + ",\n".join(map(dump, rows)) + "\n]}\n")
    os.replace(path("docs", "papers.json.tmp"), path("docs", "papers.json"))


def main():
    cfg, prof, old = load("config.json"), load("profile.json"), load("docs/papers.json")
    now = dt.datetime.now(dt.timezone.utc)
    before = len(prof["papers"])
    prof = refresh_profile(cfg, prof)
    if len(prof["papers"]) != before:
        save("profile.json", prof, indent=1)
    prof["extra"] = cfg.get("extra_collaborators", [])
    source = "search"
    try:
        papers = fetch(cfg, coauthors(prof), now.date())
    except Exception as e:
        print("arXiv search failed, trying the daily feed:", e, file=sys.stderr)
        source = "feed"
        papers = {p["id"]: p for c in cfg["categories"] for p in parse_rss(get(RSS + c, tries=3))}
        if not papers:
            sys.exit("arXiv sent nothing. The last list stays up.")
        # keep the older papers from the last run
        cut = (now.date() - dt.timedelta(days=cfg["days"])).isoformat()
        for p in (old or {}).get("papers", []):
            if p["date"] >= cut:
                papers.setdefault(p["id"], dict(p, abstract=p.get("abstract", "")))
        papers = list(papers.values())
    save_papers(papers, prof, cfg, old, source, now)
    print(len(papers), "papers read")


if __name__ == "__main__":
    main()
