"""What is rising and fading on hep-ph and hep-th. Writes docs/trends.json. Plain counting, no AI service.

The last four full weeks (Monday to Sunday) are compared with the thirteen weeks before them. Every figure is a
share of the papers in its period, so a quiet holiday week doesn't look like a trend. A phrase is only named when
its change is larger than chance usually gives, which chance() measures by dealing the same papers out at random.
"""
import collections, datetime as dt, math, os, random, re

import topics

NOW, BEFORE, SHOW = 4, 13, 56          # weeks compared, weeks before them, weeks drawn
SPANS = {"month": (4, 13), "quarter": (13, 39)}      # a second look, over a longer time
LISTS = ("hep-ph", "hep-th")
LEAST, TIMES, SURE = 10, 1.6, 3.6       # papers a trend needs, how many times more, how many standard errors
# Words that can start a phrase but leave it hanging at the end
HANGING = set("finite gravitational effective dark quantum spontaneous strong weak heavy light massive massless scalar vector stochastic monte black hidden double single".split())
SMALL = set("""of and the in on for to with at by from an a as or into via""".split())


def common():
    """Words that carry no topic: the list the page's ranking uses, and a few more."""
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "docs", "rank.js"), encoding="utf-8") as f:
        words = set(re.search(r"new Set\(`(.*?)`", f.read(), re.S)[1].split())
    # The ranking skips these for its own reasons, but here they name things.
    words -= {"theory", "machine", "learning", "background", "mass", "energy", "coupling", "interaction", "space", "field", "pair", "light", "big", "search"}
    return words | SMALL | set("""third fourth seven eight nine ten hundred thousand every least per cent percent order leading next
        exact explicit generic certain natural naturally special usual entire entirely essential broad central final initial total
        change term part fixed numerical numerically analytic analytically analytical linear nonlinear positive negative equal square
        ratio establish established representative characterized characterize concrete procedure behavior behaviour recently
        respect context point view interesting question answer open problem issue lack absence dependent independent dependence
        based inspired driven induced like type non pre post sub super multi one two three four five six dimension dimensional
        work author letter section figure table version release code package public tool overview introduction lecture note review
        order magnitude best fit confidence cl sigma level bar ab fb pb mu tau nu psi pi eta rho omega gamma lambda alpha beta delta
        epsilon phi chi theta kappa xi zeta plus minus rightarrow leftarrow sqrt frac mathrm approx sim leq geq infty prime hat tilde
        lesssim gtrsim ell bar vec dagger times cdot pm mathbb wide range long standing well known high low arbitrary compatible possible corresponding additional associated""".split())


def phrases(paper, skip):
    """Phrases of two or three words that say something, and names in capitals such as JUNO or SMEFT."""
    text = paper["title"] + " . " + paper["abstract"]
    w, out = topics.tokens(text), set()
    for i, a in enumerate(w):
        if a == "." or a in skip or len(a) < 2 or a[0].isdigit():
            continue
        for n in (2, 3):
            g = w[i:i + n]
            if len(g) == n and "." not in g and g[-1] not in skip and g[-1] not in HANGING and len(g[-1]) > 1 and not g[-1].isdigit() and (n == 2 or g[1] not in skip):
                out.add(" ".join(g))
    for a in re.findall(r"(?<![\\\w{$^])[A-Z][A-Za-z]*[A-Z][A-Za-z]*(?![\w}$^])", text):
        if len(a) > 2 and sum(c.isupper() for c in a) >= len(a) / 2:
            out.add(topics.single(topics.plain(a)))
    return out


def monday(day):
    d = dt.date.fromisoformat(day)
    return (d - dt.timedelta(days=d.weekday())).isoformat()


def error(a, n, b, m):
    """How many standard errors apart two shares are."""
    q = (a + b) / (n + m)
    return (a / n - b / m) / math.sqrt(q * (1 - q) * (1 / n + 1 / m)) if 0 < q < 1 else 0


def moves(new, old, n, m):
    """Phrases whose share changed: (standard errors, phrase, papers now, papers before)."""
    out = []
    for t in set(new) | set(old):
        a, b = new.get(t, 0), old.get(t, 0)
        if max(a, b * n / m) < LEAST:
            continue
        x, y = (a + 0.5) / n, (b + 0.5) / m
        if max(x / y, y / x) >= TIMES:
            z = error(a, n, b, m)
            if abs(z) >= SURE:
                out.append((z, t, a, b))
    return sorted(out, key=lambda r: (-abs(r[0]), r[1]))


def chance(a, b, times=8):
    """How many phrases would be named if the same papers were dealt out to the two periods at random."""
    deck, deal, found = a + b, random.Random(7), 0
    for _ in range(times):
        deal.shuffle(deck)
        found += len(moves(tally(deck[:len(a)]), tally(deck[len(a):]), len(a), len(b)))
    return round(found / times, 1)


def tally(papers):
    c = collections.Counter()
    for p in papers:
        c.update(p["said"])
    return c


def written(phrase, papers):
    """The phrase as papers most often write it: "lux zeplin" comes out as LUX-ZEPLIN."""
    find = re.compile(r"(?<!\w)" + r"[\s\-\u2010-\u2015/~]+".join(re.escape(w[:-1]) + r"(?:y|ies)" if w.endswith("y") else re.escape(w) + r"(?:e?s)?" for w in phrase.split()) + r"(?!\w)", re.I)
    forms = collections.Counter()
    for p in papers:
        for m in find.findall(p["abstract"]):
            forms[" ".join(re.sub(r"[~\s]+", " ", m).split())] += 1
        for m in find.findall(p["title"]):
            forms[m] += 0.3
    return max(forms, key=lambda k: (forms[k], k)) if forms else phrase


