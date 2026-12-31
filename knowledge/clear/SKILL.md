# Authoritative empty list · EMPTY-SNAPSHOT

A valid newer snapshot intentionally removes all rows.

Replay the shortest failing prefix in this finite model. cache → clear.
Observed A@0 · r1 · pine. Expected A@0 · r2 · ∅.
Every allowed order violates this invariant.

A successful empty list at a higher revision is a real observation. Dropping every empty value as a cache miss resurrects deleted rows. Test this alongside the absent cache case.

Evidence scope

The injected fault violates 1 of 1 allowed orders. The guarded reducer violates 0.
The declared order fixes this outcome in the faulty model.
Counts describe enumerated schedules. They carry no frequency estimate. This is a synthetic example.

Run `node src/demo.mjs clear` to compare every step against the history oracle.
