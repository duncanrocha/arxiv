#!/usr/bin/env python3
"""Fetch new arXiv papers, rank them against your own papers, write docs/data.json.

No AI service is used: the score is plain word overlap (TF-IDF cosine similarity).
Only the Python standard library is needed.
"""
import collections, datetime as dt, html, json, math, os, re, sys, time, unicodedata
import urllib.error, urllib.parse, urllib.request, xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://export.arxiv.org/api/query"
RSS = "https://rss.arxiv.org/rss/"
INSPIRE = "https://inspirehep.net/api/literature"
AGENT = "personal-paper-list/1.0 (runs once or twice a day)"
PAUSE = 5          # arXiv asks for at least 3 seconds between requests
PAGE = 500
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom",
      "o": "http://a9.com/-/spec/opensearch/1.1/", "dc": "http://purl.org/dc/elements/1.1/"}
CLOSE, RELATED, BONUS = 0.80, 0.50, 0.25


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


def who(people, paper):
    return [n for n in people if any(same(n, a) == 2 for a in paper["authors"])]


# ---------- ranking ----------
STOP = set("""a about machine learning additional searching motivating above across after against all allow allowing almost along also although among an analysis and any approach approximately
are arise around as associated at based be because become been before being below best between beyond both but by calculate calculation can case cases
certain compare compared comparison complementary compute conclude consider considered considering consistent contribution contributions could corresponding
current currently data demonstrate depend dependence derive derived describe described description detail determine develop different discuss discussion do does due
during each effect effects either employ enable enhance enhanced especially estimate even evaluate examine existing expected explore exploring extend extended far
few find finding first five focus following for form found four framework from full function further furthermore future general generally give given gives good great
had has have having here high higher highlight how however identify if impact implication implications important improve in include included includes including
increase indicate induced interesting interestingly into introduce investigate investigated involving is it its itself just key know known large larger later
lead leading leads less level like limited low lower made main make many may method methods might model models more moreover most motivate motivated much must nature near
new no non nor not novel now number observable observables observed obtain obtained obtaining of often on one only open or order other our out over own paper particular
particularly per perform performed phenomenology physics play point possible possibility potential potentially predict predicted prediction predictions presence
present presented previous previously prior process processes produce produced production promising propose proposed provide provided provides providing purpose
quantity range reach realistic recent recently region regions related relation relative relevant require required respect respectively respective result resulting results reveal
review role same scale scales scenario scenarios second see sensitive set several short should show showing shown shows significant significantly similar simple
simply simultaneously since single situation small smaller so some specific standard state states strategy strong strongly structure studied studies study
subsequently such sufficiently suggest suggests suitable system systems take taken technique techniques than that the their them then theoretical theory
there thereby therefore these they this those though three through throughout thus to together toward towards two type typical under understand understanding unique
unlike until up upcoming upon use used useful using value values various very via viable was way we well were what when where whereas whether which while who whose wide will
with within without work would yet yield yields you your arxiv abstract parameter parameters space mass masses energy coupling couplings interaction interactions
big down rely start starting real acquire target targets body final pair pairs field fields light close variety addition help helps experiment experiments experimental particle particles search searches constraint constraints limit limits bound bounds probe probes probing sensitivity detection
detector detectors signal signals background backgrounds gev mev tev kev times sim rm cal mathrm mathcal text left right frac sqrt""".split())
SHORT = {"dm": "dark matter", "wimp": "wimp", "alp": "axion", "alps": "axion", "axions": "axion", "eft": "effective field theory", "smeft": "effective field theory",
         "gw": "gravitational wave", "gws": "gravitational wave", "pbh": "primordial black hole", "pbhs": "primordial black hole",
         "μ": "muon", "flavour": "flavor", "flavours": "flavor", "hl": "", "ml": "machine learning"}


