<picture>
  <source srcset="assets/logo/atrium-dark.svg" media="(prefers-color-scheme: dark)">
  <img src="assets/logo/atrium-light.svg" alt="The Atrium logo: a court with a light inside" width="96" height="96">
</picture>

# Atrium

[![ci](https://github.com/gsuquet/atrium/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gsuquet/atrium/actions/workflows/ci.yml)
[![packages](https://github.com/gsuquet/atrium/actions/workflows/packages.yml/badge.svg?branch=main)](https://github.com/gsuquet/atrium/actions/workflows/packages.yml)

<https://github.com/gsuquet/atrium>, owned by [Gabriel Suquet](https://github.com/gsuquet).

## Project description

With Atrium you can start a project, add what it needs, put it live and go back a version, without knowing which
cluster or cloud runs it. You answer a few questions, Atrium shows what will change, and one press saves it as a
commit in Git. Your clusters and Cloudflare follow Git.

Unlike a portal that acts on your clusters, Atrium has no key to them. When Atrium is off, everything keeps running,
and you can still change Git yourself.

> [!NOTE]
> Atrium is at its second step. The website shows your projects and walks the first eight paths, from Start a project to
> Retire something, with pretend tools. The API can make a real commit on GitHub for a request that brings its own
> GitHub key, or for a person who signs in, with a GitHub App of its own. It can put a version of a component live
> there, and bring an older one back. Nothing is built or deployed for a project yet. The CLI walks the same paths in a
> terminal, and signs in to an Atrium that lets it. No terminal has signed in to a real one yet.

```mermaid
flowchart LR
    website["Website"]
    cli["CLI"]
    agents["Agents"]
    api["API"]
    core["Core: every rule"]
    adapters["Adapters: one folder for each tool"]
    git["Git"]
    platform["Clusters and Cloudflare"]
    website --> api
    cli --> api
    agents --> api
    api --> core
    adapters -->|implement the ports of| core
    adapters -->|one commit for each change| git
    platform -->|follow| git
```

## Who this project is for

This project is intended for people who want to run their projects on an internal developer platform without learning
its infrastructure, and for those who run that platform and use it themselves.

## Project dependencies

Before using Atrium, ensure you have:

* [mise](https://mise.jdx.dev/), which installs every other tool, such as Node.js and Go, at the version pinned in
  [`.mise/config.toml`](.mise/config.toml) and its lockfile;
* the [GitHub CLI](https://cli.github.com/), to clone the repository;
* Chrome, to run the checks in a browser only.

No account is needed: the pretend tools run the whole of Atrium on a laptop.

## Instructions for using Atrium

Get started with Atrium by running it on your computer.

### Install Atrium

1. Clone the repository, then install its tools, its packages and the Git hooks.

    ```sh
    gh repo clone gsuquet/atrium
    cd atrium
    mise install
    mise run install
    pre-commit install --install-hooks
    ```

    `mise tasks` lists every task with what it does.

### Configure Atrium

1. Tell the CLI which Atrium to ask. Without it, the CLI asks the one on your computer, `http://localhost:8787`.

    ```sh
    export ATRIUM_URL=https://atrium.example.com
    ```

2. Set `PORT` to have the container listen on another port than 8787, and `GITHUB_REPOSITORY`, such as
   `sam/projects`, to let requests with a GitHub key change that repository. It listens to your computer only: set
   `ATRIUM_HOST` to `0.0.0.0` to let others reach it.

3. Set `ATRIUM_PRETEND_PERSON` to see the pretend projects as somebody else: `sam` runs the platform, `lea` owns a shop,
   `ana` has nothing yet, and `mia` is in a group that owns a workshop. Without it, you are `sam`.

### Run Atrium

1. Run the website and the API, rebuilt at every save, then open <http://localhost:5173>.

    ```sh
    mise run dev
    ```

    <http://localhost:5173/components.html> shows every component of the website, with made-up projects.

2. Do the same in a terminal, while Atrium runs. The first command lists what you can do, the second one starts a
   project.

    ```sh
    mise run build
    export PATH="$PWD/cli:$PATH"
    atrium paths
    atrium paths project
    ```

    It asks only what it needs, shows what will change, and waits for your `yes`. To retire something, or to open it to
    the internet, you type its name instead. You can also give the answers at once, here for a project called `garden`.
    Separate several answers to one question with a comma.

    ```sh
    atrium paths component project=garden name=garden-site source=code.example.com/sam/garden
    ```

    In a script, it only shows what would change, and gives the command and the page where a person presses. The last
    changes, and how far one of them is:

    ```sh
    atrium changes
    atrium changes 1
    ```

    `atrium status` tells which tool is behind each part of Atrium, and whether it works.

    An Atrium that asks you to sign in also asks the terminal, once somebody [let
    it](docs/how-to/how-to-let-atrium-write-alone.md#let-a-terminal-sign-in). You confirm in your browser, on the same
    computer, and the keychain keeps the session. Check the address of Atrium first: a false one could take your
    session. On Linux, this needs `secret-tool`. On Windows, use the website.

    ```sh
    export ATRIUM_URL=https://atrium.example.com
    atrium sign-in
    atrium sign-out
    ```

3. Run what was built, as the container will: one process that serves the website and the API on
   <http://localhost:8787>.

    ```sh
    node api/src/container.ts
    ```

### Troubleshoot Atrium

| Issue | Solution |
|---|---|
| A command is not found | Run `mise install`, then [activate mise](https://mise.jdx.dev/getting-started.html) in your shell. |
| `Cannot find package` | Run `mise run install`. |
| The website says "Atrium does not answer" | The API is not running on port 8787: run `mise run dev`. |
| `atrium` says "Atrium does not answer" | The API is not running where `ATRIUM_URL` says: run `mise run dev`, and `unset ATRIUM_URL` to ask the one on your computer. |
| `atrium sign-in` says that this Atrium does not let a terminal sign in | Do what [this guide](docs/how-to/how-to-let-atrium-write-alone.md#let-a-terminal-sign-in) says. |
| `node api/src/container.ts` answers 404 on `/` | Run `mise run build` first, from the root of the repository. |
| A check in a browser finds no Chrome | Set `CHROME_PATH` to the path of your browser. |

## Contributing guidelines

```text
core/          every rule, in TypeScript that imports nothing, and the ports it needs
adapters/      one folder for each tool behind a port, and the contract tests they all pass
apply/         the program that makes what the projects ask for on Cloudflare, run by GitHub Actions and never by the API
api/           the API in Hono, with one entry for the Worker and one for the container
website/       the website in Solid, served as static files
cli/           the CLI in Go
assets/        the logo, the logos of the tools, and the licences of what others made, served by the website
checks/        the checks of a build: its sizes, its speed and its journeys, a new deployment, and the time of a commit
docs/          how-to guides, explanations, and one page for each big decision
```

1. Write the test first, then the least code that passes it.

    ```sh
    mise run test
    ```

2. Run the checks of a pull request.

    ```sh
    pre-commit run --all-files
    mise run build
    mise run check:sizes
    mise run check:routes
    mise run check:lighthouse
    mise run check:journeys
    mise run check:packages
    ```

3. Use a conventional commit as the title of the pull request, and squash merge it once the checks pass.

[About the checks](docs/explanation/about-checks.md) says what each one does and which are still to come.

## Additional documentation

* [How to put Atrium online](docs/how-to/how-to-put-atrium-online.md): let GitHub deploy, preview a branch, and time a real commit.
* [How to let Atrium write alone](docs/how-to/how-to-let-atrium-write-alone.md): the sign-in, the passkeys and the
  GitHub App.
* [How to put a component live](docs/how-to/how-to-put-a-component-live.md): the small file, the rules and the check of
  its repository.
* [How to apply the projects to Cloudflare](docs/how-to/how-to-apply-the-projects-to-cloudflare.md): what the files
  in Git make there, and how to look at it first.
* [About the architecture](docs/explanation/about-architecture.md): the core, its ports, and the words Atrium uses.
* [About the checks](docs/explanation/about-checks.md): what every change must pass.
* [Decisions](docs/decisions/): one short page for each big choice.
* [`gsuquet/infra`](https://github.com/gsuquet/infra): the clusters and the components they run.
* [`gsuquet/gitops-platform`](https://github.com/gsuquet/gitops-platform): what each cluster runs, made from infra.
* [`gsuquet/gitops-tenants`](https://github.com/gsuquet/gitops-tenants): the projects, which Atrium will read and
  change.

## How to get help

* [Open an issue](https://github.com/gsuquet/atrium/issues) for a question, a fault or an idea.

## Terms of use

Atrium is licensed under the [MIT License](LICENSE). Its icons, type and tool logos have
[licences of their own](assets/notices.txt).
