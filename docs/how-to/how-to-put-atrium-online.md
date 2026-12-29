# How to put Atrium online

Cloudflare builds Atrium from Git: each branch gets a preview, and `main` is live. You connect it once, in about ten
minutes. After that, a merge is a deployment.

Until people can sign in, everybody who opens this Atrium sees the made-up projects of the pretend tools. Only a request
that brings its own GitHub key reaches GitHub, with the rights of that key. Atrium does not keep the key.

## Connect Cloudflare

You need a Cloudflare account. The free plan is enough.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open **Workers & Pages**,
   select **Create application**, then **GitHub**, and choose this repository.
2. Name the Worker `atrium`, as in [`api/wrangler.jsonc`](../../api/wrangler.jsonc). With another name the build fails.
3. Fill in the build. The root directory stays `/`.

    | Setting | Value |
    |---|---|
    | Build command | `npx vite build website` |
    | Deploy command | `.mise/tasks/deploy` |
    | Preview command | `npx wrangler preview --config api/wrangler.jsonc` |

4. Select **Save and Deploy**.

The deploy command opens the new version once. If it does not answer, Atrium goes back to the version before and the
build is red. Cloudflare writes the address of each preview on its pull request.

A preview takes nothing from the settings of the live Atrium, so it knows no GitHub repository and shows the made-up
projects only.

## Time a real commit

This starts a project in a repository of yours, and tells how long each part took.

1. Create a repository for it, such as `atrium-test`, with **Automatically delete head branches** switched on in its
   settings. Do not use `gitops-tenants`: the project that you start stays in Git.
2. Add two files to its `main` branch: `platform.yaml`, and a file about you, named after your GitHub login.

    ```sh
    gh repo clone <your login>/atrium-test && cd atrium-test
    mkdir people
    echo "runs-platform: true" > "people/$(gh api user --jq .login).yaml"
    cat > platform.yaml <<'YAML'
    domains: [example.com]
    first: cheapest
    limits:
      projects: 20
      cost: 25
    retired-days: 30
    places:
      cloudflare:
        name: Cloudflare
        previews: true
        backups: true
        offers:
          web-app: 0
    YAML
    git add . && git commit -m "feat: describe the platform" && git push
    ```

3. Tell Atrium which repository it is, in [`api/wrangler.jsonc`](../../api/wrangler.jsonc), and merge the change.

    ```json
    "vars": {
      "GITHUB_REPOSITORY": "<your login>/atrium-test"
    }
    ```

4. Create a [fine-grained key](https://github.com/settings/personal-access-tokens/new) for this repository only, for one
   day, with **Contents** and **Pull requests** set to **Read and write**.
5. Start a project with it.

    ```sh
    export ATRIUM_URL=https://atrium.<your subdomain>.workers.dev
    read -rs GITHUB_TOKEN && export GITHUB_TOKEN
    mise run measure:commit garden
    ```

Use another name for each run. The repository then has one more merged pull request, and one more commit on `main` in
your name.

## Let Atrium change a repository with checks

When `main` has checks that must pass, GitHub merges the change once they have. Atrium only proposes a change there if
two settings make sure that changes go in one by one:

* **Allow auto-merge**, in the settings of the repository;
* **Require branches to be up to date before merging**, in the rule that names the checks.

Without them, `mise run measure:commit` fails, and the status of Atrium says that GitHub does not work.
