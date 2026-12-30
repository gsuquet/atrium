# About the checks

One red check blocks the merge, for a person and for an agent. The checks need no key, because the tests use pretend
tools, and an example GitHub that answers with GitHub's own published schema. The limits are kept in
[`limits.json`](../../limits.json), so raising one is a change that everybody sees.

## What runs today

| Question | Check | Command |
|---|---|---|
| Does it do the right thing? | Tests of the core, the adapters, the program that changes Cloudflare, the API and the CLI. The API runs on the Worker's own engine and on Node.js | `mise run test` |
| | Main journeys in a browser, on the Worker and the container, with the keyboard | `mise run check:journeys` |
| | The passkey of a real Chrome, from its first use to a risky change | `mise run check:journeys` |
| | Every path from the CLI, against the API with the pretend tools | `mise run test` |
| | Allowed imports, types and style | `mise run lint:code` |
| Is the website good? | Lighthouse as a phone, on three pages, the middle of 5 runs | `mise run check:lighthouse` |
| | Every page with axe, light and dark, on a phone and a laptop | `mise run check:journeys` |
| Is it light? | Compressed size of a first visit to the heaviest page, of every page together, the Worker and the CLI | `mise run check:sizes` |
| | Processor time and calls to GitHub of every route, with 10 projects of 4 components and at least 300 pull requests, the middle of 31 runs. The pages also after 100 versions went live | `mise run check:routes` |
| | Rows of the index that a page reads and a refresh writes, on a real D1 with 1,000 changes | `mise run test` |
| | Processor time and calls to GitHub of the timer, also when it fills an empty index or closes what stopped, and of a page with the refresh behind it | `mise run check:routes` |
| | Processor time and calls to Cloudflare to follow 100 changes on 40 Workers, of which one refresh asks about five | `mise run check:routes` |
| Is it safe? | Known holes with a repair, in npm packages and in Go, and the licences of what we ship. Every night too | `mise run check:packages` |
| | No secret in any commit, every version pinned | `pre-commit run --all-files` |

A first visit downloads the start of the website, which holds the home page, a project and the page of a path, so that a
phone shows them within 2 seconds. Then come the page that was asked, if it is another one, and the letters from A to Z.
The letters with an accent have files of their own, and a browser asks for them only when a page shows one. The check
also counts the font of the commands, which few pages show. A new page is counted when it is the heaviest.

With Atrium's own key, a page may not wait for GitHub at all once the index is filled. A press may ask nine times.
Most ask five: the two keys of the App, to read and to write, the last pull requests, the proposal and its merge. Put
it live asks six, and Go back a version nine, because GitHub also makes the commit with the older files. A press asks
once more when a change still waits, and once more when Git changed. A change that GitHub does not take at once asks
more, and is not in this check. The timer asks seven times for up to 20 repositories of components, and nine when it
fills the index. A round that also closes five pull requests that stopped, the most at once, asks 14 times, and one
more for each other repository that they are in. It also asks Cloudflare 17 times at most, except when it fills the
index. The free plan of Cloudflare stops a request after 50 calls.

The routes are timed after a first run, as in a Worker that is already awake. The first request after a pause also has
to start the code, and only the real Cloudflare can tell how long that takes.

The machines that GitHub gives are not equally fast. So the check also times a reference before each run: a fixed piece
of work that uses no code of Atrium. A machine that needs twice as long for the reference counts for half. In
`limits.json`, `referenceProcessorMilliseconds` is what the reference takes on a machine of GitHub of middling speed.
Measure it again when Node.js changes, because the reference then changes speed too.

After a merge, the new version goes live. If it does not answer within three minutes, Atrium goes back to the one
before.
[How to put Atrium online](../how-to/how-to-put-atrium-online.md) says how it is set up.

A hole without a repair does not block. There is no goal for "percent covered": it is easy to reach with tests that
check nothing.

## What is still to come

Each one is agreed, and arrives with the first code it can check:

| Check | Arrives with |
|---|---|
| API v1 compared with the last release | The first release |
| Sizes compared with `main` | The first release |
| Scan of the container image and of our own code | The container image |
| Database steps that can be undone | The first data that Git does not hold and that changes its shape. The index is filled again instead ([decision 10](../decisions/0010-pages-read-an-index.md)) |
