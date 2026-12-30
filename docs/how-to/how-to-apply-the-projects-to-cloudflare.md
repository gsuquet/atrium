# How to apply the projects to Cloudflare

A program reads the files of the projects in Git and makes them real on Cloudflare: Workers, addresses, sign-ins and
databases. It starts by only showing what it would do.
[Decision 12](../decisions/0012-a-program-applies-the-files-to-cloudflare.md) says why it works this way.

## See what Git asks for

This needs no account and no key. Give the folder that holds `platform.yaml` and `projects/`. The program looks after
the place called `cloudflare` in `platform.yaml`.

```sh
mise run install
node apply/src/main.ts ../gitops-tenants
```

## See what would change

1. In **Zero Trust**, under **Access controls**, then **Policies**, create three reusable policies with exactly these
   names.

    | Name | Action | Who |
    |---|---|---|
    | `Atrium: internet` | Bypass | Everyone |
    | `Atrium: sign-in` | Allow | Whoever may sign in |
    | `Atrium: platform` | Allow | The people of the platform |

2. Create a token that can only read, for this account and its domains: Workers Scripts, Workers Routes, D1, Workers R2
   Storage, Queues, Workers KV Storage, Access: Apps and Policies, Zone, DNS, and Tag Read.
3. Run the program with it. It changes nothing.

    ```sh
    export CLOUDFLARE_ACCOUNT_ID=<the ID of the account>
    read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
    node apply/src/main.ts ../gitops-tenants
    ```

    | It says | It means |
    |---|---|
    | Change | It would do this |
    | Waits | Something has to happen first, such as the first deployment of the code |
    | Stopped | It cannot go on with this project until you act. It still closes what Git closes |
    | Left alone | It sees this, and does not touch it |

The program ends with an error when something is stopped or fails, and not while something only waits. In Atrium, a
change of an address that waits is still on its way.

## Hand over a Worker that exists

The program does not touch a Worker, a database or a bucket that it did not make. To hand one over, give it the tag
`atrium-project` with the name of its project as the value, under **Manage Account**, then **Resource Tagging**. The
tags that a Worker has in its own settings are something else. When `project.yaml` has `started`, also give it the tag
`atrium-started` with that moment, written as the program shows it. Without it, the program takes it for the one of an
older project with the same name. So do not add or change `started` by hand while the project has something on
Cloudflare: the program then touches nothing of it, and closes nothing either, until the tags match.

From then on a sign-in stands in front of the whole Worker, except the addresses that Git opens. The program stops
first if another address or route leads to that Worker and Git does not open it. WebSockets do not work on the addresses
that only the sign-in of the Worker covers.

## Let it change Cloudflare

Not yet. `--change` makes the changes, and needs a token that can also edit all of the above except Workers Routes,
Zone and DNS, with Tag Write. That token can replace every Worker of the account, so these come first:

* the required checks of `gitops-tenants`, so that nobody goes around the rules of Atrium;
* a workflow there that runs on `main` only, one run at a time, with the token in an environment that only `main` can
  use. Its job is called `cloudflare`: Atrium follows that name to say whether a change is live. Also run
  it on a schedule, such as every hour, so that an address opens after the first deployment of its component.

## When something goes wrong

* **It says that something exists already.** A run may have stopped between making it and marking it. If it is yours,
  hand it over as above.
* **It cannot make a bucket whose name is taken.** It does not see buckets that are bound to a jurisdiction, such as the
  European Union.
* **It failed in the middle.** What is done stays done. Run it again: it goes on where it stopped.
* **A new address does not open.** Connect the repository to the Worker, deploy it once, then run the program again.
* **It says that something belongs to an earlier project.** A deleted project had the same name, and what it had is still
  there. Choose another name, or delete the old one by hand when nobody needs its data.
* **It says that a database speaks something else.** On Cloudflare, `speaks` can be `SQLite` for a database, `S3` for file
  storage, `Cloudflare Queues` for a queue and `Workers KV` for a cache. Correct the offer in `platform.yaml`.
* **The code does not find its database.** Name it in the `wrangler.jsonc` of the component, by its name in Git.
