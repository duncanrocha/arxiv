"""Sort papers into topics by the words they use. topics.json holds the topics, and anyone can edit it.

A word counts once in a title and up to twice in an abstract, and the number after * is its weight.
Titles count three times. The topic with the most points wins, and a paper with too few points has none.
"""
import json, os, re, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ENOUGH = 4


def plain(s):
    """Lower case, no accents, formulas or hyphens."""
    s = unicodedata.normalize("NFKC", s or "").replace("μ", "mu ")
    s = re.sub(r"\\(?:mathrm|mathcal|mathbf|mathbb|text|rm|cal|bf|it|boldsymbol|bm)(?![A-Za-z])", " ", s)
    s = re.sub(r"\\([A-Za-z]+)", r" \1 ", s)
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower()
    return " ".join(re.sub(r"[^a-z0-9.;:?!,]+", " ", s).split())


def single(w):
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    return w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")) and w != "higgs" else w


def tokens(s):
    """The words of a text in the singular. A stop between sentences stays, so no phrase runs across it."""
    return [single(w) if w[0].isalnum() else "." for w in re.findall(r"[a-z0-9]+|[.;:?!,]", plain(s))]


def load():
    with open(os.path.join(HERE, "topics.json"), encoding="utf-8") as f:
        topics = json.load(f)
    table, stems = {}, []
    for t in topics:
        for w in t["words"]:
            text, weight = w.rsplit("*", 1)
            if text.endswith("~"):        # a word cut short, like "cosmolog"
                stems.append((" " + " ".join(plain(text[:-1]).split()), t["id"], int(weight)))
            else:
                table.setdefault(" ".join(map(single, plain(text).split())), []).append((t["id"], int(weight)))
    return dict(topics=topics, table=table, stems=stems, starts={k.split()[0] for k in table}, longest=max(k.count(" ") + 1 for k in table))


def sort(paper, book):
    """The id of the topic a paper fits best, or an empty string."""
    points = {}
    for text, times in ((paper["title"], 3), (paper["abstract"], 1)):
        w, seen, most = tokens(text), {}, 1 if times == 3 else 2
        for i, first in enumerate(w):
            if first in book["starts"]:
                for n in range(1, min(book["longest"], len(w) - i) + 1):
                    k = " ".join(w[i:i + n])
                    if k in book["table"]:
                        seen[k] = seen.get(k, 0) + 1
        for k, count in seen.items():
            for topic, weight in book["table"][k]:
                points[topic] = points.get(topic, 0) + times * weight * min(most, count)
        line = " " + " ".join(w)
        for k, topic, weight in book["stems"]:
            count = line.count(k)
            if count:
                points[topic] = points.get(topic, 0) + times * weight * min(most, count)
    order = [t["id"] for t in book["topics"]]
    best = max(points, key=lambda k: (points[k], -order.index(k)), default="")
    return best if best and points[best] >= ENOUGH else ""
