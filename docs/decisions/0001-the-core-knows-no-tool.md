# 1. The core knows no tool

Agreed in December 2026.

**Decision.** Atrium is hexagonal: one core holds every rule, seven ports say what it needs, and each tool is an
adapter in its own folder. Every adapter of a port passes the same contract tests, each for
what its tool can do.

**Why.** GitHub, Cloudflare or Argo CD can be replaced without touching a rule. The pretend adapters let the tests and
a laptop run all of Atrium without an account.

**The price.** A new need goes through a port first, even when only one tool offers it.
