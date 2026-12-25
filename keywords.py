"""Two or three keywords for each paper, picked from its own title and abstract. Plain counting, no AI service.

A keyword is a phrase that other papers use too, whose words belong together, and that few papers have. The year of
listings that the job keeps shows which phrases those are, and how people spell them.
"""
import collections, gzip, json, math, re

import topics, trends

MOST, LONGEST, WIDEST = 3, 4, 34        # keywords for a paper, words in one, letters in one
WORD = re.compile(r"\d+[A-Z]\b|[^\W_]+(?:['’][^\W\d_]{2,})?|[^\w\s]")
JOIN = set("-‐‑–/")


def pieces(text):
    """Runs of words with no stop or formula inside: (how it's written, its plain form, what stands before it)."""
    text = re.sub(r"\$[^$]*\$|\\\(.*?\\\)|\\[A-Za-z]+(?:\{[^{}]*\})*|[A-Za-z]*[_^]\S*", " | ", text.replace("~", " "))
    run, gap, out = [], " ", []
    last = 0
    for m in WORD.finditer(text):
        w = m[0]
        if w in JOIN and m.start() == last and text[m.end():m.end() + 1].strip():
            gap, last = "-" if w != "/" else "/", m.end()
            continue
        if not w[0].isalnum():
            if run:
                out.append(run)
            run, gap, last = [], " ", m.end()
            continue
        k = topics.plain(re.sub(r"['’]s$", "", w)).replace(" ", "")
        run.append((w, topics.single(k), gap if run else ""))
        gap, last = " ", m.end()
    return out + [run] if run else out


def spans(run, skip):
    """Every stretch of a run that could be a phrase."""
    for i in range(len(run)):
        if run[i][1] in skip or not run[i][1] or (run[i][0].isdigit()):
            continue
        for n in range(1, LONGEST + 1):
            g = run[i:i + n]
            if len(g) < n:
                break
            k = [x[1] for x in g]
            if k[-1] in skip or k[-1] in HANG or not k[-1] or k[-1].isdigit() or any(x in skip and x != "of" for x in k[1:-1]) or "of" in k[1:2] and n < 3:
                continue
            if (i and g[0][2] == "-") or (i + n < len(run) and run[i + n][2] == "-") or any(sum(c.isdigit() for c in x) > 2 for x in k):
                continue            # half of a word with a hyphen, or a catalog number
            if len(k[-1]) == 1 or (len(k[0]) == 1 and n > 1 and not g[0][0].isupper()):
                continue
            after = run[i + n][0].lower() if i + n < len(run) else ""
            yield " ".join(k), g, bool(after) and after not in SMALL


def form(g):
    return "".join(("" if i == 0 else sep) + w for i, (w, _, sep) in enumerate(g))


HANG = trends.HANGING | set("""cosmological astrophysical nuclear nucleon electroweak thermal supersymmetric relativistic conformal holographic topological primordial
    galactic stellar baryonic leptonic hadronic electromagnetic magnetic electric chiral axial angular radiative inelastic elastic exclusive inclusive differential
    abelian perturbative nonperturbative semiclassical classical stable unstable extremal charged neutral polarized transverse longitudinal isotropic anisotropic
    statistical experimental theoretical computational""".split())
VAGUE = set("""of remain construct exhibit reproduce doe account analyze analyse apply reduce us rather prove admit offer constrain appear satisfy contain define
    defined determined controlled arising focusing combined measured directly explicitly fully exactly finally example processe approache searche wherea masse spectra
    distinct conventional underlying benchmark agreement physic physical direct feature application formalism construction property signature candidate evidence
    assumption difference interpretation realization realisation expression connection family class ii iii iv vi vii et al via eg ie de facto prospect implication constraint bound limit
    probe probing revisit revisited revisiting testing solving understanding unifying resolving toward towards beyond without within while when where whether which who whose what why
    calculation prediction measurement determination investigation evaluation estimation comparison consideration classification characterization
    novel unique robust rich precise accurate reliable efficient systematic comprehensive complete unified generalized generalised improved modified extended reduced
    suppressed enhanced observed predicted expected measured resulting obtained proposed studied given fixed chosen allowed excluded favored preferred relevant
    able unable make made take taken give gives given become remains remaining occur arise arises emerge emerges emerging lead leads leading yield yields allow allows
    need needed require requires play plays role show shows reveal reveals find finds argue suggest confirm verify validate illustrate review discuss derive compute
    examine explore investigate identify clarify address introduce present propose develop establish extend describe obtain use uses using used employ employing utilize
    year years day days month data dataset set sets study studies case cases way ways form forms kind type types number numbers value values amount choice option
    current upcoming future past present ongoing planned proposed next previous recent early late later end start
    parameter parameters region regions range ranges scenario scenarios framework frameworks approach approaches method methods technique techniques tool strategy
    result results effect effects contribution contributions impact influence consequence role origin nature aspect sensitivity
    typical minimal maximal optimal ideal realistic viable successful consistent compatible same similar different various several many multiple numerous
    simultaneously respectively moreover furthermore however thus hence therefore indeed instead already still yet even also only just
    good better best poor bad strong stronger weaker larger smaller higher lower deep simple complex hard easy
    subject topic program programme project collaboration group team community experiment experiments observation observations detector
    say call called known unknown named denoted labeled labelled considered assuming assumed including included involving
    sm bsm np ir uv eg vs rm it is be was were been being are had has have having can could may might must shall should will would
    out up down off over under onto upon between among through throughout during before after above below near far away apart along across
    both either neither each every any all some no not none nor there here this that these those their its our we they he she
    first second third one two three four five six seven eight nine ten once twice double triple
    hold holds satisfie satisfies carry carries carrying keep set sets put bring brings brought rise rises give rise giving
    simulated reconstructed generated calculated computed estimated determined extracted fitted combined applied motivated inspired based driven induced dominated
    associated related corresponding connected linked coupled uncoupled combining comparing extending generalizing generalising incorporating accounting treating
    status report reports outstanding challenge challenges forecast forecasts template templates signal signals search searches hint hints
    informed assisted disordered effective evolving sequential competing hosted accelerated flexible powerful fast slow quick final initial intermediate
    allowing entering relying acting depending originating resulting appearing coming going moving taking making giving sourced produced
    question puzzle problem problems solution solutions answer example examples test tests check checks proof concept
    hep ph th arxiv opportunity offered offering last missing ingredient overall singly handed following underlying alike
    paving paves shed light insight insights opens opening door avenue pathway sheds""".split())
