#!/usr/bin/env python3
"""Fetch new arXiv papers and write docs/papers.json. The page itself ranks them (docs/rank.js).

No AI service is used. Only the Python standard library is needed.
"""
import collections, datetime as dt, gzip, html, json, os, re, statistics, sys, time, unicodedata, zoneinfo
import urllib.error, urllib.parse, urllib.request, xml.etree.ElementTree as ET
import cites, keywords, topics, trends

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://export.arxiv.org/api/query"
RSS = "https://rss.arxiv.org/rss/"
INSPIRE = "https://inspirehep.net/api/literature"
AGENT = "personal-paper-list/1.0 (runs once or twice a day)"
EAST = zoneinfo.ZoneInfo("America/New_York")
PAUSE = 5          # arXiv asks for at least 3 seconds between requests
PAGE = 500
WINDOW = 44        # days read on every run, a little more than the page shows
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
                        cats=[c.get("term") for c in e.findall("a:category", NS)],
                        date=e.findtext("a:published", "", NS)[:10], at=e.findtext("a:published", "", NS)[:20]))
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
        cats = [c.text.strip() for c in it.findall("category") if c.text]
        out.append(dict(id=bare_id(it.findtext("guid", "") or it.findtext("link", "")), title=squash(it.findtext("title")),
                        abstract=squash(m.group(1) if m else d), cat=cats[0] if cats else "", cats=cats, date=day, kind="cross" if "cross" in kind else "new",
                        authors=[squash(a) for a in it.findtext("dc:creator", "", NS).split(",") if a.strip()]))
    return out


# ---------- the newest batch, for the digest ----------
def batch_day(at):
    """The weekday morning on which a paper sent at this time is normally listed. arXiv closes at 2 PM Eastern on weekdays."""
    t = dt.datetime.fromisoformat(at.replace("Z", "+00:00")).astimezone(EAST)
    day = t.date() + dt.timedelta(days=t.hour >= 14)
    while day.weekday() > 4:                       # Friday afternoon to Monday afternoon closes on Monday
        day += dt.timedelta(days=1)
    return day + dt.timedelta(days=3 if day.weekday() == 4 else 1)


def batch(papers, cfg, now):
    """batch.json: which papers arXiv's feeds list as new today, and how many a batch usually has on that weekday."""
    today, cats = now.astimezone(EAST).date(), cfg["categories"]
    sent = {}
    for p in papers:
        if p.get("at"):
            sent.setdefault(batch_day(p["at"]), []).append(p)
    guess = lambda d: {c: {p["id"]: "new" if p["cat"] == c else "cross" for p in sent.get(d, []) if c in p.get("cats", [])} for c in cats}
    out = dict(today=today.isoformat(), day="", source="feed", kinds={}, usual={})
    try:
        feeds = {c: parse_rss(get(RSS + c, tries=3)) for c in cats}
        days = [p["date"] for f in feeds.values() for p in f]
        if days:
            out["day"] = max(days)
            out["kinds"] = {c: {p["id"]: p["kind"] for p in f if p["date"] == out["day"]} for c, f in feeds.items()}
            have = {p["id"] for p in papers}
            for p in [p for f in feeds.values() for p in f if p["kind"] == "new" and p["id"] not in have]:      # the search can lag behind the feed
                if p["id"] not in have:
                    have.add(p["id"])
                    papers.append(p)
        print("Feeds:", out["day"] or "nothing listed", {c: collections.Counter(k.values()) for c, k in out["kinds"].items()})
    except Exception as e:
        print("Feeds skipped, going by the time papers were sent:", repr(e), file=sys.stderr)
        out.update(source="estimate", day=today.isoformat() if sent.get(today) else "", kinds=guess(today) if sent.get(today) else {})
    past = sorted(d for d in sent if d < min(today, dt.date.fromisoformat(out["day"] or out["today"])) and d > min(sent))      # the oldest is cut off by the window
    if past:
        out["last"] = dict(day=past[-1].isoformat(), kinds=guess(past[-1]))       # for the first digest, when it falls on a day without a batch
    for wd in range(5):
        same_day = [guess(d) for d in past if d.weekday() == wd]
        out["usual"][wd] = {c: {k: statistics.median(sum(x == k for x in g[c].values()) for g in same_day) for k in ("new", "cross")} | {"of": len(same_day)} for c in cats} if same_day else {}
    save("batch.json", out)