def whole(t, papers):
    """"effective field" is nearly always part of "effective field theory", so say that."""
    if " " not in t or t.count(" ") > 1:
        return t
    mine = [p["said"] for p in papers if t in p["said"]]
    longer = collections.Counter(x for said in mine for x in said if x.count(" ") == 2 and (x.startswith(t + " ") or x.endswith(" " + t)))
    x, k = longer.most_common(1)[0] if longer else ("", 0)
    return x if k >= 0.75 * len(mine) else t


def group(found, papers):
    """Phrases that sit in the same papers are one trend. The strongest one names it."""
    has = {t: {p["id"] for p in papers if t in p["said"]} for _, t, _, _ in found}
    out = []
    for z, t, a, b in sorted(found, key=lambda r: (-round(abs(r[0]), 1), -len(r[1]), r[1])):
        home = next((g for g in out if g["z"] * z > 0 and len(has[t] & has[g["t"]]) >= 0.5 * min(len(has[t]), len(has[g["t"]]))), None)
        if home:
            home["also"].append(t)
        else:
            out.append(dict(t=t, z=z, a=a, b=b, also=[]))
    for g in out:                      # drop the pieces of a phrase that is already named
        keep = []
        for t in g["also"]:
            if not any(set(t.split()) & set(k.split()) for k in [g["t"]] + keep):
                keep.append(t)
        g["also"] = keep[:3]
    return out


def examples(papers, test, many=5):
    """Recent papers, one for each group of authors, with those that have it in the title first."""
    out, seen = [], set()
    for p in sorted((p for p in papers if test(p)), key=lambda p: (p["date"], p["id"]), reverse=True)[:60]:
        if not seen & set(p["authors"][:3]):
            out.append(p)
            seen |= set(p["authors"][:3])
    return out[:many]


def report(papers, today, book):
    """Everything the Trends tab shows. papers: every listing kept, with its categories and topic."""
    skip = common()
    ready = monday((today - dt.timedelta(days=9)).isoformat())        # a week counts once arXiv has announced all of it
    have = {p["week"] for p in papers}
    weeks = sorted(w for w in have if w <= ready)[1:]                  # the first one may be cut short
    if len(weeks) < NOW + BEFORE:
        raise RuntimeError(f"only {len(weeks)} full weeks to compare")
    used, lists = {}, {}
    for p in papers:
        if p["week"] <= ready:
            p["said"] = phrases(p, skip)

    def keep(ps):
        for p in ps:
            used[p["id"]] = dict(title=p["title"], authors=p["authors"][:12], cat=p["cat"], date=p["date"], topic=p["topic"], abstract=p["abstract"],
                                 **({"more": len(p["authors"]) - 12} if len(p["authors"]) > 12 else {}))
        return [p["id"] for p in ps]

    names = [t["id"] for t in book["topics"]] + [""]
    for name in LISTS:
        mine = [p for p in papers if name in p["cats"] and p["week"] <= ready]
        by = collections.defaultdict(list)
        for p in mine:
            by[p["week"]].append(p)
        drawn = weeks[-SHOW:]
        part = lambda a, b=None: [p for w in weeks[a:b] for p in by[w]]
        new, old = part(-NOW), part(-NOW - BEFORE, -NOW)
        year = [p for w in weeks if any(abs((dt.date.fromisoformat(v) - dt.date.fromisoformat(w)).days - 364) < 1 for v in weeks[-NOW:]) for p in by[w]]
        out = dict(weeks=drawn, papers=[len(by[w]) for w in drawn], now=len(new), before=len(old), year=len(year) if len(weeks) >= 56 else 0, topics=[], spans={})
        for t in names:
            is_t = lambda p: p["topic"] == t
            a, b = sum(map(is_t, new)), sum(map(is_t, old))
            q = part(-13 - 39, -13) if len(weeks) >= 52 else []
            long = part(-13)
            z = error(a, len(new), b, len(old))
            y = error(sum(map(is_t, long)), len(long), sum(map(is_t, q)), len(q)) if q else 0
            out["topics"].append(dict(id=t, now=a, before=b, z=round(z, 1), quarter=[sum(map(is_t, long)), len(long), sum(map(is_t, q)), len(q), round(y, 1)],
                                      week=[sum(map(is_t, by[w])) for w in drawn], papers=keep(examples(new, is_t)) if t else []))
        for span, (n, m) in SPANS.items():
            if len(weeks) < n + m:
                continue
            a, b = part(-n), part(-n - m, -n)
            found = moves(tally(a), tally(b), len(a), len(b))
            rows = []
            for g in group(found, a + b)[:12]:
                rows.append(dict(phrase=written(whole(g["t"], a + b), a + b), also=[written(whole(t, a + b), a + b) for t in g["also"]], now=g["a"], before=g["b"], z=round(g["z"], 1),
                                 week=[sum(g["t"] in p["said"] for p in by[w]) for w in drawn], papers=keep(examples(a if g["z"] > 0 else a + b, lambda p: g["t"] in p["said"]))))
            out["spans"][span] = dict(now=len(a), before=len(b), since=weeks[-n], first=weeks[-n - m], chance=chance(a, b), moves=rows)
        top, busy = tally(new), []
        for t, k in sorted(top.items(), key=lambda x: (-x[1], x[0]))[:150]:
            if " " in t and not any(set(t.split()) & set(x[0].split()) and x[1] < 2 * k for x in busy):
                busy.append((t, k))
        out["busy"] = [dict(phrase=written(whole(t, new), new), now=k, before=sum(t in p["said"] for p in old)) for t, k in busy[:12]]
        lists[name] = out
    last = dt.date.fromisoformat(weeks[-1]) + dt.timedelta(days=6)
    return dict(made=today.isoformat(), first=weeks[-NOW], last=last.isoformat(), lists=lists, papers=used)
