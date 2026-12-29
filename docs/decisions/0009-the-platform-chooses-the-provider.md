# 9. The platform chooses the provider, not the project

Agreed in December 2026.

**Decision.** A project asks for a kind of storage: a database, file storage, a queue or a cache. It never chooses the
provider, and Atrium does not show it on the pages of the project. The people who run the platform choose it for each
kind in `platform.yaml`, or leave it to Atrium, and see on the Platform page who keeps what. Where a component runs
stays a choice of the project.

**Why.** Who writes an online shop needs a database, not an opinion about clouds. The platform can take another provider
for what is new without a word to the projects.

**What a project still sees.** What its code has to know, and nothing more: a database speaks PostgreSQL or SQLite, and
Atrium asks which one only when the platform has both. The sizes, the cost and the backup are those of the provider that
Atrium takes.

**The price.** The file of a resource keeps `runs`, written by Atrium: the data is somewhere, and a new choice of the
platform must not lose it. So whoever reads the file, or a mistake in it or in `platform.yaml`, can see the provider, and Atrium does
not move data that exists yet. Two providers that speak the same language are not always reached the same way: a database
that only the code on its own provider can reach ties that code to it. The platform avoids that by offering only
databases that are reached like any other of their language.