# Words that say enough by themselves. Capitals such as DUNE or SMEFT do too, apart from the everyday ones in BARE.
EMPTY = {"degree of freedom", "closer look", "boundary condition", "quantum mechanic", "matrix element", "narrow band", "angular momentum", "path integral", "proof of concept"}
ALONE = {topics.single(w) for w in """axion supergravity graviton glueball instanton leptogenesis baryogenesis wormhole wormholes orbifold soliton solitons worldsheet
    kaon kaons pulsar pulsars magnetars magnetar charmonium bottomonium quarkonium toponium muonium positronium tetraquark tetraquarks pentaquark pentaquarks hyperon hyperons
    nucleosynthesis thermalization decoherence reheating preheating inflation inflaton quintessence hadronization hadronisation fragmentation photoproduction electroproduction
    leptoquark leptoquarks gravitino neutralino sphaleron sphalerons vortices monopole monopoles skyrmions superradiance birefringence twistor twistors swampland holography
    integrability supersymmetry entanglement confinement deconfinement resummation renormalons renormalon resurgence bootstrap compactification dilaton radion flavon scalaron
    haloscope helioscope interferometry microlensing millicharged teleparallel ringdown kilonova supernova supernovae blazar blazars spectroscopy femtoscopy
    bremsstrahlung isocurvature bispectrum magnetogenesis reionization scotogenic seesaw anyons oscillons subhalo subhalos antiproton antiprotons dijet diphoton dihadron dimuon
    diquark diquarks conifold orientifold quiver quivers cobordism amplituhedron polylogarithms worldline superalgebra lensing gluon gluons graphene transversity
    greybody coalescence hydrodynamics magnetohydrodynamics tachyon chaos scrambling dyons dyonic pomeron odderon noncommutative quasinormal axiverse chameleon
    unparticle glasma saturation strangeness ultralight antihelium antideuterons autoencoder autoencoders transformers bubble bubbles localization complexity""".split()}
BARE = set("""hep astro arxiv qcd lo nlo su so sp cp cl us uk eu ai ml dm qft eft uv ir phys ns rg iia iib mev gev tev pev kev cdm lcdm bsm vs hep mc ope tov pdf pdfs cft ads adscft bh bhs gr gw gws de ew
    os pt dof eos lhs rhs ode odes pde pdes ii iii iv vi vii viii ha au ag pb pp ee iso cern usa rms snr sn db nn cc nc kk fact gpu cpu gpus python nlp abc bz bc""".split())
SMALL = set("""is are was were be been being has have had can could may might must will would shall should do does did and or but nor of in on at to for from by with within
    without into onto over under via as than that which who whose when where while if then thus also only both either between among through during after before against along
    across around about using we our its their this these those it they he she not no yet so because since such all any each every the a an respectively""".split())
SHORT = {"chpt": "chiral perturbation", "2hdm": "higgs doublet", "gw": "gravitational wave", "cmb": "microwave background", "alp": "axion like", "smeft": "effective field theory", "heft": "effective field theory", "sm": "standard model", "eic": "electron ion collider"}
SAME = {"flavour": "flavor", "centre": "center", "colour": "color", "behaviour": "behavior"}


def skipped():
    return ({topics.single(w) for w in VAGUE | trends.common()} | VAGUE | trends.common()) - {"double", "three", "theory", "light", "coupled", "group", "two", "tree", "four", "complex", "minimal"}


