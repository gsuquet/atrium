# 17. Each type is a file of the platform

Agreed in December 2026.

**Decision.** A type of component or resource is one file, in `types/`, that belongs to the people who run the platform.
It says what people read about the type, what a project can choose, and which places offer it, at what price. The core
knows no type by name. What a cluster runs now is another file, `releases/<component>.yaml`, so what a component is and
which version of it runs change apart from each other.

**Why.** A new type was a change of Atrium and of every tool beside it, and each held its own list. OpenChoreo, a
platform for Kubernetes, gives each type an object of its own, which the platform owns and the projects only name. A
release apart from the component keeps the history of versions out of the file that people write, and a tool such as
Renovate, or Atrium later, can move a version without touching the rest.

**What we did not take.** OpenChoreo's types hold templates. Ours are plain data: `makes` names what a tool makes, and
the tool, not the file, knows how. There are no traits, no environments and no pipelines, because nothing here needs
them yet: a preview belongs to a branch, and what goes live is one version.

**The price.** A mistake in the file of a type stops every project that has something of this type, as a mistake in
`platform.yaml` stops everybody. So the checks of `gitops-tenants` refuse a type that does not fit its schema, or that
loses a place while something still runs there. Atrium reads one file more for each type, and the icon of a type that
the website does not know is a plain one.
