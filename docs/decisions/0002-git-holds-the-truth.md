# 2. Git holds the truth

Agreed in December 2026.

**Decision.** Atrium changes things by writing one commit, which names the person who pressed. It has no key to a
cluster. Its databases hold only an index, which it can build again, and usage numbers, which it can lose.

**Why.** When Atrium is off, everything keeps running and Git still works. Atrium checks the
rights of the person, and Git and the cluster check each change again.

**The price.** A change takes the time that Git and the delivery tool need, so Atrium has to follow it and say where
it is.
