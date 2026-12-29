# 7. People outside Git, rules inside

Agreed in December 2026.

**Decision.** The sign-in tool holds the people and their groups. Git holds the rules: the limits of everyone in
`platform.yaml`, a small file for each group that owns projects or runs the platform, and whose each project is. A
person has a file only as an exception. The core asks the `sign-in` port for the groups of who is there, and knows no
tool behind it.

**Why.** With hundreds of people, a file for each would be a commit for every arrival, departure and change of team. A
sign-in tool does that already, in one place, for everything else too. The rules change seldom, and stay where a change
is reviewed and kept. When somebody leaves, the projects of their group go on.

**The price.** Who was in which group, and when, is no longer in the history of Git, but in that of the sign-in tool.
Atrium lets nobody in while that tool does not answer. Atrium alone checks who may do what, because the checks on the
side of Git do not know the groups. A group that gets another name in the tool needs it in Git as well. The own projects
of who left need a new owner, by a change in Git.

**In which order.** First one person, with their GitHub account and the limits of everyone. Then the teams of an
organisation on GitHub, or the groups of an OpenID provider, each as one more adapter. The files do not change for it.
