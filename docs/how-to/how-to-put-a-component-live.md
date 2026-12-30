# How to let Atrium put a component live

Atrium can move a version of a component live on GitHub, and go back to an older one.
[Decision 11](../decisions/0011-versions-live-in-their-repository.md) says why it works this way.

You need:

* An Atrium that [writes alone](how-to-let-atrium-write-alone.md). A request that brings its own GitHub key sees no
  versions.
* A component in a place that has `previews: true` in `platform.yaml`, and whose `repository` is on GitHub, such as
  `github.com/<your login>/site`.
* A plan that has rulesets for that repository: on the free plan of GitHub, it has to be public.

## Name the project in the repository

On the main branch of the repository, add `.github/atrium.yaml`:

```yaml
apiVersion: atrium.gsuquet.com/v1alpha1
kind: Repository
metadata:
  name: site
spec:
  projects: [garden]
```

The name is that of the repository, and `projects` names each project that may move its versions. Without this file,
Atrium shows no version of the component and moves none. When you retire the project, take it out of the file: somebody
else could take its name later.

## Hold the App with rules

Do both steps before you give Atrium access.

1. In the settings of the repository, switch on **Allow squash merging**, **Allow auto-merge** and **Automatically delete
   head branches**.
2. Under **Rules**, add a ruleset for the default branch: require a pull request, and require at least one status check
   with **Require branches to be up to date before merging**. Give nobody a bypass. Ask for no approval: nobody would
   give it when Atrium goes back a version.

What is on the main branch has to go live by itself, for example with
[the action of Cloudflare](https://github.com/cloudflare/wrangler-action), as in [`deploy.yml`](../../.github/workflows/deploy.yml).
Atrium only moves the branch. To see there whether the version is live, give the Worker the name of the component, and
deploy it with its commit: `deploy --tag ${{ github.sha }}`. A Worker that Workers Builds builds needs no tag.

## Give Atrium access

1. In the settings of the App, under **Repository permissions**, set **Deployments** to **Read-only**. Then accept the new
   permission in [the installation](https://github.com/settings/installations). Atrium reads there where a preview opens and
   whether it works.
2. In the same installation, add the repository under **Only select repositories**.
3. In the repository, add a second ruleset for the branches `atrium/**` that restricts creations, updates and deletions,
   and let only the App bypass it. Then what goes back is what the person confirmed.

## Try it

1. Open a pull request in the repository, from a branch of the repository itself, and wait for its checks.
2. Open the component in Atrium, then **Versions**. Within 5 minutes, the branch is there under **Previews**.
3. Select **Put it live**, and press. Atrium merges the pull request, and the main branch says that you pressed.
   The page says that the version is live once Cloudflare says so, which needs
   [a key that reads there](how-to-let-atrium-write-alone.md#show-whether-a-change-is-live). Until then, or when the
   component runs elsewhere, it says **No word yet**: look at the component itself.
4. Select **Go back** on the version before. Atrium opens a pull request that brings its files back, and GitHub merges
   it once the checks pass.

## When something goes wrong

* **Atrium says that it has no access to the repository.** There are three causes. The App is not installed there, and the
  log of the Worker says `Could not resolve to a Repository`. The new permission is not accepted yet, and the log says
  `gave the App no key: 422`: then no component shows its versions. Or the repository has another name now, and the
  component still names the old one. A repository outside GitHub, and that of the projects itself, never work.
* **Atrium says that the repository does not hold every change to a check.** The first ruleset is missing or does not
  name a check, **Require branches to be up to date before merging** is not set, or **Allow auto-merge** is off.
* **Atrium says that the repository does not name the project.** Look at `.github/atrium.yaml` on the main branch: the kind, the
  name of the repository and the project have to be exact.
* **A preview has no address.** No deployment on GitHub says where the last commit of its branch opens. A tool that
  only writes a comment or a check, as the builds of Cloudflare do, does not make one: let a workflow make it, with its
  `environment_url`. You can still put the version live, and Atrium warns that there is nothing to look at first.
* **It does not fit with what is live now.** Something else went live after the branch began. Select **Update branch** in
  its pull request, and wait for the checks.
* **Its repository asks for more than checks.** A rule asks for an approval or for something else that Atrium cannot give.
  Do it in the pull request, or take the rule away.
* **Git refused the change.** There are two causes. The pull request changes a workflow, and Atrium has no permission for
  these: merge it on GitHub. Or the App is not installed on this public repository, which it can read all the same, and the
  log says `gave the App no key: 422`.
* **A way back does not end.** Its pull request waits for a check or for an approval. Look at it in the repository.
* **A preview is missing.** A draft, a pull request from a fork and one into another branch are not previews. Atrium looks at
  the 30 open pull requests that changed last.