def book(papers):
    """What the phrases of all papers look like together."""
    skip, seen, heads, single, forms = skipped(), collections.Counter(), collections.Counter(), collections.Counter(), {}
    met, on = collections.Counter(), collections.Counter()       # how often a phrase is met, and goes on into another word
    for p in papers:
        title, words, here = set(), set(), {}
        for part in ("title", "abstract"):
            for run in pieces(p[part]):
                words.update(x[1] for x in run)
                for k, g, goes in spans(run, skip):
                    here.setdefault(k, None)
                    met[k] += 1
                    on[k] += goes
                    if part == "title":
                        title.add(k)
                    else:
                        here[k] = form(g)
        seen.update(here.keys())
        heads.update(title)
        single.update(words)
        for k, f in here.items():
            if f:
                forms.setdefault(k, collections.Counter())[f] += 1
    seen = {k: n for k, n in seen.items() if n > 2 and k not in EMPTY}
    return dict(n=len(papers), known=set(topics.load()["table"]), skip=skip, seen=seen, heads=heads, on={k: on[k] / met[k] for k in seen}, single=single, forms={k: forms[k] for k in seen if k in forms})


def worth(k, b):
    """How telling a phrase is: rare enough, words that belong together, and common in titles."""
    n, all_, w = b["seen"].get(k, 0), b["n"], k.split()
    if not n:
        return 0
    rare, belong = math.log(all_ / n), .5
    if len(w) > 1:
        if not b["heads"].get(k):          # nobody names it in a title
            return 0
        w = [x for x in w if x != "of"]
        belong = (sum(math.log(all_ / b["single"][x]) for x in w) - rare) / (len(w) - 1) / rare
        if k in b["known"]:                # "dark photon": two everyday words, but topics.json lists it
            belong = max(belong, .4)
        if belong < .15:
            return 0
    title = (b["heads"].get(k, 0) + 1) / (n + 6)
    return min(rare, 6.5) * (.6 + .8 * min(belong, 1)) * min(title, .3) ** .7


def pick(p, b, easy=False):
    here, title = {}, set()
    for part in ("title", "abstract"):
        for run in pieces(p[part]):
            for k, g, goes in spans(run, b["skip"]):
                here.setdefault(k, []).append((part, form(g)))
                if part == "title":
                    title.add(k)
    points = {}
    for k, at in here.items():
        n, w = len(at), k.split()
        v = worth(k, b)
        if len(w) > 1:
            v *= 1 + .25 * (len(w) - 2)
        else:
            v *= .55 if k in ALONE or k not in BARE and sum(c.isupper() for c in written(k, at, b)) > (k != "lz") + ("-" not in written(k, at, b)) else 0
        goes = b["on"].get(k, 0)
        if easy and not v and k in b["known"] and (" " in k or len(k) > 5):
            v = .3
        v *= 1 if goes < .6 else 0 if goes > .72 and not re.search(r"[A-Z-]", written(k, at, b)) else .35      # half of something longer, like "holomorphic modular"
        if v:
            points[k] = v * (min(n - (k in title), 3) + 2.5 * (k in title)) ** .8
    out = []
    for k in sorted(points, key=lambda k: (-points[k], k)):
        f = written(k, here[k], b)
        if len(f) > WIDEST or any(alike(k, o) or short(f, o) or short(g, k) for o, g in out):
            continue
        if out and points[k] < .25 * points[out[0][0]] and len(out) > 1:
            break
        out.append((k, f))
        if len(out) == MOST:
            break
    return [f for _, f in out] if easy or len(out) > 1 else pick(p, b, True)


def alike(a, b):
    """Whether two phrases share a word, or a stem: quarkonium and quarkonia."""
    return bool({SAME.get(w, w)[:6] for w in a.split()} & {SAME.get(w, w)[:6] for w in b.split()})


def short(a, k):
    """Whether a is short for k, as SYK is for Sachdev-Ye-Kitaev."""
    if SHORT.get(a.lower().rstrip("s"), "?") in k:
        return True
    first = "".join(w[0] for w in k.split())
    a = a.lower().rstrip("s")
    return len(a) > 1 and " " not in a and (a == first or len(first) > 1 and len(a) > 2 and a.startswith(first))


def written(k, at, b):
    """The way most abstracts write it, in the number this paper uses."""
    mine = [f for part, f in at if part == "abstract"] or [f for _, f in at]
    forms = b["forms"].get(k) or collections.Counter(mine)
    end = collections.Counter(f[-1:].lower() == "s" for f in mine).most_common(1)[0][0]
    fit = {f: n for f, n in forms.items() if (f[-1:].lower() == "s") == end} or forms
    apart = {f: n for f, n in fit.items() if f.count("-") < k.count(" ")}      # "gravitational wave", though many write "gravitational-wave signal"
    if k.count(" ") == 1 and sum(apart.values()) >= .2 * sum(fit.values()):
        fit = apart
    return max(fit, key=lambda f: (fit[f], f))


def add(papers, listings):
    """Gives every paper its keywords, as "k". Without the listings, the papers themselves show what is common."""
    try:
        with gzip.open(listings, "rt", encoding="utf-8") as f:
            all_ = json.load(f)["papers"]
    except (OSError, ValueError, KeyError):
        all_ = {}
    b = book(list({**all_, **{p["id"]: p for p in papers}}.values()))
    for p in papers:
        p["k"] = pick(p, b)
