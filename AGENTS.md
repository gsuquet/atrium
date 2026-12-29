# AGENTS.md

Read [`README.md`](README.md) and [About the architecture](docs/explanation/about-architecture.md) before structural
changes.

## Rules for agents

* The test comes first: write one example that fails for the right reason, then the least code that passes, then make
  it clear. A repair starts with a test that shows the fault.
* The core imports nothing and has no network, clock or random number. A tool lives in its own folder of
  `adapters/src/`, passes `adapters/src/contract.ts`, and keeps its own words: the core says "a change", only the
  GitHub adapter says "pull request".
* The API is the only way in. The website and the CLI hold no rule and no key.
* `apply/` is a program of its own, which GitHub Actions runs. Only its tests run here, with an example Cloudflare:
  never run it with a key.
* A new package needs a reason, written in the pull request.
* `limits.json` holds every limit. Raise one only in the change that needs it, and say why.
* Use the words of [About the architecture](docs/explanation/about-architecture.md#words) in the website, the CLI and
  the API.
* No comments: a comment that seems needed means the design is wrong. Only `# vX.Y.Z` pin comments and tool
  directives (`#MISE`, `#USAGE`, `# shellcheck`, `# yaml-language-server`, shebangs) stay.
* Never deploy, and never call Cloudflare or a cluster: a merge to `main` is the deployment.
* Public repository: never write employer or client names, nor words that label a context as work or
  personal. Before each commit, check `git grep` for them.
* Pin every tool in mise (with lockfile), every npm package exactly (with lockfile), and every GitHub Action by commit
  SHA with a version comment.
* Conventional commits; pre-commit hooks must pass, never `--no-verify`.
