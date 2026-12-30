# 16. A type for each need, not for each product

Agreed in December 2026.

**Decision.** A resource has the type of what a project needs, and no product has a type of its own. The first ones are:
database, file storage, queue, cache, event stream, analytics and Git storage. What only one provider needs is in the
file under `provider`, then under the name of that provider. Atrium keeps it when it writes the file, and never reads
it: the program of that provider does.

**Why.** [Decision 9](0009-the-platform-chooses-the-provider.md) hides the provider from a project. Cloudflare has a
product for each of these types, and so do others. A type named after a product would tie the project to it, and a
setting beside `type` would look like something that every provider understands.

**What is no type.** Hyperdrive holds no data: it brings a component on Cloudflare to a database that runs elsewhere.
So it is a setting of that database, under `provider.cloudflare`, and `runs` still says where the data is.

**The price.** Atrium does not write these settings. The people who run the platform add them in Git. A mistake in them
does not show in Atrium, only in the checks of the pull request. A missing password shows later still: the job that makes
the storage fails, and names what waits. Atrium also cannot tell that a provider does not make a type yet, or that it
waits for a secret, so the platform offers only what its tools can make. A
place whose databases are made by hand has to offer them too, and the `keeper` of the type then names another one.
