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
| sign-in | Who comes in, their groups, and whether they confirm | GitHub | Cloudflare Access, with passkeys |
| secrets | Pass a value on, once | Workers secrets | external-secrets |
| signals | Health and use | Cloudflare | VictoriaMetrics |
| cost | What it costs | Cloudflare | OpenCost |

The second tool shows that the port holds. Each port also has a pretend adapter, in memory, which runs the whole of
Atrium in the tests and on a laptop, without an account.

What this asks of the code:

* **The core imports nothing.** No tool, no network, no clock, no random number. `mise run lint:code` blocks it.
* **A new tool is a new folder** in `adapters/src/`. It passes [the contract tests](../../adapters/src/contract.ts)
  of what it does, or it does not come in. The core does not change.
* **The words of a tool stay in its adapter.** The core says "a change", only the GitHub adapter says "pull request".

Every port asks its adapter the name of its tool, and whether it works. Three ports ask more today, because the first
paths need them: `sign-in` gives the groups of a person, or says that it does not know them, and
tells whether the person confirmed a risky change. `code` reads the documents
and the versions of a repository, saves a change, and lists the changes it saved. `delivery` tells how far each merged
change is. Each other port grows with the first path that needs it.

What these ports promise, beyond what the contract tests can check:

* The API tells the core who is signed in. The core alone decides what they may do, before `code` saves anything.
* `sign-in` only knows who may come in now. Who left is unknown at once, or within minutes when the tool keeps a copy.
* A copy is good enough for a page, never for a press. Versions are checked on the copy first, so `save` checks them again
  in the tool itself: the project, what is live, and whether the preview is ready.
  A `code` adapter that shows a copy gives the tool itself for a press, and says when a person pressed too often.
* An adapter answers or gives up in time. The core has no clock, so it would wait forever.
* The changes are found in the tool, not in memory, so that a restart loses nothing.
* When Git refuses a change, the adapter says so. Git refuses Atrium then, not the person: it cannot tell people apart.
* A file that is not good YAML is given as the text it is. Only its own project stops.
* The revision of a merged change is the commit that delivery brings to life. A version keeps its id when it goes live.
* The older versions come newest first, as many as the tool gives without delay.

GitHub is the first real `code` adapter. It reads the files, saves a change and follows it.
[Decision 6](../decisions/0006-one-pull-request-for-each-change.md) says how, and
[decision 11](../decisions/0011-versions-live-in-their-repository.md) says how it moves versions. The first `sign-in` adapter is GitHub without teams:
whoever may write to the repository of the projects comes in, and has no group. The second is Cloudflare Access: Atrium
checks the pass that it gives to each request, and knows the name of each e-mail address. The names are a setting,
because the files in Git are public and an address is not. The groups come from the `groups` claim, when the sign-in
service behind Access gives one.

The first `delivery` adapter only reads. For a change of the files, it follows the job called `cloudflare` in the
repository of the projects, and for a new component also its first deployment. For a version, it follows the build of
its commit on `main` in Workers Builds, or else the version of the Worker that has the commit as its tag, which
`wrangler deploy --tag` writes. The Worker has the name of the component. When nothing says anything about one of the
components of a change, and none failed, Atrium says that it has no report, never that it works.

