# About the checks

One red check blocks the merge, for a person and for an agent. The checks need no key, because the tests use pretend
tools. The limits are kept in [`limits.json`](../../limits.json), so raising one is a change that everybody sees.

## What runs today

| Question | Check | Command |
|---|---|---|
| Does it do the right thing? | Tests of the core, the adapters, the API and the CLI. The API runs on the Worker's own engine and on Node.js | `mise run test` |
| | Main journeys in a browser, on the Worker and the container, with the keyboard | `mise run check:journeys` |
| | Allowed imports, types and style | `mise run lint:code` |
| Is the website good? | Lighthouse as a phone, on three pages, the middle of 5 runs | `mise run check:lighthouse` |
| | Every page with axe, light and dark, on a phone and a laptop | `mise run check:journeys` |
| Is it light? | Compressed size of the first visit, of every page together, the Worker and the CLI | `mise run check:sizes` |
| Is it safe? | Known holes with a repair, in npm packages and in Go, and the licences of what we ship. Every night too | `mise run check:packages` |
| | No secret in any commit, every version pinned | `pre-commit run --all-files` |

A hole without a repair does not block. There is no goal for "percent covered": it is easy to reach with tests that
check nothing.

## What is still to come

Each one is agreed, and arrives with the first code it can check:

| Check | Arrives with |
|---|---|
| API v1 compared with the last release | The first release |
| Processor time of every route and of the timer, and calls and rows for each page | The first real adapter |
| Sizes compared with `main` | The first release |
| Scan of the container image and of our own code | The container image |
| Database steps that can be undone | The first database |
| A small test after each merge, which goes back if it fails | The first deployment |
