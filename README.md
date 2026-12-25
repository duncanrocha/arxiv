# Duncan's paper list

A page that ranks new hep-ph and hep-th papers by how close they are to your own, and shows papers by names you follow.
It runs by itself on GitHub. No Claude or other AI service is involved.

## Set it up
1. Make a new **public** repository on GitHub, such as `arxiv`. (Pages needs a paid plan for a private one.) It gets its own address, `USERNAME.github.io/arxiv`, and leaves a personal site on the same account as it is.
2. Upload everything in this folder, including `.github`.
3. In **Settings > Pages**, set Source to **GitHub Actions**.
4. In **Actions**, open "Update the paper list" and press **Run workflow**. The page's address shows on the finished run.

If a run says it may not push, go to Settings > Actions > General and allow "Read and write permissions".

## Move it to your own domain
No address is written into the files, so nothing here changes.
1. On the page, open **Names I follow** and press **Export names**. Browsers keep names per address, so they don't move by themselves.
2. In **Settings > Pages**, enter the domain under Custom domain, and add the DNS record that GitHub's help asks for at your domain provider.
3. Open the page at the new address and press **Import names**.

## What happens each weekday
At 10:41 and 14:41 UTC the job reads the last 30 days of hep-ph and hep-th from arXiv, ranks them, and republishes the page.
GitHub can start a job late. If arXiv is down, the job uses its daily feed, and if that fails too, the last list stays up.

## How the ranking works
Each title and abstract is compared with those of your papers by shared words and word pairs. Rare words count for more, and so do words that run through several of your papers. Past co-authors get a boost.
A score of 100 is how close your own papers typically are to each other. It matches words, not meaning, so it can miss a related paper that uses different terms.
New papers of yours, and their co-authors, are picked up from INSPIRE.

## Change it
In `config.json`:
- `categories`: arXiv categories to read
- `extra_topics`: phrases to rank for as if they were a paper of yours, such as "neutrino dipole portal"
- `extra_collaborators`: more names to treat as co-authors
- `coauthor_areas`: fields where a co-author's name counts, because other fields have people with the same names
- `inspire_author`: the INSPIRE profile to follow

Everything in the repository is public, including your co-author list. The names you add on the page are not: they stay in your browser.

Titles and abstracts come from arXiv, which doesn't run or endorse this page.
