import datetime as dt, gzip, json, xml.etree.ElementTree as ET
import update as u
base = u.parse_atom
def parse(raw):
    out, n = base(raw)
    cats = {u.bare_id(e.findtext("a:id", "", u.NS)): [c.get("term") for c in e.findall("a:category", u.NS)] for e in ET.fromstring(raw).findall("a:entry", u.NS)}
    for p in out: p["cats"] = cats.get(p["id"], [])
    return out, n
u.parse_atom = parse
monday = dt.date(2026, 12, 21); all_ = {}
for k in range(0, 66):
    a = monday - dt.timedelta(weeks=k); b = a + dt.timedelta(days=6)
    got = u.search(f"(cat:hep-ph OR cat:hep-th) AND submittedDate:[{a:%Y%m%d}0000 TO {b:%Y%m%d}2359]")
    for p in got: all_[p["id"]] = p
    print(a, len(got), flush=True)
with gzip.open("year.json.gz", "wt", encoding="utf-8") as f: json.dump(list(all_.values()), f, ensure_ascii=False)
