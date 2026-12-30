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

The program ends with an error when something is stopped. With `--change` it also does so while something waits, so
that nobody takes a project for finished before its address opens.

## Hand over a Worker that exists

The program does not touch a Worker, a database or a bucket that it did not make. To hand one over, give it the tag
`atrium-project` with the name of its project as the value, under **Manage Account**, then **Resource Tagging**. The
tags that a Worker has in its own settings are something else.

From then on a sign-in stands in front of the whole Worker, except the addresses that Git opens. The program stops
first if another address or route leads to that Worker and Git does not open it. WebSockets do not work on the addresses
that only the sign-in of the Worker covers.

## Let it change Cloudflare

Not yet. `--change` makes the changes, and needs a token that can also edit all of the above except Workers Routes,
Zone and DNS, with Tag Write. That token can replace every Worker of the account, so these come first:

* the required checks of `gitops-tenants`, so that nobody goes around the rules of Atrium;
* a workflow there that runs on `main` only, one run at a time, with the token in an environment that only `main` can
  use. Its job is called `cloudflare`: Atrium follows that name to say whether a change is live.

## When something goes wrong

* **It says that something exists already.** A run may have stopped between making it and marking it. If it is yours,
  hand it over as above.
* **It cannot make a bucket whose name is taken.** It does not see buckets that are bound to a jurisdiction, such as the
  European Union.
* **It failed in the middle.** What is done stays done. Run it again: it goes on where it stopped.
* **A new address does not open.** Connect the repository to the Worker, deploy it once, then run the program again.
* **The code does not find its database.** Name it in the `wrangler.jsonc` of the component, by its name in Git.
