# 14. GitHub deploys with the action of Cloudflare

Agreed in December 2026.

**Decision.** GitHub Actions puts Atrium live and makes the previews, with `cloudflare/wrangler-action`. Atrium has no
deployment program of its own, and Cloudflare is not connected to the repository.

**Why.** The way to deploy is a file in Git, which a pull request changes and the checks read. A component in another
repository can use the same few lines.

**What stays true.** Only `main` reaches the live Worker. A version that was put live and does not answer is taken back. A preview has a
Worker and a token of its own, and forks and bots get none.

**The price.** The token of the live Worker is kept at GitHub instead of Cloudflare. So whoever runs the repository, or
gets code into `main`, can use it, and so can the packages and actions that this one job runs. Three things
hold it: the environment `production` lets in `main` alone, the token should change one Worker and no more, and a person
merges every new version of an action or package that this job runs.
