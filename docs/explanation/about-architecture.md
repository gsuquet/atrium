# About the architecture

You ask Atrium. Atrium changes Git. Your clusters and Cloudflare follow Git. This page describes the design that the
repository is built towards; the [README](../../README.md) says what exists today.

## The core knows nobody

Atrium is hexagonal. The core holds every rule: paths, checks, limits, rights and notifications. It says what it needs
as a port, and an adapter does it with one tool.

| Port | What it is for | First tool | Second tool |
|---|---|---|---|
| code | Read and propose changes in Git | GitHub | GitLab |
| runtime | Where components run | Cloudflare | Kubernetes |
| delivery | Bring a merged change to life | Workers Builds | Argo CD |
| sign-in | Who you are | GitHub | Any OpenID provider |
| secrets | Pass a value on, once | Workers secrets | external-secrets |
| signals | Health and use | Cloudflare | VictoriaMetrics |
| cost | What it costs | Cloudflare | OpenCost |

The second tool shows that the port holds. Each port also has a pretend adapter, in memory, which runs the whole of
Atrium in the tests and on a laptop, without an account.

What this asks of the code:

* **The core imports nothing.** No tool, no network, no clock, no random number. `mise run lint:code` blocks it.
* **A new tool is a new folder** in `adapters/src/`. It passes [the contract tests](../../adapters/src/contract.ts), or
  it does not come in. The core does not change.
* **The words of a tool stay in its adapter.** The core says "a change", only the GitHub adapter says "pull request".

Today a port asks its adapter two things: the name of its tool, and whether it works. Each port grows with the first
path that needs it.

## One API, several ways in

The website, the CLI and the agents all use `/api/v1`. The website is made of static files and holds no key; only the
API does. Once Atrium has its first release, v1 only gains things: what would break a client opens `/api/v2`.

The same code runs in two places:

| | On Cloudflare, first | In a container |
|---|---|---|
| Entry | [`api/src/worker.ts`](../../api/src/worker.ts) | [`api/src/container.ts`](../../api/src/container.ts) |
| Website | Static files of the Worker | Static files in the container |
| Index and usage | Two D1 databases | Two SQLite files |
| Regular work | Cron trigger, every 5 minutes | A timer in the process |

The databases and the regular work are not there yet.

## Where everything is kept

Git holds the truth: `infra` for the clusters, their add-ons and the types, `gitops-tenants` for the projects. Atrium
keeps an index of it, so that a page never waits for Git, and can build that index again. Values of secrets pass
through Atrium once, to the secret store, and are never written to a commit or a log.

## Who may do what

Atrium never has more rights than the person in front of it. It merges in your name, with your sign-in. Its own key
reads and proposes, and cannot merge. Every rule is checked twice: Atrium gives the clear answer, then Git and the
cluster make sure that nobody gets around it.

## Words

| Say | Not |
|---|---|
| Project, component, resource, endpoint | App |
| Runs at home, runs on Google Cloud, runs on Cloudflare | Place, namespace, Worker |
| Add-on | Platform component |
| Test, Live | Staging, production |
| A change | Pull request, merge request |
| Works, slow, failed | Synced, degraded, CrashLoopBackOff |
| Background job | Worker |

## What to build first

1. Core: paths and rules, with a pretend GitHub.
2. First Worker: one real commit, with its time measured.
3. Reading: the first projects as they are, changing nothing.
4. The first project, with previews, then Atrium itself as the second one.
5. Clusters, then signals, cost and GitLab.
