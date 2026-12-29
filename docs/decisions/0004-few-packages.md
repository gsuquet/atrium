# 4. As few packages as possible

Agreed in December 2026.

**Decision.** The core is TypeScript without a framework, the API uses Hono, the website uses Solid with plain CSS,
and the CLI is Go with its standard library. A new package needs a reason, written in the pull request.

**Why.** TypeScript starts fast enough for the free plan of Cloudflare: 1 to 3 ms were measured for a request, against
66 to 94 ms for Go. A small website opens quickly on a slow phone: a test app with Solid was 24 kB, while React alone
is 69 kB. The CLI is one file with nothing to install.

**The price.** Solid has fewer ready-made components than React, so we draw our own.
