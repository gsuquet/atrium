# How to let Atrium write alone

People sign in with Cloudflare Access, and Atrium changes Git with the key of its own GitHub App. Nobody needs a GitHub
account. [Decision 8](../decisions/0008-atrium-confirms-and-writes-alone.md) says why it works this way.

Do this first with a repository to try things in, never with `gitops-tenants`: the checks that GitHub requires there
have to be in place before Atrium gets a key to it.

You need:

* An Atrium that is [online](how-to-put-atrium-online.md).
* A repository with its first two files, as in
  [the first two steps here](how-to-put-atrium-online.md#time-a-real-commit). Name the file in `people/` after the name
  that you give yourself in `PEOPLE` below.
* A plan that has rulesets for that repository: on the free plan of GitHub, it has to be public. A private `atrium-test`
  would show Atrium no rules, and then Atrium changes nothing.

While only some of the settings below are there, Atrium opens to nobody and says which ones are missing.

## Create the GitHub App

1. [Create a GitHub App](https://github.com/settings/apps/new). Name it, for example, `atrium-<your login>`, write the address of
   Atrium as its homepage, and switch off **Active** under **Webhook**.
2. Under **Repository permissions**, choose these and nothing else. To put versions live, you
   add one more later, to read only:

    | Permission | Access |
    |---|---|
    | Checks | Read-only |
    | Commit statuses | Read-only |
    | Contents | Read and write |
    | Metadata | Read-only |
    | Pull requests | Read and write |

    Never add **Workflows** or **Administration**: with them, Atrium could change the checks that hold it.
3. Under **Where can this GitHub App be installed?**, keep **Only on this account**, then create it.
4. Write down its **Client ID**, and select **Generate a private key**. Your browser downloads a `.pem` file.
5. Select **Install App**, then **Only select repositories**, and choose the one repository. The number at the end of the
   address of the page that follows is the installation.

## Hold the App with rules

Atrium writes with its own key only when it can see steps 1 and 2, so that changes go in one by one. It cannot see step 3,
so check that one yourself.

1. In the settings of the repository, switch on **Allow auto-merge** and **Automatically delete head branches**.
2. Under **Rules**, add a ruleset for the default branch: require a pull request, and require at least one status check
   with **Require branches to be up to date before merging**. Give nobody a bypass, the App least of all. Ask for no
   approval: nobody would give it.
3. Add a second ruleset for the branches `atrium/**` that restricts creations, updates and deletions, and let only the
   App bypass it. Then what goes in is what the person confirmed.

## Let people sign in

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open the Worker `atrium`, then
   its **Access** tab, and select **Protect this Worker behind Access** for **All traffic**.
2. Let in only the e-mail addresses of the people you know. Ask for a second factor in the sign-in service itself.
3. In **Zero Trust**, open the application that this made, and copy its **Application Audience (AUD) tag**. The team
   domain is `https://<your team>.cloudflareaccess.com`.
4. Let the deployment look at a new version, or it takes each one back. In **Zero Trust**, create a **service token**, and add a
   policy to the application with the action **Service Auth** that includes this token. Then add its two parts to
   the environment `production` of this repository on GitHub, as the secrets `ACCESS_CLIENT_ID` and `ACCESS_CLIENT_SECRET`. The
   token passes Access, but Atrium itself does not let it in. It ends after the time that you choose, one year unless you
   say otherwise.

The deployment cannot sign in, so it does not see a wrong team domain or AUD tag, nor a wrong key of the App. **Try it** below
does.

Groups are used only when the sign-in service behind Access gives a claim called `groups`, and you add it to the claims
of that service in Zero Trust. Access cuts claims above about 1 KB, so with many groups a person can miss some rights.
They never get more.

## Create the two databases

In the dashboard, open **Storage & databases**, then **D1**. Create a database called `atrium-passkeys` and one called
`atrium-index`, and copy the ID of each. Atrium makes the tables itself.

The index is a copy of what is in Git, so you never need a backup of it. It is a database of its own because you can
delete everything in it, and must never do that with the passkeys.

If pull requests have [previews](how-to-put-atrium-online.md#see-a-branch-before-it-is-merged), whoever can push a branch
could reach both databases.

## Give Atrium its settings

Only `main` may deploy this Worker: the code of another branch could replace the live Atrium and read its secrets. First,
make sure that the environment `production` on GitHub lets in `main` alone, and that the Worker is not connected to
GitHub under **Settings**, then **Build**.

1. In the settings of the Worker, under **Variables and Secrets**, add two of the type **Secret**:

    | Name | Value |
    |---|---|
    | `GITHUB_APP_PRIVATE_KEY` | The whole text of the `.pem` file |
    | `PEOPLE` | The name of each e-mail address, as JSON: `{"lea@example.com": "lea"}` |

    A name is what the files in Git call the person, as in `people/<name>.yaml`. Everybody can read it there, so do not
    use the address, and leave out spaces, colons and slashes. Two people never share a name: they would have the same rights and passkeys.
    Write each address once, whatever its capital letters.
2. Delete the `.pem` file from your computer. You can always generate another one.
3. Add the rest to [`api/wrangler.jsonc`](../../api/wrangler.jsonc), and merge the change. None of it is secret.

    ```json
    "d1_databases": [
      { "binding": "PASSKEYS", "database_name": "atrium-passkeys", "database_id": "<its ID>" },
      { "binding": "INDEX", "database_name": "atrium-index", "database_id": "<its ID>" }
    ],
    "vars": {
      "GITHUB_APP_ID": "<the Client ID>",
      "GITHUB_APP_INSTALLATION": "<the number of the installation>",
      "GITHUB_REPOSITORY": "<your login>/<the repository>",
      "POLICY_AUD": "<the AUD tag>",
      "TEAM_DOMAIN": "https://<your team>.cloudflareaccess.com"
    }
    ```

    If Cloudflare says that the deployment may not use the database, add **D1**, **Edit** to its token.

## Show whether a change is live

Atrium reads this from Cloudflare with a key that can change nothing. Without it, everything else works: the status
says that Cloudflare does not work, and a version has no report.

1. In your [profile](https://dash.cloudflare.com/profile/api-tokens), create a custom token with the permissions
   **Workers Scripts**, **Read** and **Workers CI**, **Read**, for your account only. It has to be a token of your user:
   Workers Builds takes no token that belongs to the account.
2. In the settings of the Worker, add it under **Variables and Secrets** as a **Secret** called `CLOUDFLARE_READ_TOKEN`.
3. Add `"CLOUDFLARE_ACCOUNT_ID": "<the ID of your account>"` to `vars` in `api/wrangler.jsonc`, and merge the change.

## Try it

1. Open Atrium, and sign in. Then add a passkey under **You**, and a second one on another device. Do this at once: until the
   first one is there, whoever has your session can add theirs.
2. Start a project, then retire it. Atrium asks for the name of the project, and your passkey.
3. Look in the repository: two pull requests by the App, each merged, and each saying that you pressed.

To put the versions of a component live as well, go on with
[How to let Atrium put a component live](how-to-put-a-component-live.md).

## Let a terminal sign in

This is a choice: without it, everything works in a browser, and `atrium` in a terminal cannot sign in. Cloudflare
calls it Managed OAuth, and it is in beta. No terminal has signed in to a real Atrium yet, so try it before you count
on it.

1. Ask everybody who signs in to add a passkey first, under **You**. Until then, whoever has their session, from a
   browser or a terminal, can add their own.
2. In **Zero Trust**, under **Access controls**, then **Applications**, edit the application of Atrium. Under
   **Advanced settings**, switch on **Managed OAuth**.
3. Switch on **Allow loopback clients**, so that the browser can answer the terminal on the same computer. Make sure
   that **Allow localhost clients** and **Allow device authorization** are off, and allow no other address.
4. Set **Access token lifetime** to 15 minutes, and **Grant session duration** to one week or less: this is how long a
   terminal stays signed in. Then select **Save**.
5. Try it, then open Atrium in a private window: it still has to ask you to sign in.

    ```sh
    export ATRIUM_URL=https://atrium.<your subdomain>.workers.dev
    atrium sign-in
    atrium status
    ```

Confirm only a sign-in that you started yourself. Whoever uses your computer as you can use the session, as with the
browser. They can change what you can change without a passkey. Once you have a passkey, they cannot do what needs
one.

## When something goes wrong

* **Somebody took over Atrium, or its private key.** [Suspend the App](https://github.com/settings/installations) on GitHub: this
  stops it at once. Then generate another private key, delete the old one, and undo the changes in Git.
* **Every new version is taken back.** The service token of the deployment may have ended: refresh it in **Zero Trust**.
* **Atrium says "Sign in first" to everybody.** The team domain or the AUD tag is wrong.
* **Atrium cannot save.** The log of the Worker says why. If it says that the repository must merge by itself, a rule is
  missing.
* **A page shows something old.** The timer refreshes the index every 5 minutes. If the log of the Worker has a line
  with `"refresh":"timer"` and a `fault`, it says why it could not. If it has none, look under **Settings**, then
  **Trigger Events**: the timer must be there, and **View events** says how its last runs ended. A new timer can take 15
  minutes to start.
* **Every page says that GitHub does not answer.** If the log of the Worker has `"doing":"index"`, it is the database
  that does not answer, and the `fault` says why. On the free plan, all databases of the account together may read 5 million
  rows a day. After that, nothing works until midnight UTC.
* **The index looks wrong.** Empty it in the console of the database: `DROP TABLE files_1; DROP TABLE changes_1; DROP
  TABLE lists_1; DROP TABLE versions_2; DROP TABLE state_2; DROP TABLE presses_1;`. The next page builds it again, with the changes in the last 200 pull
  requests.
* **A change has no report.** The status says whether Cloudflare works. The log of the Worker has a
  `fault` when Atrium could not read something: under `workers`, `builds`, `versions` or `deployments` for Cloudflare,
  and under `applied` for GitHub. Without one, nothing on Cloudflare has the commit of that version. A change of the files has a
  report only when the repository of the projects has a job called `cloudflare`, which applies them.
* **You delete the repository and make it again.** Empty the index in the same way, and also do `DROP TABLE
  delivery_1;`: the numbers of its pull requests begin again at 1.
* **Somebody lost a computer with a session.** In **Zero Trust**, open **Team & Resources**, then **Users**, and
  revoke the sessions of that person. Then check that the terminal has to sign in again: Cloudflare does not say that
  this ends the session of a terminal too. To be sure, switch off **Managed OAuth**.
* **Somebody leaves.** Take them out of the policy of Access and out of `PEOPLE`. Without a name, they can do nothing
  from the next request on, also with a session that is still open.
* **A person lost every passkey.** Make sure that it is them, then delete theirs in the console of the database:
  `DELETE FROM passkeys WHERE person = 'lea'`. They add a new first one.
* **The address of Atrium changes.** A passkey belongs to one address, so everybody needs a new first one: empty the
  table.
* **The key has to change.** Generate another private key, put it in the secret, then delete the old one on GitHub.
