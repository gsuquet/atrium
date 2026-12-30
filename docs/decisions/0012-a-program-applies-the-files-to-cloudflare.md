# 12. A program applies the files to Cloudflare

Proposed in December 2026. Replaced by [decision 15](0015-the-platform-works-without-atrium.md) before it ran on an
account, and the program is gone.

**Decision.** A program in `apply/` reads the files of the projects, compares them with Cloudflare, and says what it
would change. It changes it only when it is told to with `--change`. GitHub Actions runs it in the repository of the
projects, with a key that Atrium never sees. The API and the website do not import it.

**What it makes.** A Worker for a web app or a service, a D1 database, an R2 bucket, a queue or a KV namespace for a
resource, and a custom domain for an address. Everything has the name that it has in Git.

**Closed first.** Each Worker gets a sign-in in front of all of it: its previews, its `workers.dev` address and every
address without a rule. Cloudflare puts a sign-in that somebody made by hand for one of these first. The program names
it and leaves it alone, and stops when it keeps something retired open. An address opens by a rule of its own. Atrium
keeps no e-mail address in Git, so three policies of Cloudflare Access, made by hand, say who `internet`, `sign-in`
and `platform` are.

**Closing comes before everything else.** The program first closes, in every project, what Git closes or opens to fewer
people. A mistake in another file, a missing policy or a failure in another project does not stop that. A mistake in
`platform.yaml` does: then the program changes nothing. The sign-in of a
closed address stays, and lets nobody in, so the address cannot open again by accident. An address that moves to another
component closes for a moment, so that nobody reaches a component that was never open to them.

**What it never does.**

* It deletes no database, bucket, queue, cache or Worker. When the time of something retired is over, it says so.
* It touches nothing that it did not make. What it makes has the tag `atrium-project`, and a person hands over what
  exists already by giving it that tag.
* It gives a project nothing of an older one with the same name. When the file of a project says when it `started`, what
  the program makes also has the tag `atrium-started`, and both have to match.
* It makes no storage that speaks something else than `platform.yaml` promises: a D1 database speaks SQLite.
* It undoes nothing because a file is missing. To close an address, Git has to say `nobody`.
* It deploys no code. The repository of the component does, and its `wrangler.jsonc` names the resources that it uses.

**Each project for itself.** A Worker without code, and an address that waits for it, are no failure. A project that is
stopped is one, but only for itself. So the program ends by writing one line that says which projects failed and which
addresses still wait. GitHub keeps it as a notice of the job, and the `delivery` adapter reads it there. Without that
line, Atrium goes by how the job ended.

**Retired.** The addresses close and nobody passes the sign-in of Atrium any more. The Worker and its data stay, so
bringing it back is the same in reverse. Its cron triggers go on until its code is taken away.

**One package.** `cloudflare`, the client that Cloudflare publishes, has no dependency of its own. It knows how each
list goes on to its next page, and its types say what each call takes. The program does not run in a Worker, so its
size does not matter.

Its lists of tags and buckets stop after the first page, so the program reads those itself.

**The price.** The tags are a public beta of Cloudflare. A new Worker has no address until its code is there, so the
program runs once more after the first deployment. None of this has run on a real account yet: the tests use an example
Cloudflare, written from the types that Cloudflare publishes.
