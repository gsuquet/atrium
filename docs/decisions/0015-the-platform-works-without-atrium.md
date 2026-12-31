# 15. The platform works without Atrium

Agreed in December 2026. Replaces [decision 12](0012-a-program-applies-the-files-to-cloudflare.md).

**Decision.** Atrium is one way to write the files of the projects, and nothing else needs it. Terraform in the
repository of the projects makes what they ask for on Cloudflare, and GitHub Actions runs it there. The program in
`apply/` is gone. What runs in a cluster will come from Git through Argo CD.

**The files belong to the platform.** Their `apiVersion` is `platform.gsuquet.com/v1alpha1`, and their schemas are next
to them. Atrium still checks each file that it reads. `.github/atrium.yaml` keeps `atrium.gsuquet.com/v1alpha1`,
because with it a repository lets Atrium move its versions.

**Why.** Another repository had to clone Atrium to run its program, so the platform depended on its own website.
Terraform needs far fewer lines, `infra` uses it already, and it remembers what it made, so nothing needs a tag.

**What Atrium still knows.** It follows the job called `cloudflare`, and goes by how that job ended. A failure counts
for the change whose commit it ran on, whichever project caused it. A change whose own run was cancelled shows a later
run while that runs, and works once one succeeds.

**The price.** The rules for an address are now written twice: in the core, which tells a person before the press, and
in the Terraform, which refuses a mistake that was written by hand. One rule stays in the core alone: a project opens no
address under one of another project. An address that was there first may stay, and the files do not say which was.

A mistake in one project stops the changes of all of them until it is corrected. The checks of the pull request make
that rare. A new address may also fail until its component has its first code, if Cloudflare refuses it before.

The program could make databases, buckets, queues and caches. Terraform makes these too, and
analytics. It cannot make an event stream yet, and for Git storage there is nothing to make.
