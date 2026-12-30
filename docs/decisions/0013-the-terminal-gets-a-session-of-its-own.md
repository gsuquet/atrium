# 13. The terminal gets a session of its own

Proposed in December 2026.

**Decision.** `atrium sign-in` opens the sign-in service in your browser. You confirm there, and the service gives the
terminal a session of its own. The CLI keeps it in the keychain of the computer. `atrium sign-out` ends it at the service
and takes it out of the keychain.

**How.** The CLI speaks OAuth. Atrium's answer to a request without a session says where the service is, so the CLI
knows no tool and has no setting for it. The browser brings a code back to a port that is open on this computer only,
until you confirm or for five minutes. The code is worth nothing without a secret that never leaves the CLI. Cloudflare Access
does this under the name Managed OAuth.

**Why the service and not Atrium.** Atrium stays closed. Cloudflare Access still stands in front of every address and
gives each request the same pass as from a browser, with the groups of that moment. Atrium makes no session, keeps none,
and nothing changed in the API. A session made by Atrium itself would have needed a way around Access, and a table
of sessions worth stealing.

**What the session can do.** The same as the browser session of that person, so a press works. It cannot confirm with a
passkey: for a risky change, the CLI gives the page.

**What is kept.** A pass that lasts minutes, and what renews it. Both go only to the address that gave them, over https. The
CLI shows neither, and gives neither to another program as an argument. When there is no keychain, it signs nobody in: it
never writes the session to a file. On Windows it cannot sign in yet, because nobody could try it.

**The price.**

* The sign-in asks for no passkey of Atrium, only for what the sign-in service asks. Whoever has an open browser of a person
  can give a terminal a session, which then lasts longer than the visit.
* Every program that runs as that person can ask the keychain for the session. On a Mac, it does not even ask first.
* Someone else on the same computer can see the address that the browser opens, and answer it with a sign-in of their own.
  They get nothing, but the person would work as somebody else. So the CLI says who you are.
* The browser has to be on the same computer. A code to type on another device is easier to use, and to steal: somebody
  sends you theirs, and you let them in.
* Managed OAuth is in beta. The tests use an example service, written from what Cloudflare publishes.
