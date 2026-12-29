# 5. One file for each thing

Proposed in December 2026.

**Decision.** Git describes each project, component, resource, endpoint and person in one small file of plain fields.
Atrium adds or changes these files, keeps the fields it does not know, and never writes the settings of a tool. What the
platform offers, and at what price, is one more file, `platform.yaml`. Something retired keeps its file, with a mark that
says until when its data is kept.

**Why.** A change shows one thing in one place, so a person can read it, or write it without Atrium. The core reads the
same words for every tool, and a new place to run is a change in Git instead of a change of the core. Because retiring is
a mark, bringing back is taking it away.

**The price.** Something has to turn these files into Workers, addresses and manifests: GitHub Actions for Cloudflare
first, then the delivery of the clusters. The manifests that `gitops-tenants` already holds under `clusters/` stay as
they are, and Atrium leaves them alone.