def words(text):
    t = unicodedata.normalize("NFKC", text)
    t = re.sub(r"\\(?:mathrm|mathcal|mathbf|text|rm|cal|bf|it|boldsymbol|mathbb)\b", " ", t)
    t = re.sub(r"\\([A-Za-z]+)", r" \1 ", t)
    t = strip_accents(re.sub(r"[_^{}$~]", " ", t)).lower()
    out = []
    for w in re.findall(r"[a-zμ]+(?:'s)?", t):
        w = w.replace("'s", "")
        for v in SHORT.get(w, w).split():
            if len(v) < 3 or v in STOP:
                out.append(None)
                continue
            if v.endswith("ies") and len(v) > 4:
                v = v[:-3] + "y"
            elif v.endswith("s") and not v.endswith(("ss", "us", "is")) and len(v) > 3 and v != "higgs":
                v = v[:-1]
            out.append(None if v in STOP else v)
    return out


def terms(paper):
    c = collections.Counter()
    for text, weight in ((paper["title"], 3), (paper["abstract"], 1)):
        w = words(text)
        for i, x in enumerate(w):
            if x:
                c[x] += weight
                if i + 1 < len(w) and w[i + 1] and w[i + 1] != x:
                    c[x + " " + w[i + 1]] += weight
    return c


def vector(c, idf, unseen):
    v = {t: (1 + math.log(n)) * idf.get(t, unseen) * (1.3 if " " in t else 1) for t, n in c.items()}
    size = math.sqrt(sum(x * x for x in v.values())) or 1
    return {t: x / size for t, x in v.items()}


def cosine(a, b):
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b[t] for t, x in a.items() if t in b)


AREAS = ("hep-", "astro-ph", "gr-qc", "nucl-", "physics.ins-det")


