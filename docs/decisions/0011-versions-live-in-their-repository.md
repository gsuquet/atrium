# 11. Versions live in the repository of their component

Agreed in December 2026.

**Decision.** On GitHub, a version is a pull request that was merged into the main branch, and a preview is one that
waits. Put it live merges the pull request of the preview. Go back a version brings the files of the older version back
in one commit, with a pull request of its own. Nothing about versions is written in the repository of the projects.

**Each repository names its projects.** Whoever may change a project can write any repository in it. So Atrium shows
and moves versions only when `.github/atrium.yaml`, on the main branch of that repository, names the project. Only
people who may write to the repository can add it. A repository that Atrium cannot open, or that names another project,
is left to Git, and Atrium says what to do.

**What is ready.** The required checks passed, and the pull request holds exactly what the main branch will hold once
it is merged: it is up to date with it, not only equal to it by chance. GitHub is asked again at the press, and merges
only the commit that was looked at.

**The key.** Atrium reads all repositories that its App was given with one key, which can only read. For a press, it asks
for a key that writes to one repository, once the rules of the core and the file agree. As with the projects, it writes
only where GitHub requires a check on an up-to-date branch.

**Going back keeps `.github`.** The checks and the small file stay as they are now, or going back could take away the
rules that hold Atrium. The App has no permission to change workflows, so a version that changes one is merged on
GitHub.

**What is written in Git.** The commit on the main branch has the line `Atrium-Change:`, as in [decision
6](0006-one-pull-request-for-each-change.md), and a line `Atrium-Version:` with the version that it brought. Atrium
believes them only for a project that the repository names, and only in what it merged itself, and for a way back in
the commit that it proposed. So a version keeps its name when it comes back.

**Why.** The history of the main branch already is the list of what was live, and people who do not use Atrium see the
same. A second list in the repository of the projects would be wrong as soon as somebody merges by hand.

**The price.** Whoever may add a component can find out whether the App may open a repository with a given name. A
branch that is not up to date has to be updated before it goes live. A version can go back only while it is among the
last 20 commits. What a version did outside of its files, such as a change of a database, does not come back.
