# 9. Pages read an index

Agreed in December 2026.

**Decision.** With its own key, Atrium keeps a copy of the files, the changes and the versions in a D1 database, and
answers every page from it. A timer refreshes the copy every 5 minutes. While a change moves, a page starts a refresh
behind its answer, every 10 seconds at most for everybody together. A press refreshes the files and the
changes first, then checks everything on them. The versions of one component are read again when a press moves it.

**Why.** All people share the 5,000 points an hour that GitHub allows one App, and a page could cost five calls. One
open tab, or one person who reloads, could use them up for everyone. A page also waited for GitHub, and did not open
when GitHub was away.

**What is kept.** One row for all files, one for each change, one for the versions of each repository, and one with
the time of the last refresh. The files are in one row because every page needs all of them, and because one row is
always whole. A row is written only when it changed: Cloudflare counts rows. An answer that was asked for earlier
never replaces a later one, and a change that is in Git stays so.

**The limit for each person.** Only a press costs calls, so only presses are counted, 60 an hour. The count is in the
same database. When nobody can count, nobody can press.

**What stopped is closed.** A pull request whose check failed, or that came late, stayed open, and could still go in
after Atrium had said that it stopped. The timer closes it and removes its branch. Only the timer does so, with a key
to write that it makes when there is something to close.

**The price.** What somebody changes in Git by hand, also a right that they take away, shows after 5 minutes at most.
A press sees it at once. A row in D1 holds 2 MB, so all files together may not be larger. If the tables get another
shape, their names get the next number, and Atrium fills them again.

**What can come later.** GitHub can tell Atrium at once that something changed. It would start the same refresh, and
the timer would stay for what gets lost.