def rank(papers, prof, extra=(), areas=AREAS):
    mine = [dict(p) for p in prof["papers"]] + [dict(id="", title=t, abstract=t, authors=[]) for t in extra]
    ct, cm = [terms(p) for p in papers], [terms(p) for p in mine]
    n = len(ct) + len(cm)
    df = collections.Counter(t for c in ct + cm for t in c)
    # Rare words count for more, and so do words that run through several of your papers.
    yours = collections.Counter(t for c in cm for t in c)
    idf = {t: math.log((n + 1) / (k + 0.5)) * (1 + 0.25 * math.log(yours[t] or 1)) for t, k in df.items()}
    unseen = math.log((n + 1) / 0.5)
    vt, vm = [vector(c, idf, unseen) for c in ct], [vector(c, idf, unseen) for c in cm]

    def closeness(sims):   # mostly the best match, a little of the next two
        s = sorted(sims, reverse=True) + [0, 0, 0]
        return 0.7 * s[0] + 0.2 * s[1] + 0.1 * s[2]
    # The yardstick: how alike your own papers are to each other.
    own = sorted(closeness([cosine(a, b) for j, b in enumerate(vm) if j != i]) for i, a in enumerate(vm))
    yard = (own[len(own) // 2] if own else 0) or 0.1
    people = coauthors(prof)
    for p, v in zip(papers, vt):
        sims = [cosine(v, m) for m in vm]
        s = closeness(sims) / yard
        p["score"] = round(s, 3)
        # Other fields have namesakes, so a co-author counts only in the areas you list.
        near_field = p["cat"].startswith(tuple(areas))
        p["collab"] = [a for a in p["authors"] if near_field and any(same(n, a) == 2 for n in people)]
        order = sorted(range(len(sims)), key=lambda i: -sims[i])[:1]
        p["near"] = [mine[i]["id"] or mine[i]["title"] for i in order if sims[i] > 0]
        shared = collections.Counter()
        for i in order:
            for t, x in v.items():
                if t in vm[i]:
                    shared[t] += x * vm[i][t]
        pick = []
        for t, _ in shared.most_common(14):
            if not any(set(t.split()) & set(q.split()) for q in pick):
                pick.append(t)
        p["terms"] = pick[:4]
        p["tier"] = "close" if s >= CLOSE else "related" if s >= RELATED else "coauthor" if p["collab"] else ""
        p["order"] = round(s + (BONUS if p["collab"] else 0), 3)
    return sorted(papers, key=lambda p: (-p["order"], p["id"]))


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
def build(papers, prof, cfg, old, source, now):
    first = {p["id"]: p.get("seen") for p in (old or {}).get("papers", [])}
    today = now.date().isoformat()
    papers = [p for p in papers if not any(same(prof["me"], a) == 2 for a in p["authors"])]   # not your own
    ranked = rank(papers, prof, cfg.get("extra_topics", []), cfg.get("coauthor_areas") or AREAS)
    out = []
    for n, p in enumerate(ranked):
        q = dict(id=p["id"], title=p["title"], authors=p["authors"][:60], cat=p["cat"], date=p["date"],
                 seen=first.get(p["id"], today) if first else "")
        if len(p["authors"]) > 60:
            q["more"] = len(p["authors"]) - 60
        if p["tier"] and (n < cfg["keep_ranked"] or p["collab"]):
            q.update(tier=p["tier"], order=p["order"], near=p["near"], terms=p["terms"], collab=p["collab"], abstract=p["abstract"])
        out.append(q)
    return dict(updated=now.isoformat(timespec="minutes"), source=source, days=cfg["days"], categories=cfg["categories"],
                mine=[dict(id=p["id"], title=p["title"]) for p in prof["papers"]], coauthors=coauthors(prof), papers=out)


def save_papers(papers, prof, cfg, old, source, now):
    """docs/papers.json: everything the page needs to rank by itself. One paper to a line keeps the git history small."""
    first = {p["id"]: p.get("seen", "") for p in (old or {}).get("papers", [])}
    today = now.date().isoformat()
    rows = []
    for p in sorted(papers, key=lambda p: p["id"]):
        if any(same(prof["me"], a) == 2 for a in p["authors"]):      # not your own
            continue
        q = dict(id=p["id"], title=p["title"], authors=p["authors"][:60], cat=p["cat"], date=p["date"],
                 seen=first.get(p["id"], today) if first else "", abstract=p["abstract"])
        if len(p["authors"]) > 60:
            q["more"] = len(p["authors"]) - 60
            q["authors"] += [a for a in p["authors"][60:] if any(same(n, a) == 2 for n in coauthors(prof))]
        rows.append(q)
    head = dict(updated=now.isoformat(timespec="minutes"), source=source, days=cfg["days"], categories=cfg["categories"],
                areas=cfg.get("coauthor_areas") or list(AREAS), coauthors=coauthors(prof),
                mine=[dict(id=p["id"], title=p["title"], abstract=p["abstract"]) for p in prof["papers"]]
                + [dict(id="", title=t, abstract=t) for t in cfg.get("extra_topics", [])])
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(path("docs", "papers.json.tmp"), "w", encoding="utf-8") as f:
        f.write(dump(head)[:-1] + ',"papers":[\n' + ",\n".join(map(dump, rows)) + "\n]}\n")
    os.replace(path("docs", "papers.json.tmp"), path("docs", "papers.json"))


def main():
    cfg, prof, old = load("config.json"), load("profile.json"), load("docs/data.json")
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
        # keep the older papers that the last run ranked
        cut = (now.date() - dt.timedelta(days=cfg["days"])).isoformat()
        for p in (old or {}).get("papers", []):
            if p["date"] >= cut:
                papers.setdefault(p["id"], dict(p, abstract=p.get("abstract", "")))
        papers = list(papers.values())
    save_papers(papers, prof, cfg, load("docs/papers.json") or old, source, now)
    data = build(papers, prof, cfg, old, source, now)
    save("docs/data.json", data, separators=(",", ":"))
    print(f"{len(papers)} papers read, {sum('tier' in p for p in data['papers'])} on the list")


if __name__ == "__main__":
    main()
