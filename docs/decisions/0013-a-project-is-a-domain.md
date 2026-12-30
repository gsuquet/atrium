# 13. A project is a domain

Agreed in December 2026.

**Decision.** A project is a domain, in the sense of domain-driven design: what belongs together because it serves one
purpose and uses the same words for the same things. It is named after that purpose, such as `developer-platform`. An
app or a repository is a component in it, and keeps its own name, such as `atrium`.

**Why.** The rules of a project are already those of a domain. It has one owner, and only its own components use its
databases. If each repository had a project of its own, two apps that serve the same purpose could not share a
database, and a second app would need a new project, with its members and rights written again.

**How to tell where something belongs.** Put it in the domain that is there when both of these are true, and start
another project when one is not:

* It serves the same purpose, so its people use the same words.
* The same owner decides about it.

A domain needs no second app: one component is enough. Two domains never share a database. One asks the other through
an address.

**The price.** A name is hard to change later, because the history, the tag on Cloudflare and the file in each
repository hold it. What the platform lists in `notRetired` counts for the whole domain, so nothing in it can be
retired with Atrium. Atrium cannot tell a domain from an app, so it does not check any of this: people do, when they
name a project.
