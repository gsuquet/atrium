# How to put Atrium online

Cloudflare builds Atrium from Git: what is on `main` is live. You connect it once, in about ten minutes. After that, a
merge is a deployment.

Until you [let Atrium write alone](how-to-let-atrium-write-alone.md), nobody can sign in. Everybody who opens this Atrium sees the made-up projects of the pretend tools, and shares
them: what one visitor starts, another may see, until Cloudflare restarts the Worker or 200 changes are made. Only a
request that brings its own GitHub key reaches GitHub, with the rights of that key. Atrium does not keep the key.

## Connect Cloudflare

You need a Cloudflare account with a `workers.dev` address: the
[Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) page shows it, or offers to choose one.
The free plan is enough.

1. Create a [custom token](https://dash.cloudflare.com/profile/api-tokens) for the builds, for this account only and for
   no zone. The one that Cloudflare makes by itself can also change the addresses of all your domains.

    | Permission | Access |
    |---|---|
    | Account, Workers Scripts | Edit |
    | Account, Account Settings | Read |
    | User, User Details | Read |
    | User, Memberships | Read |

2. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open **Workers & Pages**,
   select **Create application**, then **GitHub**, and choose this repository.
3. Name the Worker `atrium`, as in [`api/wrangler.jsonc`](../../api/wrangler.jsonc). With another name,
   Cloudflare opens a pull request that changes the name in that file.
4. Fill in the build. The root directory stays `/`.

    | Setting | Value |
    |---|---|
    | Build command | `npx vite build website` |
    | Deploy command | `.mise/tasks/deploy` |
    | API token | The one of step 1 |
    | Builds for other branches | Off |

    A build runs the code of its branch, with the token of the live Atrium. So only `main` may build.

5. Select **Save and Deploy**. Then open **Settings** > **Build** of the Worker, and check that **Enable Preview
   Builds** is off and that the token is yours. Look in the log of the first build that it uses the Node.js version of
   [`.node-version`](../../.node-version).

The deploy command waits until the new version answers. If it does not within three minutes, Atrium goes back to the
version before and the build is red. The very first version has none before it, so it stays. Let one build run at a
time, as the free plan does: two at once could take each other back.

To see a branch before it is merged, run it on your computer. Previews at Cloudflare are safe only from another account,
where no live Atrium runs.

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
    apiVersion: atrium.gsuquet.com/v1alpha1
    kind: Person
    metadata:
      name: "$login"
    spec:
      runsPlatform: true
    YAML
    cat > platform.yaml <<'YAML'
    apiVersion: atrium.gsuquet.com/v1alpha1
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
