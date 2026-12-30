# 5. One file for each thing

Proposed in December 2026.

**Decision.** Git describes each project, component, resource and endpoint in one small file. A group has
one when it owns projects or runs the platform, and a person only as an exception, as
[decision 7](0007-people-outside-git-rules-inside.md) says. Atrium adds or
changes these files, keeps the fields it does not know, and never writes the settings of a tool. What the platform
offers is in `platform.yaml` and in one file for each type, as [decision 17](0017-each-type-is-a-file.md) says. Something retired keeps its file, with a mark that says
until when its data is kept.

**The shape.** Each file looks like a Kubernetes resource: `apiVersion: platform.gsuquet.com/v1alpha1`, `kind`,
`metadata.name` and `spec`. Atrium installs no custom resource definition, and no cluster reads these files. It refuses
a version or a kind that it does not know, and a name that is not the one in the path.

**Why.** A change shows one thing in one place, so a person can read it, or write it without Atrium. The core reads the
same words for every tool, and a new place to run is a change in Git instead of a change of the core. Because retiring
is a mark, bringing back is taking it away. The version in each file lets the format change later while the old files
can still be read, and the shape is one that people and their editors know.

**The price.** The files are longer, and the name is written twice. They look like something to apply to a cluster, so
Argo CD must not follow their folders: without the definitions it would fail. Something has to turn these files into
Workers, addresses and manifests: GitHub Actions for Cloudflare first, then the delivery of the clusters. The manifests
that `gitops-tenants` already holds under `clusters/` stay as they are, and Atrium leaves them alone.