def fetch(cfg, people, today):
    since = today - dt.timedelta(days=max(WINDOW, cfg["days"]))
    window = f"submittedDate:[{since:%Y%m%d}0000 TO {today:%Y%m%d}2359]"
    papers = {p["id"]: p for p in search("(" + " OR ".join("cat:" + c for c in cfg["categories"]) + ") AND " + window)}
    if not papers:
        raise RuntimeError("arXiv sent no papers")
    try:   # co-authors who post outside these categories
        ascii_names = [strip_accents(n) for n in people]
        for k in range(0, len(ascii_names), 12):
            q = " OR ".join(f'au:"{n}"' for n in ascii_names[k:k + 12])
            for p in search(f"({q}) AND {window}"):
                if any(same(n, x) == 2 for n in people for x in p["authors"]):
                    papers.setdefault(p["id"], p)
    except Exception as e:
        print("Co-author search skipped:", e, file=sys.stderr)
    return list(papers.values())


# ---------- a year and more of listings, for the trends ----------
def listings(papers, cfg, today, weeks=66, longest=160):
    """Keeps every listing since the first run in listings.json.gz, which the job carries from run to run.

    Weeks that are missing are read from arXiv, one at a time. That is about seven minutes the first time, and nothing later.
    """
    try:
        with gzip.open(path("listings.json.gz"), "rt", encoding="utf-8") as f:
            kept = json.load(f)
    except (OSError, ValueError):
        kept = dict(done=[], papers={})
    this = dt.date.fromisoformat(trends.monday(today.isoformat()))
    fresh = {p["id"]: p for p in papers if "cats" in p and set(p["cats"]) & set(cfg["categories"])}
    since = (today - dt.timedelta(days=WINDOW)).isoformat()
    kept["papers"] = {i: p for i, p in kept["papers"].items() if p["date"] < since} | fresh
    done, trouble = set(kept["done"]), None
    for k in range(weeks):
        a = this - dt.timedelta(weeks=k)
        if a.isoformat() > since or a.isoformat() in done:
            continue
        try:
            got = search("(" + " OR ".join("cat:" + c for c in cfg["categories"]) + f") AND submittedDate:[{a:%Y%m%d}0000 TO {a + dt.timedelta(days=6):%Y%m%d}2359]")
        except Exception as e:          # keep what came, and go on from there next time
            trouble = e
            break
        kept["papers"].update((p["id"], p) for p in got)
        done.add(a.isoformat())
        print("Read the week of", a, len(got))
    oldest = (this - dt.timedelta(weeks=longest)).isoformat()
    kept["papers"] = {i: p for i, p in kept["papers"].items() if p["date"] >= oldest}
    kept["done"] = sorted(w for w in done | {(this - dt.timedelta(weeks=k)).isoformat() for k in range(1, WINDOW // 7)} if w >= oldest)
    with gzip.open(path("listings.json.gz.tmp"), "wt", encoding="utf-8", compresslevel=6) as f:
        json.dump(kept, f, ensure_ascii=False)
    os.replace(path("listings.json.gz.tmp"), path("listings.json.gz"))
    if trouble:
        raise trouble
    return sorted(kept["papers"].values(), key=lambda p: p["id"])


def save_trends(papers, cfg, today):
    """Any problem here leaves the last trends in place, and the paper list is already saved."""
    try:
        book, all_ = topics.load(), listings(papers, cfg, today)
        for p in all_:
            p["topic"], p["week"] = topics.sort(p, book), trends.monday(p["date"])
        with open(path("filed.json"), "w", encoding="utf-8") as f:      # which topic each one is in, for older.mjs
            json.dump({p["id"]: p["topic"] for p in all_}, f)
        data = trends.report(all_, today, book)
        with open(path("docs", "trends.json.tmp"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(path("docs", "trends.json.tmp"), path("docs", "trends.json"))
        print("Trends from", len(all_), "papers")
    except Exception as e:
        print("Trends skipped:", repr(e), file=sys.stderr)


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
def save_papers(papers, prof, cfg, old, source, now, found=None, works=None, who=None):
    """docs/papers.json: everything the page needs to rank by itself. One paper to a line keeps the git history small."""
    first = {p["id"]: p.get("seen", "") for p in (old or {}).get("papers", [])}
    today = now.date().isoformat()
    rows, book = [], topics.load()
    for p in sorted(papers, key=lambda p: p["id"]):
        if any(same(prof["me"], a) == 2 for a in p["authors"]):      # not your own
            continue
        q = dict(id=p["id"], title=p["title"], authors=p["authors"][:60], cat=p["cat"], date=p["date"],
                 seen=first.get(p["id"], today) if first else "", topic=topics.sort(p, book), abstract=p["abstract"])
        if (found or {}).get(p["id"]):
            q["r"] = found[p["id"]]
        if len(p["authors"]) > 60:
            late = [a for a in p["authors"][60:] if any(same(n, a) == 2 for n in coauthors(prof))]
            q["authors"] += late
            q["more"] = len(p["authors"]) - 60 - len(late)
        a = cites.profiles(q["authors"], (who or {}).get(p["id"], []), same)
        if any(a):
            q["a"] = a
        if p.get("k"):
            q["k"] = p["k"]
        rows.append(q)
    head = dict(me=prof["me"], co=(who or {}).get("co", []), works=works or {}, inspire=cfg["inspire_author"], updated=now.isoformat(timespec="minutes"), source=source, days=cfg["days"], categories=cfg["categories"],
                areas=cfg.get("coauthor_areas") or list(AREAS), coauthors=coauthors(prof),
                topics=[dict(id=t["id"], name=t["name"], color=t.get("color", "")) for t in book["topics"]],
                mine=[dict(id=p["id"], title=p["title"], abstract=p["abstract"]) for p in prof["papers"]]
                + [dict(id="", title=t, abstract=t) for t in cfg.get("extra_topics", [])])
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(path("docs", "papers.json.tmp"), "w", encoding="utf-8") as f:
        f.write(dump(head)[:-1] + ',"papers":[\n' + ",\n".join(map(dump, rows)) + "\n]}\n")
    os.replace(path("docs", "papers.json.tmp"), path("docs", "papers.json"))


def references(papers, prof, cfg, today):
    """Shared references and citing papers. Without INSPIRE the ranking goes by words, and the last citing papers stay."""
    try:
        order = [dict(id=p["id"], title=p["title"]) for p in prof["papers"]]
        kept, trouble = cites.read(cites.Inspire(), cfg["inspire_author"], papers, today)
        for t in trouble:
            print("INSPIRE, partly skipped:", t, file=sys.stderr)
        if kept["citing"] and kept["mine"]:
            save("docs/citing.json", cites.page(kept, order, prof["me"], lambda a, b: same(a, b) == 2, lambda c, book=topics.load(): topics.sort(c, book)), separators=(",", ":"))
        found, works = cites.match(kept, order)
        who = dict(kept["who"], co=[[n, next((r for m in kept["mine"] for x, r in m.get("who", []) if same(x, n) == 2), 0), sum(any(same(x, n) == 2 for x in p["authors"]) for p in prof["papers"])] for n in coauthors(prof)])
        print("References for", len(found), "of", len(papers), "papers;", len(kept["citing"]), "papers cite yours")
        return found, works, who
    except Exception as e:
        print("References skipped:", repr(e), file=sys.stderr)
        return {}, {}, {}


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
    try:
        batch(papers, cfg, now)
    except Exception as e:
        print("Batch skipped:", repr(e), file=sys.stderr)
    edge = (now.date() - dt.timedelta(days=cfg["days"])).isoformat()
    shown = [p for p in papers if p["date"] >= edge]
    found, works, who = references(shown, prof, cfg, now.date())
    try:
        keywords.add(shown, path("listings.json.gz"))
    except Exception as e:
        print("Keywords skipped:", repr(e), file=sys.stderr)
    save_papers(shown, prof, cfg, old, source, now, found, works, who)
    print(len(papers), "papers read")
    if source == "search":
        save_trends(papers, cfg, now.date())


if __name__ == "__main__":
    main()
