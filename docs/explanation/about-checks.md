# About the checks

One red check blocks the merge, for a person and for an agent. The checks need no key, because the tests use pretend
tools, and an example GitHub that answers with GitHub's own published schema. The limits are kept in
[`limits.json`](../../limits.json), so raising one is a change that everybody sees.

## What runs today

| Question | Check | Command |
|---|---|---|
| Does it do the right thing? | Tests of the core, the adapters, the API and the CLI. The API runs on the Worker's own engine and on Node.js | `mise run test` |
| | Main journeys in a browser, on the Worker and the container, with the keyboard | `mise run check:journeys` |
| | The passkey of a real Chrome, from its first use to a risky change | `mise run check:journeys` |
| | Allowed imports, types and style | `mise run lint:code` |
| Is the website good? | Lighthouse as a phone, on three pages, the middle of 5 runs | `mise run check:lighthouse` |
| | Every page with axe, light and dark, on a phone and a laptop | `mise run check:journeys` |
| Is it light? | Compressed size of a first visit to the heaviest page, of every page together, the Worker and the CLI | `mise run check:sizes` |
| | Processor time and calls to GitHub of every route, with 10 projects of 4 components and 400 pull requests, the middle of 31 runs | `mise run check:routes` |
| Is it safe? | Known holes with a repair, in npm packages and in Go, and the licences of what we ship. Every night too | `mise run check:packages` |
| | No secret in any commit, every version pinned | `pre-commit run --all-files` |

A first visit downloads the start of the website, which holds the page of a path, then the page that was asked, and the
letters from A to Z. The letters with an accent have files of their own, and a browser asks for them only when a page
shows one. The check also counts the font of the commands, which few pages show. A new page is counted when it is the
heaviest. A second after the first page is there, Atrium also gets the home page and a project ready, so that they open
at once.

A route may ask GitHub eight times: the two keys of the App, to read and to write, the files, three pages of pull
requests, the proposal and its merge. A change that GitHub does not take at once asks more, and is not in this check.
The free plan of Cloudflare stops a request after 50 calls.

The routes are timed after a first run, as in a Worker that is already awake. The first request after a pause also has
to start the code, and only the real Cloudflare can tell how long that takes.

After a merge, Cloudflare puts the new version live, waits up to three minutes until that version answers, and goes
back to the one before if it does not.
[How to put Atrium online](../how-to/how-to-put-atrium-online.md) says how it is set up.

A hole without a repair does not block. There is no goal for "percent covered": it is easy to reach with tests that
check nothing.

## What is still to come

Each one is agreed, and arrives with the first code it can check:

| Check | Arrives with |
|---|---|
| API v1 compared with the last release | The first release |
| Processor time of the timer, and rows for each page | The first database |
| Sizes compared with `main` | The first release |
| Scan of the container image and of our own code | The container image |
| Database steps that can be undone | The first database |
