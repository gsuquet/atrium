# 10. Pages read an index

Agreed in December 2026.

**Decision.** With its own key, Atrium keeps a copy of the files, the changes and the versions in a D1 database, and
answers every page from it. A timer refreshes the copy every 5 minutes. While a change moves, a page starts a refresh
behind its answer, every 10 seconds at most for everybody together, and it reads the versions only of the repository
of that change. A press refreshes the files and the changes first, then checks everything on them. For versions it
checks the copy, and GitHub is asked again just before the merge. When a press could not move a version, its
repository is read again.

**Why.** All people share the 5,000 points an hour that GitHub allows one App, and a page could cost five calls. One
open tab, or one person who reloads, could use them up for everyone. A page also waited for GitHub, and did not open
when GitHub was away.

**What is kept.** One row for all files, one for each change, one for the versions of each repository, one for
how far all merged changes are, and one with the time of the last refresh. The files are in one row because every page needs all of them, and because one row is
always whole. The last 300 changes are also together in one row, because Cloudflare counts every row that is read, for
everybody together: a page that looked through them one by one could use up a day for all. For the same reason a row
is written only when it changed. A refresh that began earlier never replaces what a later one kept of the same
repository, and a change that is in Git stays so.

**What is asked.** Only the pull requests of Atrium are read in full, and only until they ended, so a refresh stays
short whatever else is in the repository. A change that did not end is followed until it does, however many came after
it. If somebody opens an ended one again by hand, Atrium sees it while it is among the last 100 pull requests.

**The limit for each person.** Only a press costs calls, so only presses are counted: 10 a minute, and 60 an hour.
GitHub also limits how fast one App may write. The count is in the same database. When nobody can count, nobody can
press.

**What stopped is closed.** A pull request whose check failed, or that came late, stayed open, and could still go in
after Atrium had said that it stopped. The timer closes it and removes its branch. Only the timer does so, with a key
to write that it makes when there is something to close.

**What cannot be read.** One repository that GitHub does not answer about does not hide the others. A page asks once for
versions that the index never had, and then only the timer tries again.

**The price.** What somebody changes in Git by hand, also a right that they take away, shows after 5 minutes at most.
A press sees it at once. A row in D1 holds 2 MB, so all files together may not be larger. If the tables get another
shape, their names get the next number, and Atrium fills them again. The timer reads the files each time, also when Git
did not change, so that a new Atrium that reads them differently does not stay with the old copy.

**What can come later.** GitHub can tell Atrium at once that something changed. It would start the same refresh, and
the timer would stay for what gets lost.
