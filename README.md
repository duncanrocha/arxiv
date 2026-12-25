# Duncan's paper list

A page that ranks new hep-ph and hep-th papers by how close they are to your own and to the ones you like. It moves the papers you save off the main list and keeps them in folders, split into not read and read, on a map and as BibTeX, lets you review new papers one at a time, shows papers by names you follow, has a Trends tab on what is rising and fading, lists the papers that cite yours, and finds more papers like any other one.
It runs by itself on GitHub. No Claude or other AI service is involved.

## Set it up
1. Make a new **public** repository on GitHub, such as `arxiv`. (Pages needs a paid plan for a private one.) It gets its own address, `USERNAME.github.io/arxiv`, and leaves a personal site on the same account as it is.
2. Upload everything in this folder, including `.github`.
3. In **Settings > Pages**, set Source to **GitHub Actions**.
4. In **Actions**, open "Update the paper list" and press **Run workflow**. The page's address shows on the finished run.

If a run says it may not push, go to Settings > Actions > General and allow "Read and write permissions".

## Move it to your own domain
No address is written into the files, so nothing here changes.
1. On the page, open **Settings**, then **Back up or move your data**, and press **Export everything**. Browsers keep your data per address, so it doesn't move by itself.
2. In **Settings > Pages**, enter the domain under Custom domain, and add the DNS record that GitHub's help asks for at your domain provider.
3. Open the page at the new address and press **Import**.

## Sync across devices
Open **Settings**, then **Sync across devices**, on the page. It has the links and the steps:
1. Make a **private** repository, `arxiv-feedback`. Not this one, which is public.
2. On each device, make a fine-grained personal access token for that repository alone, with Contents: Read and write.
3. Paste it into the page.

The page keeps everything in one file there, `feedback.json`. Each like, folder or note carries the time it last changed, and the latest change wins, so devices can be offline and catch up later. GitHub keeps every earlier version of the file.
The token stays in the browser. Any page at the same web address could read it, which includes a personal site at `USERNAME.github.io`. A domain of its own for this page would separate the two.
To stop syncing on a device, press **Remove the key from this device**, and delete the token on GitHub.

## What happens each weekday
At 10:41 and 14:41 UTC the job reads the last six weeks of hep-ph and hep-th from arXiv, counts the trends and republishes the page. The list shows the last 30 days. The page ranks them when you open it.
GitHub can start a job late. If arXiv is down, the job uses its daily feed, and if that fails too, the last list stays up.

## How the ranking works
Each title and abstract is compared with those of your papers by shared words and word pairs. Rare words count for more, and so do words that run through several of your papers. Past co-authors get a boost.
Papers you like count almost as much as your own, and papers like them move up. Papers like the ones you dislike move down by a little more than that. Boosted topics add 35 points each, for up to two.
A score of 100 is how close your own papers typically are to each other. It matches words, not meaning, so it can miss a related paper that uses different terms.
New papers of yours, and their co-authors, are picked up from INSPIRE.

Reference lists count too. `cites.py` reads them from INSPIRE, and a paper that cites the same work as one of yours moves up by as much as 50 points. References that many recent papers share, or that have thousands of citations, count for little. A paper whose list has nothing in common with yours loses up to 40% of its score, and a paper that cites you is always listed. New papers usually have their list on INSPIRE within a day or two. Until then words alone decide, and the next run adds the list.
The first run asks INSPIRE about 100 times, one request every few seconds, and later runs a handful of times. If INSPIRE is down, the page keeps the last citing papers and the references it has already read.

## Names
Papers by everyone you follow are in one list, newest first. While you type a name, the page suggests authors from the last 30 days and from INSPIRE's public author search. If you pick one, the page follows that person's INSPIRE profile, which tells people with the same name apart and also finds their papers outside your categories. A name added as typed is matched by its spelling alone, and you can match it to a profile later. The people suggested to you are your co-authors and the authors of papers you liked or saved. The search goes from your browser to INSPIRE, with the name you typed or the profile numbers of the people you follow.

## More like this
The page compares a paper's words with the last 30 days and with an index of the older listings, `docs/older.json`, which each run builds with `older.mjs` and publishes without storing it here. It also asks INSPIRE for the works that paper cites, and shows the closest. That request goes straight from your browser to INSPIRE, only when you press the button or open an older paper.

## How topics work
Links can mark a paper in one tap: `#save/ID`, `#like/ID`, `#hide/ID` and `#read/ID` after the page's address, with an arXiv number for ID. Each opens the paper and offers an undo, and a second tap changes nothing. `#for-you/ID` only opens it.

`topics.json` holds the topics, their colors and their words. A number after a word is its weight, and a word cut short with `~` matches longer ones. Each paper goes to the topic with the most points, with titles counting three times.

## How the Trends tab works
The last four full weeks are compared with the 13 before, and the last 13 with the 39 before. Everything is a share of the papers in its period, so quiet weeks don't look like trends. A phrase is named only when its change is larger than chance usually gives, and the job measures that each time by dealing the same papers out at random.
The first run reads about 15 months of listings from arXiv, one week at a time, which takes several minutes. Later runs carry that copy along in GitHub's cache, so they read only the last weeks. If GitHub drops the copy after a quiet week, the next run reads it again. If anything fails, the last trends stay up.

## Change it
In `config.json`:
- `categories`: arXiv categories to read
- `extra_topics`: phrases to rank for as if they were a paper of yours, such as "neutrino dipole portal"
- `extra_collaborators`: more names to treat as co-authors
- `coauthor_areas`: fields where a co-author's name counts, because other fields have people with the same names
- `inspire_author`: the INSPIRE profile to follow

Everything in the repository is public, including your co-author list. What you do on the page is not: likes, saved and hidden papers, folders, notes, topics and names stay in your browser, and in your private repository if you turn on syncing.

## The files
- `update.py`: reads arXiv and INSPIRE, writes `docs/papers.json`
- `topics.py`, `topics.json`: sort papers into topics
- `keywords.py`: picks up to three keywords for each paper from its title and abstract, using phrases that other papers use too. Words to skip and words that can stand alone are at the top.
- `cites.py`: reads references and citing papers from INSPIRE, writes `docs/citing.json`
- `older.mjs`: builds the index of older papers
- `digest.mjs`: writes `docs/digest.json`, the newest batch in short, from published papers alone. `digest-state.json` holds what the last digest had seen.
- `trends.py`: counts what is rising and fading, writes `docs/trends.json`. The limits are at the top.
- `docs/rank.js`: ranking, groups and the map's layout. The numbers to adjust are at the top.
- `docs/store.js`: what your browser keeps, and how two copies merge
- `docs/sync.js`: reads and writes that data in your private repository
- `docs/app.js`, `docs/style.css`, `docs/index.html`: the page

Titles and abstracts come from arXiv, which doesn't run or endorse this page.
