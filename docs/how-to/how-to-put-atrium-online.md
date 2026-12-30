# How to put Atrium online

GitHub Actions puts Atrium on Cloudflare, with [the action that Cloudflare makes](https://github.com/cloudflare/wrangler-action):
what is on `main` is live. You connect it once, in about ten minutes. After that, a merge is a deployment.

Until you [let Atrium write alone](how-to-let-atrium-write-alone.md), nobody can sign in. Everybody who opens this Atrium sees the made-up projects of the pretend tools, and shares
them: what one visitor starts, another may see, until Cloudflare restarts the Worker or 200 changes are made. Only a
request that brings its own GitHub key reaches GitHub, with the rights of that key. Atrium does not keep the key.

## Connect Cloudflare

You need a Cloudflare account with a `workers.dev` address: the
[Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) page shows it, or offers to choose one.
The free plan is enough.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a Worker from the
   **Hello World** example, and name it `atrium`, as in [`api/wrangler.jsonc`](../../api/wrangler.jsonc). Do not connect
   it to GitHub: two ways to deploy would replace each other's versions.
2. Create a [custom token](https://dash.cloudflare.com/profile/api-tokens) with the role **Editor** on the Worker
   `atrium` alone, for no zone. If the first deployment says that the token may not do something, use the permission
   **Account, Workers Scripts, Edit** for this account only. It can change every Worker of the account.
3. In the settings of this repository on GitHub, under **Environments**, create `production`. Under **Deployment branches
   and tags**, choose **Selected branches and tags**, and add `main` alone. Do this before you add the token: without the
   rule, the code of any branch can use it.
4. Under **Rules**, make sure that a ruleset for `main` requires a pull request and the checks of the CI: whatever gets
   into `main` can use the token.
5. Add the token to the environment `production` as the secret `CLOUDFLARE_API_TOKEN`. Never add it to the repository
   itself, where every branch can read it.
6. Under **Secrets and variables**, then **Actions**, add two variables to the repository: `CLOUDFLARE_ACCOUNT_ID`, with
   the ID of your account, and `CLOUDFLARE_DEPLOY`, with the value `true`.
7. Merge a change, or run the last run of [**deploy**](https://github.com/gsuquet/atrium/actions/workflows/deploy.yml) again.

The deployment waits until the new version answers. If it does not within three minutes, Atrium goes back to the version
before, and the run is red. One deployment runs at a time. When Cloudflare itself stops a deployment halfway, the run is
red too, but nothing goes back: look at **Deployments** of the Worker, and go back there if you need to.

To stop the deployments, delete `CLOUDFLARE_DEPLOY`.

If Cloudflare was connected to this repository before, disconnect it in the settings of the Worker, under **Build**, and
delete the token of those builds.

## See a branch before it is merged

Each pull request can have an Atrium of its own, with the pretend tools and no key. The previews belong to a second
Worker, `atrium-previews`, and their token can change that Worker only. So a branch cannot replace the live Atrium or
read its secrets.

One risk stays: Cloudflare lets a Worker use everything that its account stores, and call its other Workers. So the code
of a branch could read and change the passkeys of the live Atrium. Let only people you trust push to this repository. A
pull request from a fork or from a bot, such as an update of a package, gets no preview.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), create a Worker from the
   **Hello World** example, and name it `atrium-previews`. Give it no variable and no secret, and do not connect it to
   GitHub.
2. Create a second [custom token](https://dash.cloudflare.com/profile/api-tokens), with the role **Editor** on the Worker
   `atrium-previews` alone. Never use the token of the live Atrium here. If Cloudflare refuses the preview with this token, do
   not widen it: a token for all Workers could replace the live Atrium.
3. In the settings of this repository on GitHub, under **Environments**, create `preview`, and add the token to it as the
   secret `CLOUDFLARE_API_TOKEN`. To allow each preview by hand, add yourself there under **Required reviewers**.
4. Under **Secrets and variables**, then **Actions**, add the variable `CLOUDFLARE_PREVIEWS` to the repository, with the
   value `true`. The previews also use `CLOUDFLARE_ACCOUNT_ID`, from the steps above.

The next push to a pull request makes its preview, and the pull request links to it. Everybody who has the address can
open it, also after the merge: Cloudflare keeps 100 previews, and deletes the oldest by itself.

To stop the previews, delete `CLOUDFLARE_PREVIEWS`, the secret, the token and the Worker `atrium-previews`. While the Worker is
there, the old previews still run.

## Time a real commit

This starts a project in a repository of yours, and tells how long each part took.

1. Create a private repository for it, such as `atrium-test`. In its settings, switch on **Automatically delete head
   branches**, or the branch of each change stays after its merge. Do not use `gitops-tenants`: the project that you
   start stays in Git.
2. Add two files to its `main` branch: `platform.yaml`, and a file named after your GitHub login, which says that you
   run the platform. Anybody else who may write to the repository comes in without a file.

    ```sh
    gh repo clone <your login>/atrium-test ../atrium-test
    cd ../atrium-test
    mkdir people
    login="$(gh api user --jq .login)"
    cat > "people/$login.yaml" <<YAML
    apiVersion: platform.gsuquet.com/v1alpha1
    kind: Person
    metadata:
      name: "$login"
    spec:
      runsPlatform: true
    YAML
    cat > platform.yaml <<'YAML'
    apiVersion: platform.gsuquet.com/v1alpha1
    kind: Platform
    metadata:
      name: platform
    spec:
      domains: [example.com]
      reserved: [example.com, atrium.example.com]
      first: cheapest
      limits:
        projects: 20
        cost: 25
      retiredDays: 30
      places:
        cloudflare:
          name: Cloudflare
          previews: true
          backups: true
          offers:
            web-app: 0
    YAML
    git add . && git commit -m "feat: describe the platform" && git push
    cd -
    ```

3. If your repository is not the one that `GITHUB_REPOSITORY` names in
   [`api/wrangler.jsonc`](../../api/wrangler.jsonc), change it there and merge the change.

4. Create a [fine-grained key](https://github.com/settings/personal-access-tokens/new) for this repository only, for one
   day, with **Contents** and **Pull requests** set to **Read and write**. If `main` has checks that must pass, add
   **Commit statuses**, **Read-only**: without it, Atrium cannot tell that a check failed.
5. Start a project with it. If Atrium answers 401, the key is wrong, or not for this repository.

    ```sh
    export ATRIUM_URL=https://atrium.<your subdomain>.workers.dev
    read -rs GITHUB_TOKEN && export GITHUB_TOKEN
    mise run measure:commit garden
    ```

The first run after a few quiet minutes also starts the Worker, so do one run then, and one right after it: the last
line, the question before the commit, holds that start. The page of the Worker in the dashboard, under **Metrics**,
tells the processor time: the free plan allows 10 ms for a request.

Use another name for each run. The repository then has one more merged pull request, and one more commit on `main` in
your name.

## Let Atrium change a repository with checks

When `main` has checks that must pass, GitHub merges the change once they have. Atrium only proposes a change there if
two settings make sure that changes go in one by one:

* **Allow auto-merge**, in the settings of the repository;
* **Require branches to be up to date before merging**, in the rule that names the checks.

Without them, `mise run measure:commit` fails. The status of Atrium says that GitHub does not work, to a request that
brings its key.

Five more things to know:

* Write the rule as a ruleset. Atrium does not see the older branch protection rules.
* Do not ask for a review or a merge queue in it: nobody would answer, and the change would wait.
* When a change stopped, because another one came first or because a check failed, close its pull request. If somebody
  updates its branch or runs the check again instead, GitHub still merges it.
* A fine-grained key cannot see the checks of GitHub Actions in a private repository. Atrium then says that the change
  is stuck, an hour after it began, and not which check failed.
* Atrium trusts everybody who can write to the repository: they can write a commit that looks like one of Atrium. It
  looks for its changes in the last 300 pull requests.
