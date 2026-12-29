# 3. Cloudflare first, a container second

Agreed in December 2026.

**Decision.** Atrium first runs as one Worker on the free plan of Cloudflare. The same code also runs as one container
with Node.js, and the same tests run on both.

**Why.** It costs nothing for one person, and nothing has to be rebuilt to host it elsewhere.

**The price.** A request has 10 ms of processor time and 50 calls to other tools, so pages read an index and the
regular work does a little at a time.