What the files ask for is made without Atrium, by the Terraform of
[`gitops-tenants`](https://github.com/gsuquet/gitops-tenants): Workers, storage, addresses and sign-ins. That
repository holds the key that changes Cloudflare, and its job makes changes only while the variable
`CLOUDFLARE_CHANGES` is `true`.
[Decision 15](../decisions/0015-the-platform-works-without-atrium.md) says why.

The core does not know Cloudflare or Google Cloud either. The places where something can run are written in
`platform.yaml`, and what each one offers and costs in the files of the types, in Git.

## Who keeps the data

A project asks for a database, file storage, a queue, a cache, an event stream, analytics or Git storage, and never for
a provider.
[Decision 9](../decisions/0009-the-platform-chooses-the-provider.md) says why. Atrium takes the place in this order:

1. At home, when the project stays at home.
2. The place that the type names as its `keeper`. A project then gets only its sizes and its language.
3. Otherwise the place where the components that use it run, or that of the project when they run in several, then the
   cheapest one. Home comes last, unless `first` is `home`.

Without a named place, it passes over those that do not speak the language that the code needs, or cannot hold the size.
When there are several languages, Atrium asks, and never guesses.

## What a type says

The core knows no type by name. Each one is a file of the platform, `types/components/<type>.yaml` or
`types/resources/<type>.yaml`, with everything that Atrium has to know about it. A new type is a new file.
[Decision 17](../decisions/0017-each-type-is-a-file.md) says why.

```yaml
apiVersion: platform.gsuquet.com/v1alpha1
kind: ResourceType
metadata:
  name: database
spec:
  name: Database
  hint: For data your components read and change.
  order: 1
  suffix: db
  settings:
    gigabytes:
      sizes: [1, 5, 20]
      usual: 1
  places:
    cloudflare:
      cost: 0
      largest: 0.5
      speaks: SQLite
      makes: d1
```

| Field | What it says |
|---|---|
| `name`, `hint`, `order` | What people read when they choose a type, and in which order |
| `answers` | For a component: whether something can call it, so that an endpoint can lead to it |
| `suffix` | For a resource: the end of the name of a new one, such as `shop-db` |
| `loss` | For a resource: what can be lost. Without it, the type keeps data: it counts in the limit and is kept for a while after it is retired |
| `keeper` | For a resource: the place that keeps each new one. Without it, Atrium chooses |
| `settings.gigabytes` | For a resource: the `sizes` to choose from, and the `usual` one of storage that is made together with a component. Without `usual`, Atrium does not make it that way. Without `gigabytes`, it asks for no size |
| `places.<place>.cost` | The price of one there, each month. A place that is not in the list does not offer the type |
| `places.<place>.largest` | The most gigabytes that one can hold there |
| `places.<place>.speaks` | What the code needs to talk to it, such as `PostgreSQL`. A project sees this word. When one place has it, every place of the type needs it |
| `places.<place>.backups` | Whether it is backed up there, when it differs from the place |
| `places.<place>.makes` | What makes it there, for the tool that does. Atrium does not read it |

`keeper` counts for new storage only. What exists stays where its file says, in `runs`, because its data is there. To
stop new storage at a place, name another one and leave the offer: storage whose offer is gone counts as free.

What only one provider needs is in the file of a resource, under `provider` and the name of that provider. Atrium keeps
it as it is and never reads it. For example, a database that runs elsewhere says there how Cloudflare reaches it. Atrium
cannot write that. So when a place offers databases that are only made by hand, name another place as the `keeper` of
the type, and Atrium never chooses it.
[Decision 16](../decisions/0016-a-type-for-each-need-not-for-each-product.md) says why.

## The life of a path

A path is one thing you want to get done, such as Start a project. The website, the CLI and an agent all go through
the same four functions of the core:

```mermaid
flowchart LR
    prepare["prepare: questions, what changes, what is fine"]
    press["press: one change in Git"]
    follow["follow: saved, running, done or stopped"]
    undo["The undo: a path of its own"]
    prepare -->|you press| press
    press --> follow
    follow -->|go back| undo
    undo --> prepare
```

* **Nothing changes before the press.** `prepare` can be asked at every key, also by an agent. It is `asking`,
  `blocked` or `ready`. Only a person presses, and only when it is ready. To retire something, or to open it to the
  internet, they also type its name and use a passkey.
* **You press what you saw.** `press` gets back what `prepare` showed. If the change would be another one by now, it
  saves nothing and shows the new one.
* **The run is kept in Git.** What was asked, by whom, the steps, what still runs if it fails and how to undo it are
  saved with the change. Every device can follow it, and Atrium finds it again after a restart.
* **A path without an undo says so** before the press.
* **Two changes never mix.** A change of the files goes in only on the revision that it was checked on, and a change of
  what is live only while the same version is still live. If another one was first, it stops, and who pressed can try
  again.
* **A change that is in Git stays there.** If it does not work once it is merged, Atrium says so and offers the undo,
  not another try. Delivery tells whether what ran before still runs.
* **Git says what is wanted, delivery says what runs.** While a change moves, or when it did not work, the core gives
  the version that still runs, and marks what the change touches as not settled. The website shows only that.

The CLI shows these states in words, and holds no rule: it learns every question from `prepare`, so a new path needs no
new CLI. It counts as a person only when it reads from a terminal and writes to one. Otherwise it stops after `prepare`,
and gives the command and the page where a person can press. A terminal cannot use a passkey, so when a
change needs one, the CLI gives the page instead of saving it.

To sign in, the CLI asks Atrium where its sign-in service is, and you confirm there in your browser. The CLI knows no
tool: it speaks OAuth, as any program does. It keeps only a session, in the keychain of the computer: what opens
Atrium goes only to that Atrium, and what renews it only to the sign-in service. [Decision
13](../decisions/0013-the-terminal-gets-a-session-of-its-own.md) says why.

Eight paths exist: Start a project, Add a component, Add a resource, Open an endpoint, Put it live, Go back a version,
Change who can reach it and Retire something. Bring it back is the undo of the last one, and is listed only when
something can come back. Put it live and Go back a version work where each branch has a preview.

`runs` lists the last runs you may see. `notices` tells what became of yours, until the same thing
works, and what is retired in your projects and about to be deleted. `bell` makes one line for each cause, and `phone` decides whether your phone may make a sound.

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

The usage is not there yet, and the container has no index: it knows only the pretend tools and requests that bring
their own GitHub key. On Cloudflare, one more database holds the passkeys. Until Atrium is
[set up to write alone](../how-to/how-to-let-atrium-write-alone.md), nobody can sign in on the website: a request that brings a
GitHub key in its `Authorization` header acts with the rights of that key, on the repository named by
`GITHUB_REPOSITORY`, if the person may write there, and Atrium does not keep the key. Any other request gets the pretend
tools. The answer to a request that asked GitHub says how long
each part took, in its `Server-Timing` header. Once it is set up, a request without a pass of Cloudflare Access gets
nothing, and Atrium opens to nobody while a setting is missing.

## How a page stays quick

With its own key, Atrium answers a page from the index and asks GitHub nothing.
[Decision 10](../decisions/0010-pages-read-an-index.md) says why.

```mermaid
flowchart LR
    timer["Timer, every 5 minutes"]
    moving["A page, while a change moves"]
    press["Press"]
    reader["Refresh: writes only what changed"]
    git["Git"]
    index["Index in D1"]
    page["Page"]
    timer --> reader
    moving -->|every 10 seconds at most, for everybody together| reader
    press -->|before it checks anything| reader
    git --> reader
    reader --> index
    index --> page
```

* **Delivery is in the index too.** The same refresh asks Cloudflare about the changes of the last 7 days that do not
  work yet, about older ones that are on their way or that changed files, and the first time about all that it lists.
  It looks back over 100 commits of the files. A change of files that failed is not asked about again once another one
  replaced it, and a change that started components is over once a later one retired them all. What once worked stays
  so, and "building" is forgotten after 15 minutes without news.
* **What Atrium saves shows at once.** What somebody changes in Git by hand shows within 5 minutes.
* **A press never trusts the copy.** It refreshes the index first, checks the rights and the change on that, and the
  change goes in only if Git is still the same. Versions are checked on the copy, and again in their own repository.
* **A page still opens when GitHub is away.** After 15 minutes without a refresh, the status says that GitHub does not
  work.
* **One person cannot use up what GitHub allows.** A page asks GitHub nothing, and a person can press 10 times a
  minute and 60 times an hour. They then wait, and nobody else does. Somebody who cannot sign in causes no call at all.
* **A page reads few rows.** Cloudflare allows 5 million rows a day for everybody together. The newest changes are kept
  in one row, so a page reads a few rows, and one more for each repository.
* **The timer tidies up.** It closes a pull request of Atrium that stopped, so that it cannot go in later, after the person
  was told that it did not.

`adapters/src/indexed/` has a `code` adapter and a `delivery` adapter around another one. They pass the same contract
tests.

## Where everything is kept

Git holds the truth: `infra` for the clusters and their add-ons, `gitops-tenants` for the platform, its
types and the projects. Atrium
keeps an index of it, so that a page never waits for Git, and can build that index again. Values of secrets pass
through Atrium once, to the secret store, and are never written to a commit or a log.

| File in Git | What it holds |
|---|---|
| `platform.yaml` | The places, and whether they make previews and backups, the domains, the addresses that nobody can take (`reserved`), the limits, how long retired data is kept |
| `types/components/<type>.yaml`, `types/resources/<type>.yaml` | What a type is, which places offer it and at what price |
| `groups/<group>.yaml` | The limits of what the group owns together, and whether its people run the platform |
| `people/<person>.yaml` | An exception: limits of their own, or that they run the platform |
| `projects/<project>/project.yaml` | The owner and the members, each a person or a group, the privacy, where it runs, when it started |
| `projects/<project>/components/<component>.yaml` | The type, the repository or image, what it uses |
| `projects/<project>/resources/<resource>.yaml` | The type, the size, and who keeps it (`runs`), written by Atrium. What only one provider needs (`provider`), written by hand |
| `projects/<project>/endpoints/<address>.yaml` | Where the address leads, and who can reach it |
| `projects/<project>/releases/<component>.yaml` | For a component on a cluster: the image that runs, with its version and its digest. Atrium checks the file, and does not write it yet |

A project is a domain, in the sense of domain-driven design: what belongs together because it serves one purpose. It
is named after the purpose, and an app is a component in it. [Decision 13](../decisions/0013-a-project-is-a-domain.md) says why, and how to
tell where something belongs.

Each file has the shape of a Kubernetes resource, for example:

```yaml
apiVersion: platform.gsuquet.com/v1alpha1
kind: Endpoint
metadata:
  name: shop.example.com
spec:
  to: storefront
  openTo: internet
```

The kind is Platform, ComponentType, ResourceType, Person, Group, Project, Component, Resource, Endpoint or Release. It must fit the folder, and
`metadata.name` must be the name in the path; the platform is called `platform`. The project of a component is only in
its path. These files are not for a cluster: no cluster knows these kinds, and Argo CD must leave them alone. What runs,
and how well, is never written in them, so they have no `status`.

[Decision 5](../decisions/0005-one-file-for-each-thing.md) says why. A file that cannot be read stops the paths of its
own project only, and Atrium names the file and its fault. When it is the file of a type, that holds for each project
that has something of this type. A field with a typo, such as `limit` for `limits`, is a fault
too; any other field that Atrium does not know is kept. It also stops what would cost its owner more, because their
costs cannot be counted. When a project file does not even say who owns it, that holds for everyone with a limit.

The name of a component or a resource is used once in the whole platform, and stays taken while it is retired. An
address that was closed can lead to another component of the same project. Only that project can open an address under
one of its own, and nobody can open one that `platform.yaml` lists under `reserved`, such as the address of Atrium
itself. When a name is written twice by hand, the project that comes second in the alphabet stops.

A component uses only the resources of its own project, also those that are retired. When its file names another one,
that is a fault. So a resource never has a user that the people of its project cannot see. Before you delete the file of
a retired resource in Git, take its name out of `uses`, or its project stops. Delete the release of a component
together with its file, for the same reason.

A project started with Atrium has the moment it began in `started`. When the files of an older project were deleted in
Git, somebody else can take its name, and the changes from before `started` are not shown any more, not even to who
made them. Only a start that did not happen stays visible to who tried it. A project without `started`, because its file
was written by hand, shows every change that was ever made under its name.

A repository serves the projects of one owner. When a file written by hand uses it in the project of somebody else too,
Atrium leaves its versions to Git.

## Who may do what

People are not in Git. The sign-in tool knows them and their groups, and Git holds the rules, so somebody who arrives,
leaves or changes team needs no commit. [Decision 7](../decisions/0007-people-outside-git-rules-inside.md) says why.

* A project belongs to a person, `owner: lea`, or to a group, `owner: group:makers`. Its members are written the same
  way. Whoever is in the group has the right of the group, and the widest of their rights counts.
* A limit belongs to an owner. A person has one for the projects of their own, and a group has one for all of its
  projects together. A person without a file, and a group whose file names no limits, have the limits in
  `platform.yaml`.
* Storage that keeps data counts in the limit until its data is deleted, so also while it is retired, alone or with its
  project. A type keeps data unless its file says what can be lost (`loss`), as those of a queue,
  a cache and an event stream do. Everything else stops counting when it is
  retired.
* A group needs a file before it can own a project. Many tools let anybody make a group, and each one would bring a new
  limit.
* Who runs the platform has no limit when their own file says so. When the file of a group says so, the projects of the
  group have no limit, and its people have the usual one for projects of their own.
* A name is written as the sign-in tool writes it. When only upper and lower case differ from the name of the file with
  the limits, that is a mistake, and Atrium names the file.
* When the sign-in tool does not answer, nobody comes in, because Atrium cannot know who left.

Atrium does only what the person in front of it may do. It checks their rights, asks them to confirm, and writes and
merges with the key of its own GitHub App. The change says who pressed. Nobody needs a GitHub account for it.
[Decision 8](../decisions/0008-atrium-confirms-and-writes-alone.md) says how, and what it costs.

* **Only the core checks the rights of a person.** It does so when it shows a change and again at the press, with the
  groups and the files as they are then. With one key for everybody, GitHub cannot tell who pressed.
* **GitHub checks the change, not the person.** It merges only when the required checks of the repository pass, so they
  have to hold even if Atrium is wrong. The cluster checks its quotas again.
* **A repository says whose it is.** Whoever may change a project can name any repository that no other project uses. So
  a repository names its projects too, in a small file of its own, and Atrium moves its versions only when the two
  agree. [How to let Atrium put a component live](../how-to/how-to-put-a-component-live.md) shows that file.
* **An agent only prepares.** It cannot press, nor add a passkey.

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

1. Core: paths and rules, with a pretend GitHub. This is there.
2. First Worker: one real commit, with its time measured. The Worker is there,
   [the measure](../how-to/how-to-put-atrium-online.md) is not.
3. Reading: the first projects as they are, changing nothing.
4. The first project, with previews, then Atrium itself as the second one.
5. Clusters, then signals, cost and GitLab.
