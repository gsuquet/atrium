# 8. Atrium confirms and writes alone

Agreed in December 2026.

**Decision.** Atrium checks what a person may do, asks them to confirm, and writes and merges with the key of its own
GitHub App. Cloudflare Access says who the person is, by their e-mail address, and Atrium knows the name of each
address. A risky change also needs the name of the thing, typed, and a passkey: to retire something, to open it to
everyone without a sign-in, or to bring back something that is open like that. Nobody goes to GitHub, and nobody needs an account
there.

**The key.** The private key of the App is a secret of the Worker. Atrium asks GitHub with it for a key that lasts one
hour. The key that can write opens one repository. It is made for one press, once Atrium has found that the person may
make the change. The keys to read are kept for ten minutes at most, in memory only. Among the projects, Atrium writes only
`platform.yaml` and the files in `groups/`, `people/` and `projects/`.

**The rules on GitHub.** Atrium writes with its own key only when it sees that a check is required, that branches must
be up to date, and that GitHub merges by itself. Two presses at once then cannot both go in. It follows only the
changes that the App itself proposed or, for a version, merged, and merges only the commit that it wrote or, for a
version, the one that it looked at. It cannot see whether the branches `atrium/**` are closed to others.

**The passkey.** What a person signs names them, the change with its answers and every file it writes, and the revision
of Git. Atrium seals it with the private key of the App, so nobody can prepare one for later. It holds for five minutes.
A signature for one change does nothing for another, nor for the same change once Git has moved. The public keys are in
D1. The first passkey of a person needs only their sign-in, and each further one needs a signature of one they have.

**Why.** A press in Atrium is enough, for people who never use GitHub. A second service that confirms each change would
also hold when Atrium itself is taken over, but it is one more thing to run while one person uses Atrium. It can be
added later, and nothing here has to change for it.

**The price.** Whoever takes over Atrium can change every repository that the App can write to, within what the required
checks allow. Then the App is suspended on GitHub, which stops it at once, and the changes are undone in Git. The
required checks of each repository must be in place before the App is installed there. Whoever steals a session before
the first passkey is added can add their own: the person then cannot add theirs, and tells the people who run the
platform.

**The repositories of components.** A repository names its projects in a small file of its own, so that nobody can move
the repository of somebody else. Atrium asks GitHub for a key that writes there only when the two agree.
[Decision 11](0011-versions-live-in-their-repository.md) says how.
