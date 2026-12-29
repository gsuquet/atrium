# 6. One pull request for each change

Proposed in December 2026.

**Decision.** On GitHub, each change is a branch with one commit, a pull request, and a squash merge. Atrium checks what
the person may do, asks them to confirm, and writes [with the key of its own GitHub
App](0008-atrium-confirms-and-writes-alone.md). The commit message holds what was pressed and by whom, on a line that
starts with `Atrium-Change:`. Atrium finds its changes again by the name of their branch, `atrium/`, and by that line. It
asks GitHub through GraphQL.

Until that App is set up, a request brings a GitHub key of its own, and Atrium writes with that one. The GitHub adapter is
the same: only the key it is given changes.

**Why.** Nobody needs a GitHub account, or has to go to GitHub to approve. `gitops-tenants` takes only signed commits
that come through a pull request, and a pull request waits for its checks. GitHub signs these commits itself, in the
name of the key's owner. GraphQL reads the whole description at one revision with one call, and proposes a change with
one more, where the other API of GitHub needs a call for each file. The free plan of Cloudflare allows 50 calls for a
request.

**The price.** With one key for everybody, GitHub cannot tell people apart: only Atrium checks their rights, and
whoever takes over Atrium can write wherever its key can. The required checks of each repository are what limits that.

GitHub cannot be told "merge only if `main` did not move". Atrium looks just before it merges, and a repository with
checks must ask for branches that are up to date. Without checks, two changes that are pressed within the same
fraction of a second could both go in. Writing a file again also loses the comments that somebody wrote in it.
